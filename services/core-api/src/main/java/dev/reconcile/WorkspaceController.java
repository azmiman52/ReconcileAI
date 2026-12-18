package dev.reconcile;

import java.util.List;
import java.util.UUID;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
class WorkspaceController {
    private static final Pattern SUBJECT = Pattern.compile("[A-Za-z0-9_-]{1,255}");
    private final JdbcClient db;
    WorkspaceController(JdbcClient db) { this.db = db; }

    record Account(String subject) {}
    record Organization(UUID id, String name, String role) {}
    record Create(String name) {}
    record Member(String subject, String role) {}

    static String actor(Jwt jwt) {
        if (jwt.getExpiresAt() == null || !jwt.getExpiresAt().isAfter(java.time.Instant.now()) || !valid(jwt.getSubject()))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        return jwt.getSubject();
    }
    private static boolean valid(String id) {
        return id != null && SUBJECT.matcher(id).matches();
    }
    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }

    @PostMapping("/me")
    Account register(@AuthenticationPrincipal Jwt jwt) {
        String sub = actor(jwt);
        try {
            db.sql("INSERT INTO account(subject) VALUES (?)").param(sub).update();
        } catch (DuplicateKeyException alreadyRegistered) {
            // Repeated sign-ins attest the same issuer and subject.
        }
        return new Account(sub);
    }

    private static final String VISIBLE = """
        SELECT o.id, o.name, m.member_role AS role FROM organization o
        JOIN membership m ON o.id = m.org_id WHERE m.subject = ?
        """;

    @GetMapping("/organizations")
    List<Organization> list(@AuthenticationPrincipal Jwt jwt) {
        return db.sql(VISIBLE + " ORDER BY o.name, o.id").param(actor(jwt)).query(Organization.class).list();
    }

    @GetMapping("/organizations/{id}")
    Organization get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return db.sql(VISIBLE + " AND o.id = ?").params(actor(jwt), id)
                .query(Organization.class).optional().orElseThrow(WorkspaceController::missing);
    }

    @PostMapping("/organizations")
    @Transactional
    public Organization create(@AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Idempotency-Key") UUID key, @RequestBody Create input) {
        String sub = actor(jwt);
        String name = input.name() == null ? "" : input.name().strip();
        if (name.isBlank() || name.length() > 80 || name.chars().anyMatch(Character::isISOControl)) throw invalid();
        // Serialize creates only for this account. Concurrent replays see the committed ID.
        db.sql("SELECT subject FROM account WHERE subject=? FOR UPDATE").param(sub)
                .query(String.class).optional().orElseThrow(WorkspaceController::missing);
        var existing = db.sql(VISIBLE + " AND o.creator = ? AND o.request_key = ?")
                .params(sub, sub, key).query(Organization.class).optional();
        if (existing.isPresent()) {
            if (!name.equals(existing.get().name())) throw new ResponseStatusException(HttpStatus.CONFLICT);
            return existing.get();
        }
        UUID id = UUID.randomUUID();
        db.sql("INSERT INTO organization(id,name,creator,request_key) VALUES (?,?,?,?)")
                .params(id, name, sub, key).update();
        db.sql("INSERT INTO membership(org_id,subject,member_role) VALUES (?,?,'ADMIN')").params(id, sub).update();
        audit(id, sub, sub, null, "ADMIN");
        return new Organization(id, name, "ADMIN");
    }

    private void admin(Jwt jwt, UUID id) {
        if (!"ADMIN".equals(get(jwt, id).role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    @GetMapping("/organizations/{id}/members")
    List<Member> members(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        admin(jwt, id);
        return db.sql("SELECT subject, member_role AS role FROM membership WHERE org_id = ? ORDER BY subject")
                .param(id).query(Member.class).list();
    }

    @PutMapping("/organizations/{id}/members")
    @Transactional
    public Member grant(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @RequestBody Member input) {
        admin(jwt, id);
        if (!"ANALYST".equals(input.role()) && !"REVIEWER".equals(input.role())) throw invalid();
        change(id, actor(jwt), input.subject(), input.role());
        return input;
    }

    @DeleteMapping("/organizations/{id}/members/{subject}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void revoke(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @PathVariable String subject) {
        admin(jwt, id);
        change(id, actor(jwt), subject, null);
    }

    private void change(UUID id, String actor, String target, String next) {
        if (!valid(target)) throw invalid();
        String creator = db.sql("SELECT creator FROM organization WHERE id=? FOR UPDATE").param(id)
                .query(String.class).single();
        if (creator.equals(target)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        String prior = db.sql("SELECT member_role FROM membership WHERE org_id=? AND subject=?")
                .params(id, target).query(String.class).optional().orElse(null);
        if (Objects.equals(prior, next)) return;
        if (next == null) {
            db.sql("DELETE FROM membership WHERE org_id=? AND subject=?").params(id, target).update();
        } else if (prior == null) {
            int rows = db.sql("INSERT INTO membership(org_id, subject, member_role) SELECT ?,subject,? FROM account WHERE subject=?")
                    .params(id, next, target).update();
            if (rows == 0) throw missing();
        } else {
            db.sql("UPDATE membership SET member_role=? WHERE org_id=? AND subject=?").params(next, id, target).update();
        }
        audit(id, actor, target, prior, next);
    }

    private void audit(UUID id, String actor, String target, String prior, String next) {
        db.sql("INSERT INTO membership_audit(id,org_id,actor,target,previous_role,new_role) VALUES (?,?,?,?,?,?)")
                .params(UUID.randomUUID(), id, actor, target, prior, next).update();
    }
}

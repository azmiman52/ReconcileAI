package dev.reconcile;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.scheduling.annotation.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.mail.*;
import org.springframework.mail.javamail.JavaMailSender;
import java.util.*;
import java.time.*;

@RestController
@RequestMapping("/api/v1/organizations/{org}")
@ConditionalOnWebApplication
@EnableScheduling
public class Operations {
    private final ReconciliationController core;
    private final Agreements agreements;
    private final LedgerEvents events;
    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final ObjectProvider<JavaMailSender> mail;
    @Value("${reconcile.mail.enabled:false}") boolean send;
    @Value("${spring.mail.host:localhost}") String host;

    Operations(ReconciliationController core,Agreements agreements,LedgerEvents events,JdbcClient db,
               TransactionTemplate tx,ObjectProvider<JavaMailSender> mail) {
        this.core=core; this.agreements=agreements; this.events=events; this.db=db; this.tx=tx; this.mail=mail;
    }
    @GetMapping("/agreements")
    public List<Agreements.Terms> policies(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt) {
        core.authorize(org,jwt,null);
        return db.sql("SELECT label,basis_points,starts,ends,revision FROM agreement WHERE org=? ORDER BY revision DESC")
                .param(org).query(Agreements.Terms.class).list();
    }
    @PostMapping("/agreements")
    @Transactional
    public Object update(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt,@RequestHeader("Idempotency-Key") UUID key,
                         @RequestBody Agreements.Terms terms) {
        String actor=core.authorize(org,jwt,"ADMIN");
        return core.once(org,actor,"POLICY",key,terms,()->{
            if (terms.label()==null || !terms.label().matches("[A-Za-z0-9_-]{1,64}") || terms.starts()==null ||
                terms.ends()==null || terms.ends().isBefore(terms.starts()) || terms.basisPoints()<1 || terms.basisPoints()>9999)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            int revision=agreements.current(org).map(Agreements.Terms::revision).orElse(0);
            if(revision!=terms.revision()) throw new ResponseStatusException(HttpStatus.CONFLICT);
            db.sql("INSERT INTO agreement VALUES(?,?,?,?,?,?)").params(org,revision+1,terms.label(),terms.basisPoints(),terms.starts(),terms.ends()).update();
            events.append(org,actor,"AGREEMENT",terms.label(),"revision="+(revision+1));
            return agreements.current(org).orElseThrow();
        });
    }

    record Job(UUID id,String state,OffsetDateTime due,UUID runId,String detail) {}
    @GetMapping("/jobs")
    public List<Job> jobs(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt) {
        core.authorize(org,jwt,null);
        return db.sql("SELECT id,state,due,run_id,detail FROM import_job WHERE org=? ORDER BY due DESC LIMIT 100")
                .param(org).query(Job.class).list();
    }
    @PostMapping("/jobs")
    @Transactional
    public Object schedule(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt,@RequestHeader("Idempotency-Key") UUID key,
            @RequestParam MultipartFile orders,@RequestParam MultipartFile settlements,
            @RequestParam(defaultValue="0") int delayMinutes) throws java.io.IOException {
        String actor=core.authorize(org,jwt,"ANALYST");
        if(delayMinutes<0 || delayMinutes>10080 || orders.isEmpty() || settlements.isEmpty() ||
           Math.max(orders.getSize(),settlements.getSize())>5*1024*1024) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var a=orders.getBytes(); var b=settlements.getBytes();
        return core.once(org,actor,"SCHEDULE",key,List.of(ReconciliationController.hash(a),ReconciliationController.hash(b),delayMinutes),()->{
            var id=UUID.randomUUID();
            var due=OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(delayMinutes);
            db.sql("INSERT INTO import_job(id,org,actor,due,state,orders_data,settlements_data) VALUES(?,?,?,?,'QUEUED',?,?)")
                .params(id,org,actor,due,Base64.getEncoder().encodeToString(a),Base64.getEncoder().encodeToString(b)).update();
            events.append(org,actor,"SCHEDULE",id.toString(),due.toString());
            return new Job(id,"QUEUED",due,null,null);
        });
    }
    record Pending(UUID org,String actor,String ordersData,String settlementsData) {}
    @Scheduled(fixedDelay=5000,initialDelay=5000)
    public void dispatch(){
        for(var id:db.sql("SELECT id FROM import_job WHERE state='QUEUED' AND due<=CURRENT_TIMESTAMP AND (retry_at IS NULL OR retry_at<=CURRENT_TIMESTAMP) ORDER BY due LIMIT 5")
                .query(UUID.class).list()){
            try {
                tx.executeWithoutResult(status->{
                    var job=db.sql("SELECT org,actor,orders_data,settlements_data FROM import_job WHERE id=? AND state='QUEUED' AND (retry_at IS NULL OR retry_at<=CURRENT_TIMESTAMP) FOR UPDATE")
                        .param(id).query(Pending.class).optional();
                    if(job.isEmpty()) return;
                    var j=job.get();
                    core.checkRole(j.org,j.actor,"ANALYST");
                    var pair=core.importFiles(j.org,j.actor,id,Base64.getDecoder().decode(j.ordersData),Base64.getDecoder().decode(j.settlementsData));
                    var run=core.execute(j.org,j.actor,id,new ReconciliationController.Start(UUID.fromString(pair.get("importId").asText())));
                    db.sql("UPDATE import_job SET state='DONE',orders_data=NULL,settlements_data=NULL,run_id=? WHERE id=?")
                        .params(UUID.fromString(run.get("runId").asText()),id).update();
                    events.append(j.org,j.actor,"JOB_DONE",id.toString(),run.get("runId").asText());
                });
            } catch (RuntimeException failure) {
                try { tx.executeWithoutResult(t->recover(id,failure)); }
                catch(RuntimeException unavailable) {
                    org.slf4j.LoggerFactory.getLogger(Operations.class).warn("Could not record retry for job {}",id);
                }
            }
        }
    }

    record Retry(UUID org,String actor,int failures) {}
    private void recover(UUID id,RuntimeException failure) {
        var prior=db.sql("SELECT org,actor,failures FROM import_job WHERE id=? AND state='QUEUED' AND (retry_at IS NULL OR retry_at<=CURRENT_TIMESTAMP) FOR UPDATE")
            .param(id).query(Retry.class).optional();
        if (prior.isEmpty()) return;
        var j=prior.get();
        String reason="Processing failed after retries";
        if(failure instanceof Matching.Invalid bad) reason=bad.file+" record "+bad.record+": "+bad.getMessage();
        else if(failure instanceof ResponseStatusException problem && problem.getStatusCode().is4xxClientError())
            reason="Access or request conflict";
        else if(j.failures<3) {
            db.sql("UPDATE import_job SET failures=failures+1,retry_at=? WHERE id=?")
                .params(OffsetDateTime.now().plusSeconds(10L<<j.failures),id).update();
            return;
        }
        db.sql("UPDATE import_job SET state='FAILED',orders_data=NULL,settlements_data=NULL,detail=? WHERE id=?")
            .params(reason,id).update();
        events.append(j.org,j.actor,"JOB_FAILED",id.toString(),reason);
    }

    record Notice(UUID id,String action,String target,OffsetDateTime occurredAt,String mailState) {}
    @GetMapping("/notifications")
    public List<Notice> notices(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt) {
        core.authorize(org,jwt,null);
        return db.sql("SELECT id,action,target,occurred_at,mail_state FROM notification WHERE org=? ORDER BY occurred_at DESC LIMIT 50")
            .param(org).query(Notice.class).list();
    }

    @Scheduled(fixedDelay=10000)
    public void mail(){
        if(!send || !Set.of("localhost","127.0.0.1","mailpit").contains(host)) return;
        // A crash after SMTP acceptance is ambiguous. Preserve it for review instead of resending.
        db.sql("UPDATE notification SET mail_state='REVIEW' WHERE mail_state='SENDING' AND (claimed_at IS NULL OR claimed_at<?)")
            .param(OffsetDateTime.now().minusMinutes(5)).update();
        var sender=mail.getIfAvailable();
        if(sender==null) return;
        for(var n:db.sql("SELECT id,action,target,occurred_at,mail_state FROM notification WHERE mail_state='PENDING' ORDER BY occurred_at LIMIT 20")
                .query(Notice.class).list()){
            if(db.sql("UPDATE notification SET mail_state='SENDING',claimed_at=CURRENT_TIMESTAMP WHERE id=? AND mail_state='PENDING'").param(n.id).update()!=1) continue;
            var msg=new SimpleMailMessage();
            msg.setFrom("no-reply@reconcile.invalid"); msg.setTo("demo@reconcile.invalid");
            msg.setSubject("ReconcileAI · "+n.action); msg.setText("Local demo event "+n.id);
            try {
                sender.send(msg);
                db.sql("UPDATE notification SET mail_state='SENT' WHERE id=?").param(n.id).update();
            } catch(MailException e){
                db.sql("UPDATE notification SET mail_state='FAILED' WHERE id=?").param(n.id).update();
            }
        }
    }
}

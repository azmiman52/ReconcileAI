package dev.reconcile;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.*;
import java.util.*;

@RestController
@ConditionalOnWebApplication
@RequestMapping("/api/v1/organizations/{org}")
public class AnalyticsController {
    private final ReconciliationController core;
    private final JdbcClient db;
    private final LedgerEvents events;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

    AnalyticsController(ReconciliationController core,JdbcClient db,LedgerEvents events,ObjectMapper json,TransactionTemplate tx) {
        this.core=core; this.db=db; this.events=events; this.json=json; this.tx=tx;
    }

    record Rule(String thresholdIdr,Integer version) {}
    record Analytics(UUID runId,int total,int matched,int open,int resolved,int highPriority,int chargebacks,
                     String expectedIdr,String receivedIdr,String differenceIdr,String thresholdIdr,int ruleVersion,
                     Map<String,Integer> byClassification,List<UUID> highPriorityCaseIds) {}
    record Create(UUID runId,int intervalHours,OffsetDateTime due) {}
    record Schedule(UUID id,UUID runId,int intervalHours,OffsetDateTime nextDue,String state,int reportCount,
                    JsonNode lastReport) {}

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    private Rule current(UUID org) {
        return db.sql("SELECT threshold_idr,version FROM review_rule WHERE org=? ORDER BY version DESC LIMIT 1")
            .param(org).query((r,n)->new Rule(r.getString(1),r.getInt(2))).optional().orElse(new Rule("1000000",0));
    }

    @GetMapping("/review-rule")
    public Rule rule(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt) {
        core.authorize(org,jwt,null);
        return current(org);
    }

    @PutMapping("/review-rule")
    @Transactional
    public Rule update(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt,@RequestBody Rule request) {
        var actor=core.authorize(org,jwt,"ADMIN");
        if(request.thresholdIdr==null || !request.thresholdIdr.matches("[1-9][0-9]{0,11}") ||
           request.version==null || request.version<0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if(!request.version.equals(current(org).version)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        var next=new Rule(request.thresholdIdr,request.version+1);
        db.sql("INSERT INTO review_rule(org,version,threshold_idr) VALUES(?,?,?)")
            .params(org,next.version,Long.parseLong(next.thresholdIdr)).update();
        events.append(org,actor,"REVIEW_RULE",org.toString(),"version="+next.version+", thresholdIdr="+next.thresholdIdr);
        return next;
    }

    @GetMapping("/runs/{run}/analytics")
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Analytics analytics(@PathVariable UUID org,@PathVariable UUID run,@AuthenticationPrincipal Jwt jwt) {
        core.authorize(org,jwt,null);
        return aggregate(org,run);
    }

    private UUID pair(UUID org,UUID run) {
        return db.sql("SELECT pair FROM reconciliation WHERE org=? AND id=?").params(org,run)
            .query(UUID.class).optional().orElseThrow(AnalyticsController::missing);
    }

    private JsonNode parse(String value) {
        if(value==null) return null;
        try { return json.readTree(value); }
        catch(JsonProcessingException e) { throw new IllegalStateException(e); }
    }

    record Group(String orderId,UUID caseId,String classification,String state,long expected,long received) {}
    private Analytics aggregate(UUID org,UUID run) {
        var pair=pair(org,run);
        var rule=current(org);
        long threshold=Long.parseLong(rule.thresholdIdr);
        var groups=db.sql("""
            SELECT order_id,case_id,classification,state,expected,received FROM result_group
            WHERE org=? AND run_id=? ORDER BY position_no
            """).params(org,run).query(Group.class).list();
        // Duplicate IDs take classification precedence. Preserve the chargeback flag for triage.
        var ambiguousDebits=new HashSet<String>();
        db.sql("""
            SELECT s.order_id,s.facts FROM source_record s JOIN result_group g
            ON s.org=g.org AND s.order_id=g.order_id
            WHERE s.org=? AND s.pair=? AND g.run_id=? AND g.classification='AMBIGUOUS'
            """).params(org,pair,run).query((r,n)->{
                if("CHARGEBACK".equals(parse(r.getString(2)).path("kind").asText())) ambiguousDebits.add(r.getString(1));
                return n;
            }).list();
        var counts=new TreeMap<String,Integer>();
        var high=new ArrayList<UUID>();
        int open=0,resolved=0,chargebacks=0;
        long expected=0,received=0;
        for(var g:groups) {
            counts.merge(g.classification,1,Integer::sum);
            expected=Math.addExact(expected,g.expected);
            received=Math.addExact(received,g.received);
            boolean debit=g.classification.equals("CHARGEBACK_REVIEW") || ambiguousDebits.contains(g.orderId);
            if(debit) chargebacks++;
            if(g.state.equals("RESOLVED")) resolved++;
            if(g.state.equals("OPEN")) {
                open++;
                if(debit || Math.abs(g.expected-g.received)>=threshold) high.add(g.caseId);
            }
        }
        return new Analytics(run,groups.size(),counts.getOrDefault("MATCHED",0),open,resolved,high.size(),
            chargebacks,""+expected,""+received,""+(expected-received),rule.thresholdIdr,rule.version,counts,high);
    }

    private static final String SCHEDULES="""
        SELECT s.id,s.run_id,s.interval_hours,s.next_due,s.state,s.report_count,r.snapshot
        FROM report_schedule s LEFT JOIN scheduled_report r
        ON s.org=r.org AND s.id=r.schedule_id AND s.report_count=r.occurrence WHERE s.org=?
        """;
    private final org.springframework.jdbc.core.RowMapper<Schedule> mapSchedule=(r,n)->new Schedule(
        r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getInt(3),r.getObject(4,OffsetDateTime.class),
        r.getString(5),r.getInt(6),parse(r.getString(7)));

    private Schedule schedule(UUID org,UUID id) {
        return db.sql(SCHEDULES+" AND s.id=?").params(org,id).query(mapSchedule).optional()
            .orElseThrow(AnalyticsController::missing);
    }

    @GetMapping("/report-schedules")
    public List<Schedule> list(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt) {
        core.authorize(org,jwt,null);
        return db.sql(SCHEDULES+" ORDER BY s.seq DESC").param(org).query(mapSchedule).list();
    }

    @PostMapping("/report-schedules")
    @Transactional
    public JsonNode create(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt,
                           @RequestHeader("Idempotency-Key") UUID key,@RequestBody Create request) {
        var actor=core.authorize(org,jwt,"ANALYST");
        return core.once(org,actor,"REPORT_SCHEDULE",key,request,()->{
            var now=OffsetDateTime.now(ZoneOffset.UTC);
            if(request.runId==null || request.intervalHours<1 || request.intervalHours>8760 || request.due==null ||
               request.due.isBefore(now.minusDays(1)) || request.due.isAfter(now.plusYears(1)))
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            pair(org,request.runId);
            var id=UUID.randomUUID();
            db.sql("""
                INSERT INTO report_schedule(org,id,run_id,actor,interval_hours,next_due,state)
                VALUES(?,?,?,?,?,?,'ACTIVE')
                """).params(org,id,request.runId,actor,request.intervalHours,request.due).update();
            events.append(org,actor,"REPORT_SCHEDULE",id.toString(),"run="+request.runId+", intervalHours="+request.intervalHours);
            return schedule(org,id);
        });
    }

    @PostMapping("/report-schedules/{id}/cancel")
    @Transactional
    public Schedule cancel(@PathVariable UUID org,@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt) {
        var actor=core.authorize(org,jwt,"ANALYST");
        cancelActive(org,id,actor,"Cancelled by analyst");
        return schedule(org,id);
    }

    private void cancelActive(UUID org,UUID id,String actor,String reason) {
        if(db.sql("UPDATE report_schedule SET state='CANCELLED' WHERE org=? AND id=? AND state='ACTIVE'")
                .params(org,id).update()==1)
            events.append(org,actor,"REPORT_CANCEL",id.toString(),reason);
    }

    record Due(UUID org,UUID id) {}
    @Scheduled(fixedDelay=10000,initialDelay=10000)
    public void dispatch() {
        var due=db.sql("""
            SELECT org,id FROM report_schedule WHERE state='ACTIVE' AND next_due<=CURRENT_TIMESTAMP
            ORDER BY next_due LIMIT 10
            """).query(Due.class).list();
        for(var job:due) {
            try { tx.executeWithoutResult(t->generate(job)); }
            catch(RuntimeException e) {
                org.slf4j.LoggerFactory.getLogger(AnalyticsController.class)
                    .warn("Report generation failed for {}, retry next cycle",job.id);
            }
        }
    }

    private void generate(Due job) {
        // Same lock order as membership, cancellation and decision writes. Recheck due time after waiting.
        db.sql("SELECT id FROM organization WHERE id=? FOR UPDATE").param(job.org).query(UUID.class).single();
        var owner=db.sql("""
            SELECT actor FROM report_schedule WHERE org=? AND id=? AND state='ACTIVE' AND next_due<=CURRENT_TIMESTAMP
            FOR UPDATE
            """).params(job.org,job.id).query(String.class).optional();
        if(owner.isEmpty()) return;
        var actor=owner.get();
        if(db.sql("SELECT 1 FROM membership WHERE org_id=? AND subject=? AND member_role='ANALYST'")
                .params(job.org,actor).query(Integer.class).optional().isEmpty()){
            cancelActive(job.org,job.id,actor,"Scheduling permission revoked");
            return;
        }
        var s=schedule(job.org,job.id);
        var report=aggregate(job.org,s.runId);
        String snapshot;
        try { snapshot=json.writeValueAsString(report); }
        catch(JsonProcessingException e) { throw new IllegalStateException(e); }
        db.sql("INSERT INTO scheduled_report(org,schedule_id,occurrence,due,snapshot) VALUES(?,?,?,?,?)")
            .params(job.org,job.id,s.reportCount+1,s.nextDue,snapshot).update();
        // Coalesce missed intervals. Historical state cannot be reconstructed by repeating a current snapshot.
        long elapsed=Math.max(0,Duration.between(s.nextDue,OffsetDateTime.now(ZoneOffset.UTC)).toHours());
        var next=s.nextDue.plusHours((elapsed/s.intervalHours+1)*s.intervalHours);
        db.sql("UPDATE report_schedule SET report_count=report_count+1,next_due=? WHERE org=? AND id=?")
            .params(next,job.org,job.id).update();
        events.append(job.org,actor,"REPORT_READY",job.id.toString(),"run="+s.runId+", due="+s.nextDue);
    }
}

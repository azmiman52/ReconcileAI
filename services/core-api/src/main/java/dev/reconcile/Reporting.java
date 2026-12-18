package dev.reconcile;

import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.JsonProcessingException;

/** Local transactional outbox. The snapshot's event_id also serves as the inbox receipt. */
@Component
class Reporting {
    static final String TYPE="reconciliation.run.completed.v1";
    record Event(UUID eventId,UUID orgId,UUID runId,String type,Instant occurredAt,int groupCount,int matchedCount) {}
    record Job(UUID id,UUID org,UUID runId,String envelope,int attempts) {}
    private final JdbcClient db;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

    Reporting(JdbcClient db,ObjectMapper json,TransactionTemplate tx) {
        this.db=db; this.json=json; this.tx=tx;
    }

    boolean deliver(UUID id) {
        return Boolean.TRUE.equals(tx.execute(status->{
            var found=db.sql("SELECT id,org,run_id,envelope,attempts FROM delivery WHERE id=? AND state='PENDING' FOR UPDATE")
                .param(id).query(Job.class).optional();
            if (found.isEmpty()) return false;
            var job=found.get();
            Event e;
            try { e=json.readValue(job.envelope,Event.class); }
            catch (JsonProcessingException bad) { return quarantine(id); }
            if (e==null || !job.id.equals(e.eventId) || !job.org.equals(e.orgId) || !job.runId.equals(e.runId)
                || !TYPE.equals(e.type) || e.occurredAt==null || e.groupCount<1 ||
                e.matchedCount<0 || e.matchedCount>e.groupCount) return quarantine(id);
            int valid=db.sql("SELECT count(*) FROM reconciliation WHERE org=? AND id=? AND total=? AND matched=?")
                .params(job.org,job.runId,e.groupCount,e.matchedCount).query(Integer.class).single();
            if (valid!=1) return quarantine(id);
            db.sql("""
                INSERT INTO report_snapshot(event_id,org,run_id,total,matched)
                SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM report_snapshot WHERE event_id=?)
                """).params(id,job.org,job.runId,e.groupCount,e.matchedCount,id).update();
            db.sql("UPDATE delivery SET state='DONE' WHERE id=?").param(id).update();
            return true;
        }));
    }
    private boolean quarantine(UUID id) {
        db.sql("UPDATE delivery SET state='QUARANTINED' WHERE id=?").param(id).update();
        return false;
    }
    void poll() {
        var jobs=db.sql("SELECT id FROM delivery WHERE state='PENDING' AND available_at<=CURRENT_TIMESTAMP ORDER BY available_at LIMIT 20")
            .query(UUID.class).list();
        for (var id:jobs) {
            try { deliver(id); }
            catch (RuntimeException failure) {
                db.sql("""
                    UPDATE delivery SET state=CASE WHEN attempts>=3 THEN 'QUARANTINED' ELSE 'PENDING' END,
                    attempts=attempts+1,available_at=? WHERE id=? AND state='PENDING'
                    """).params(OffsetDateTime.now().plusSeconds(10),id).update();
                org.slf4j.LoggerFactory.getLogger(Reporting.class).warn("Reporting delivery failed for event {}",id);
            }
        }
    }
}

@Component
@EnableScheduling
@ConditionalOnProperty(name="reconcile.reporting.enabled",havingValue="true",matchIfMissing=true)
class ReportingSchedule {
    private final Reporting worker;
    ReportingSchedule(Reporting worker) { this.worker=worker; }
    @Scheduled(fixedDelay=5000)
    void dispatch() { worker.poll(); }
}

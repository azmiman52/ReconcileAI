package dev.reconcile;

import java.time.OffsetDateTime;
import java.util.UUID;
import java.util.concurrent.*;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.*;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.backoff.FixedBackOff;

@Component
@ConditionalOnExpression("${reconcile.kafka.producer:false} or ${reconcile.kafka.consumer:false}")
class AutomationKafka {
    AutomationKafka(@Value("${reconcile.reporting.enabled:true}") boolean local) {
        if (local) throw new IllegalStateException("Disable reconcile.reporting.enabled when enabling Kafka");
    }
    @Bean NewTopic reportTopic() { return new NewTopic(Reporting.TYPE,1,(short)1); }
}

@Component
@EnableScheduling
@ConditionalOnProperty(name="reconcile.kafka.producer", havingValue="true")
class OutboxPublisher {
    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final KafkaTemplate<String,String> kafka;

    OutboxPublisher(JdbcClient db,TransactionTemplate tx,KafkaTemplate<String,String> kafka) {
        this.db=db;
        this.tx=tx;
        this.kafka=kafka;
    }

    @Scheduled(fixedDelayString="${reconcile.kafka.poll-ms:2000}")
    void poll() {
        var ids=db.sql("SELECT id FROM delivery WHERE state='PENDING' AND available_at<=CURRENT_TIMESTAMP ORDER BY available_at LIMIT 20")
                .query(UUID.class).list();
        for (UUID id : ids) {
            publish(id);
            if (Thread.currentThread().isInterrupted()) return;
        }
    }

    private record Pending(String envelope,int attempts) {}

    void publish(UUID id) {
        tx.executeWithoutResult(status -> {
            var row=db.sql("SELECT envelope,attempts FROM delivery WHERE id=? AND state='PENDING' AND available_at<=CURRENT_TIMESTAMP FOR UPDATE")
                    .param(id).query(Pending.class).optional();
            if (row.isEmpty()) return;
            try {
                kafka.send(Reporting.TYPE,id.toString(),row.get().envelope()).get(5,TimeUnit.SECONDS);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return;
            } catch (ExecutionException | TimeoutException | RuntimeException unavailable) {
                // Allow metadata to recover during a cold restart without adding send attempts.
                int delay=switch(row.get().attempts()) { case 0 -> 10; case 1 -> 20; default -> 40; };
                db.sql("""
                    UPDATE delivery SET state=CASE WHEN attempts>=3 THEN 'QUARANTINED' ELSE 'PENDING' END,
                      attempts=attempts+1,available_at=? WHERE id=?
                    """).params(OffsetDateTime.now().plusSeconds(delay),id).update();
                org.slf4j.LoggerFactory.getLogger(OutboxPublisher.class).warn("Publication failed for event {}",id);
                return;
            }
            db.sql("UPDATE delivery SET state='SENT' WHERE id=?").param(id).update();
        });
    }
}

@Component
@ConditionalOnProperty(name="reconcile.kafka.consumer", havingValue="true")
class ReportConsumer {
    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Reporting reporting;

    ReportConsumer(JdbcClient db,TransactionTemplate tx,Reporting reporting) {
        this.db=db;
        this.tx=tx;
        this.reporting=reporting;
    }

    @Bean DefaultErrorHandler reportFailures() {
        // If quarantine persistence fails, the recoverer throws and redelivery continues.
        return new DefaultErrorHandler((record,ex)->quarantine(record,"RETRIES_EXHAUSTED"),new FixedBackOff(1000,3));
    }

    @KafkaListener(topics=Reporting.TYPE, groupId="reconcile-report-v2",
        properties={"auto.offset.reset=earliest","enable.auto.commit=false"})
    public void consume(ConsumerRecord<String,String> record) {
        UUID id;
        try { id=UUID.fromString(record.key()); }
        catch (IllegalArgumentException | NullPointerException invalid) { quarantine(record,"INVALID_KEY"); return; }
        tx.executeWithoutResult(status -> {
            var row=db.sql("SELECT envelope,state FROM delivery WHERE id=? FOR UPDATE")
                    .param(id).query(Envelope.class).optional();
            if (row.isEmpty() || !id.toString().equals(record.key()) || !row.get().envelope().equals(record.value())) {
                quarantine(record,"UNKNOWN_ENVELOPE");
                return;
            }
            if ("DONE".equals(row.get().state())) return;
            if ("QUARANTINED".equals(row.get().state())) { quarantine(record,"QUARANTINED"); return; }
            // Reuse v1 validation and the inbox insert under the same row lock and transaction.
            db.sql("UPDATE delivery SET state='PENDING' WHERE id=?").param(id).update();
            if (!reporting.deliver(id)) quarantine(record,"INVALID_EVENT");
        });
    }
    record Envelope(String envelope,String state) {}

    private void quarantine(ConsumerRecord<?,?> record,String reason) {
        db.sql("""
             INSERT INTO broker_quarantine(topic,partition_no,offset_no,reason)
             SELECT ?,?,?,? WHERE NOT EXISTS
               (SELECT 1 FROM broker_quarantine WHERE topic=? AND partition_no=? AND offset_no=?)
             """).params(record.topic(),record.partition(),record.offset(),reason,
                         record.topic(),record.partition(),record.offset()).update();
    }
}

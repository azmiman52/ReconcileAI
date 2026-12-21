package dev.reconcile;

import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.time.Instant;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(properties={
    "spring.datasource.url=${TEST_DATABASE_URL:jdbc:h2:mem:reporting;MODE=PostgreSQL;DB_CLOSE_DELAY=-1}",
    "spring.datasource.username=${TEST_DATABASE_USER:sa}",
    "spring.datasource.password=${TEST_DATABASE_PASSWORD:}",
    "reconcile.reporting.enabled=false"
})
class AutomationTest {
    @Autowired JdbcClient db;
    @Autowired ObjectMapper mapper;
    @Autowired Reporting reporting;
    @Autowired TransactionTemplate tx;
    @Autowired AutomationCache cache;

    static Reporting.Event seed(JdbcClient db,ObjectMapper mapper) throws Exception {
        UUID org=UUID.randomUUID(),run=UUID.randomUUID(),pair=UUID.randomUUID(),id=UUID.randomUUID();
        db.sql("INSERT INTO account VALUES(?)").param(org.toString()).update();
        db.sql("INSERT INTO organization VALUES(?,?,?,?)").params(org,"Test",org.toString(),id).update();
        db.sql("INSERT INTO file_pair VALUES(?,?,?,?,?)").params(org,pair,"test",4,5).update();
        db.sql("INSERT INTO reconciliation(org,id,pair,expected,received,total,matched) VALUES(?,?,?,2205000,2220000,5,1)")
                .params(org,run,pair).update();
        var event = new Reporting.Event(id,org,run,Reporting.TYPE,Instant.now(),5,1);
        db.sql("INSERT INTO delivery(id,org,run_id,envelope) VALUES(?,?,?,?)")
                .params(id,org,run,mapper.writeValueAsString(event)).update();
        return event;
    }

    private String state(UUID id) {
        return db.sql("SELECT state FROM delivery WHERE id=?").param(id).query(String.class).single();
    }

    @Test void localFallbackBoundsAndResetsSubjects() {
        String actor=UUID.randomUUID().toString();
        assertTrue(cache.allow(actor,1,1));
        assertFalse(cache.allow(actor,1,1));
        assertTrue(cache.allow(actor+"2",1,1));
        assertTrue(cache.allow(actor,1,2));
        assertThrows(IllegalStateException.class,()->new AutomationKafka(true));
    }

    @Test void unavailableRedisFallsBackToLoaderAndLocalCounter() {
        var offline=new AutomationCache(mapper,true,"127.0.0.1",1);
        try {
            var rows=List.of(new Matching.Row("orders",2,"O1",null,"100","2026-12-01","orders:2"));
            assertEquals(rows,offline.rows(UUID.randomUUID(),UUID.randomUUID(),"O1",()->rows));
            assertTrue(offline.allow("a",1,1));
            assertFalse(offline.allow("a",1,1));
        } finally { offline.close(); }
    }

    @SuppressWarnings("unchecked")
    @Test void publicationFailureReschedulesThenQuarantines() throws Exception {
        var id=seed(db,mapper).eventId();
        KafkaTemplate<String,String> broker=mock(KafkaTemplate.class);
        when(broker.send(eq(Reporting.TYPE),eq(id.toString()),anyString()))
                .thenReturn(CompletableFuture.failedFuture(new IllegalStateException()));
        var publisher=new OutboxPublisher(db,tx,broker);
        for (int i=1;i<=4;i++) {
            db.sql("UPDATE delivery SET available_at=CURRENT_TIMESTAMP WHERE id=?").param(id).update();
            var earliest=Instant.now().minusSeconds(1);
            publisher.publish(id);
            assertEquals(i==4?"QUARANTINED":"PENDING",state(id));
            if(i<4) {
                long delay=10L<<(i-1);
                var due=db.sql("SELECT available_at FROM delivery WHERE id=?").param(id)
                    .query(java.time.OffsetDateTime.class).single().toInstant();
                assertTrue(due.isAfter(earliest.plusSeconds(delay)));
                assertTrue(due.isBefore(Instant.now().plusSeconds(delay+1)));
            }
            assertEquals(i,db.sql("SELECT attempts FROM delivery WHERE id=?").param(id).query(Integer.class).single());
        }
    }

    @SuppressWarnings("unchecked")
    @Test void inboxReplayAndPoisonedEnvelopeDoNotDuplicateOrOverwrite() throws Exception {
        var event=seed(db,mapper);
        var id=event.eventId();
        String payload=mapper.writeValueAsString(event);
        KafkaTemplate<String,String> broker=mock(KafkaTemplate.class);
        when(broker.send(Reporting.TYPE,id.toString(),payload)).thenReturn(CompletableFuture.completedFuture(null));
        var publisher=new OutboxPublisher(db,tx,broker);
        publisher.publish(id);
        assertEquals("SENT",state(id));
        var consumer=new ReportConsumer(db,tx,reporting);
        long offset=new Random().nextLong(1_000_000_000L);
        var bad=new ConsumerRecord<>(Reporting.TYPE,0,offset,id.toString(),"{}");
        consumer.consume(bad);
        consumer.consume(bad);
        assertEquals("SENT",state(id));
        assertEquals(1,db.sql("SELECT count(*) FROM broker_quarantine WHERE topic=? AND partition_no=0 AND offset_no=?")
                .params(Reporting.TYPE,offset).query(Integer.class).single());
        var good=new ConsumerRecord<>(Reporting.TYPE,0,offset+1,id.toString(),payload);
        tx.executeWithoutResult(status->{ consumer.consume(good); status.setRollbackOnly(); });
        assertEquals("SENT",state(id));
        consumer.consume(good);
        consumer.consume(good);
        assertEquals("DONE",state(id));
        assertEquals(1,db.sql("SELECT count(*) FROM report_snapshot WHERE event_id=?").param(id).query(Integer.class).single());
    }
}

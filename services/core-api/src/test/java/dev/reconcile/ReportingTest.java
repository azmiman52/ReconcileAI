package dev.reconcile;

import java.util.*;
import java.time.Instant;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties={
    "spring.datasource.url=${TEST_DATABASE_URL:jdbc:h2:mem:reporting;MODE=PostgreSQL;DB_CLOSE_DELAY=-1}",
    "spring.datasource.username=${TEST_DATABASE_USER:sa}",
    "spring.datasource.password=${TEST_DATABASE_PASSWORD:}",
    "reconcile.reporting.enabled=false"
})
class ReportingTest {
    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    @Autowired Reporting worker;
    @Autowired TransactionTemplate tx;

    @Test void interruptedDeliveryAndReplay() throws Exception {
        UUID org=UUID.randomUUID(),run=UUID.randomUUID(),pair=UUID.randomUUID(),id=UUID.randomUUID();
        db.sql("INSERT INTO account VALUES(?)").param(org.toString()).update();
        db.sql("INSERT INTO organization VALUES(?,?,?,?)").params(org,"Test",org.toString(),id).update();
        db.sql("INSERT INTO file_pair VALUES(?,?,?,?,?)").params(org,pair,"test",4,5).update();
        db.sql("INSERT INTO reconciliation(org,id,pair,expected,received,total,matched) VALUES(?,?,?,2205000,2220000,5,1)")
            .params(org,run,pair).update();
        String data=json.writeValueAsString(new Reporting.Event(id,org,run,Reporting.TYPE,Instant.now(),5,1));
        db.sql("INSERT INTO delivery(id,org,run_id,envelope) VALUES(?,?,?,?)").params(id,org,run,data).update();
        tx.executeWithoutResult(t->{ assertTrue(worker.deliver(id)); t.setRollbackOnly(); });
        assertEquals(0,count(id));
        assertTrue(worker.deliver(id));
        assertFalse(worker.deliver(id));
        db.sql("UPDATE delivery SET state='PENDING' WHERE id=?").param(id).update();
        assertTrue(worker.deliver(id));
        assertEquals(1,count(id));
        db.sql("UPDATE delivery SET state='PENDING',envelope='{}' WHERE id=?").param(id).update();
        assertFalse(worker.deliver(id));
        assertEquals("QUARANTINED",db.sql("SELECT state FROM delivery WHERE id=?").param(id).query(String.class).single());
        assertEquals(1,count(id));
    }

    private int count(UUID id) {
        return db.sql("SELECT count(*) FROM report_snapshot WHERE event_id=?").param(id).query(Integer.class).single();
    }
}

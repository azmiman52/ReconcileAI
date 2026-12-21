package dev.reconcile;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;

/** Only run via tests/resilience/run.ps1, which owns the disposable project. */
@EnabledIfSystemProperty(named="drill.file",matches=".+")
@SpringBootTest(properties={
    "spring.datasource.url=jdbc:h2:mem:resilience;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa","spring.datasource.password=",
    "spring.kafka.bootstrap-servers=127.0.0.1:29792",
    "reconcile.reporting.enabled=false","reconcile.kafka.producer=true","reconcile.kafka.consumer=true",
    "reconcile.kafka.poll-ms=100","logging.level.org.apache.kafka=ERROR"
})
class ResilienceTest {
    @Autowired JdbcClient db;
    @Autowired ObjectMapper mapper;
    @Autowired KafkaTemplate<String,String> kafka;

    private void compose(String action) throws Exception {
        var process=new ProcessBuilder("docker","--context",System.getProperty("drill.context"),
            "compose","-p","rai-resilience","-f",System.getProperty("drill.file"),action,"redis","kafka")
            .inheritIO().start();
        assertTrue(process.waitFor(90,TimeUnit.SECONDS));
        assertEquals(0,process.exitValue());
    }

    private int count(String query) {
        return db.sql(query).query(Integer.class).single();
    }

    private void completed(int n) {
        await().atMost(Duration.ofSeconds(120)).until(() ->
            count("SELECT count(*) FROM delivery WHERE state='DONE'")==n);
        assertEquals(n,count("SELECT count(*) FROM report_snapshot"));
    }

    @Test void recoveryAndReplay() throws Exception {
        var cache=new AutomationCache(mapper,true,"127.0.0.1",29793);
        var org=UUID.randomUUID();
        var pair=UUID.randomUUID();
        var rows=List.of(new Matching.Row("orders",2,"O1",null,"100","2026-12-01","orders:2"));
        try {
            assertEquals(rows,cache.rows(org,pair,"O1",()->rows));
            assertEquals(rows,cache.rows(org,pair,"O1",List::of));
            AutomationTest.seed(db,mapper);
            completed(1);
            boolean cold=Boolean.getBoolean("drill.cold");
            compose(cold?"stop":"pause");
            AutomationTest.seed(db,mapper);
            boolean[] loaded={false};
            assertEquals(rows,cache.rows(org,pair,"O1",()->{ loaded[0]=true; return rows; }));
            assertTrue(loaded[0]);
            assertTrue(cache.allow("local",1,1));
            assertFalse(cache.allow("local",1,1));
            await().atMost(Duration.ofSeconds(30)).until(() ->
                count("SELECT count(*) FROM delivery WHERE state='PENDING' AND attempts>0")==1);
            compose(cold?"start":"unpause");
            completed(2);
            await().atMost(Duration.ofSeconds(30)).until(() -> {
                cache.rows(org,pair,"O1",()->rows);
                return rows.equals(cache.rows(org,pair,"O1",List::of));
            });
            long start=System.nanoTime();
            for(int i=0;i<500;i++) assertEquals(rows,cache.rows(org,pair,"O1",List::of));
            System.out.printf("DRILL 500 signed Redis hits %.3fs%n",(System.nanoTime()-start)/1e9);
            start=System.nanoTime();
            var events=new ArrayList<Reporting.Event>();
            for(int i=0;i<250;i++) events.add(AutomationTest.seed(db,mapper));
            completed(252);
            System.out.printf("DRILL 250 new outbox deliveries %.3fs%n",(System.nanoTime()-start)/1e9);
            var sends=new ArrayList<java.util.concurrent.Future<?>>();
            for(var event:events)
                sends.add(kafka.send(Reporting.TYPE,event.eventId().toString(),mapper.writeValueAsString(event)));
            for(var send:sends) send.get(20,TimeUnit.SECONDS);
            // The single partition guarantees the invalid sentinel follows every replay.
            kafka.send(Reporting.TYPE,"sentinel","invalid").get(20,TimeUnit.SECONDS);
            await().atMost(Duration.ofSeconds(30)).until(() ->
                count("SELECT count(*) FROM broker_quarantine WHERE reason='INVALID_KEY'")==1);
            assertEquals(1,count("SELECT count(*) FROM broker_quarantine"));
            completed(252);
            assertEquals(252,count("SELECT count(DISTINCT event_id) FROM report_snapshot"));
            System.out.println("DRILL 250 replayed, 252 unique snapshots, sentinel quarantined");
        } finally { cache.close(); }
    }
}

package dev.reconcile;

import java.util.*;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.test.annotation.DirtiesContext;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfSystemProperty(named="automation.broker",matches="true")
@SpringBootTest(properties={
    "spring.datasource.url=jdbc:h2:mem:broker;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa","spring.datasource.password=",
    "reconcile.reporting.enabled=false","reconcile.kafka.producer=true","reconcile.kafka.consumer=true",
    "reconcile.kafka.poll-ms=500","logging.level.org.apache.kafka=WARN","logging.level.kafka=WARN"
})
@EmbeddedKafka(partitions=1,kraft=true,topics=Reporting.TYPE,bootstrapServersProperty="spring.kafka.bootstrap-servers",
    brokerProperties={"group.initial.rebalance.delay.ms=0","num.network.threads=2","num.io.threads=2"})
@DirtiesContext
class AutomationBrokerTest {
    @Autowired JdbcClient db;
    @Autowired ObjectMapper mapper;
    @Autowired KafkaTemplate<String,String> broker;

    @Test void runTraversesBrokerAndDuplicateIsConsumedBeforePoisonPill() throws Exception {
        var event=AutomationTest.seed(db,mapper);
        var id=event.eventId();
        await().atMost(Duration.ofSeconds(45)).until(()->"DONE".equals(db.sql("SELECT state FROM delivery WHERE id=?")
                .param(id).query(String.class).single()));
        broker.send(Reporting.TYPE,id.toString(),mapper.writeValueAsString(event)).get(10,TimeUnit.SECONDS);
        var bad=broker.send(Reporting.TYPE,id.toString(),"invalid").get(10,TimeUnit.SECONDS).getRecordMetadata();
        await().atMost(Duration.ofSeconds(15)).until(()->db.sql(
                "SELECT count(*) FROM broker_quarantine WHERE topic=? AND partition_no=? AND offset_no=? AND reason='UNKNOWN_ENVELOPE'")
                .params(bad.topic(),bad.partition(),bad.offset()).query(Integer.class).single()==1);
        assertEquals(1,db.sql("SELECT count(*) FROM report_snapshot WHERE event_id=?").param(id).query(Integer.class).single());
    }
}

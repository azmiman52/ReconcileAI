package dev.reconcile;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import java.time.Instant;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={
    "spring.datasource.url=${TEST_DATABASE_URL:jdbc:h2:mem:analytics;MODE=PostgreSQL;DB_CLOSE_DELAY=-1}",
    "spring.datasource.username=${TEST_DATABASE_USER:sa}",
    "spring.datasource.password=${TEST_DATABASE_PASSWORD:}"
})
@AutoConfigureMockMvc
class AnalyticsTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcClient db;
    @Autowired AnalyticsController controller;
    String admin=UUID.randomUUID().toString(),analyst=UUID.randomUUID().toString(),reviewer=UUID.randomUUID().toString();
    UUID org=UUID.randomUUID(),other=UUID.randomUUID(),run;
    String path="/api/v1/organizations/"+org,foreign="/api/v1/organizations/"+other;
    String schedules=path+"/report-schedules";

    private RequestPostProcessor user(String id) {
        return jwt().jwt(j->j.subject(id).expiresAt(Instant.now().plusSeconds(300)));
    }
    private JsonNode ok(RequestBuilder req) throws Exception {
        return json.readTree(mvc.perform(req).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    }
    private MockHttpServletRequestBuilder body(MockHttpServletRequestBuilder req,String actor,Object value) throws Exception {
        return req.with(user(actor)).contentType("application/json").content(json.writeValueAsBytes(value));
    }
    @BeforeEach void seed() throws Exception {
        for(var actor:List.of(admin,analyst,reviewer)) db.sql("INSERT INTO account VALUES(?)").param(actor).update();
        for(var id:List.of(org,other)){
            db.sql("INSERT INTO organization VALUES(?,?,?,?)").params(id,"Synthetic",admin,UUID.randomUUID()).update();
            db.sql("INSERT INTO membership VALUES(?,?,'ADMIN'),(?,?,'ANALYST')")
                .params(id,admin,id,analyst).update();
        }
        db.sql("INSERT INTO membership VALUES(?,?,'REVIEWER')").params(org,reviewer).update();
        String orders="order_id,amount_idr,date\nA,100000,2026-12-01\nB,100,2026-12-01\nC,100,2026-12-01\nD,100,2026-12-01\n";
        String settlements="""
            settlement_id,order_id,amount,currency,idr_rate,kind,date
            S1,A,100000,IDR,1,SALE,2026-12-01
            S2,A,20000,IDR,1,CHARGEBACK,2026-12-01
            S3,B,200,IDR,1,SALE,2026-12-01
            S4,C,100,IDR,1,SALE,2026-12-01
            S5,D,101,IDR,1,SALE,2026-12-01
            S5,D,1,IDR,1,CHARGEBACK,2026-12-01
            """;
        var pair=ok(multipart(path+"/imports").file("orders",orders.getBytes(UTF_8))
                .file("settlements",settlements.getBytes(UTF_8)).header("Idempotency-Key",UUID.randomUUID()).with(user(analyst)));
        run=UUID.fromString(ok(body(post(path+"/runs").header("Idempotency-Key",UUID.randomUUID()),
            analyst,Map.of("importId",pair.required("importId")))).required("runId").asText());
    }

    @Test void chargebacksAndVersionedPriority() throws Exception {
        String url=path+"/runs/"+run+"/analytics";
        var report=ok(get(url).with(user(reviewer)));
        assertEquals("100300",report.get("expectedIdr").asText());
        assertEquals("80400",report.get("receivedIdr").asText());
        assertEquals("19900",report.get("differenceIdr").asText());
        assertEquals(4,report.get("total").asInt());
        assertEquals(1,report.get("matched").asInt());
        assertEquals(3,report.get("open").asInt());
        assertEquals(2,report.get("chargebacks").asInt());
        assertEquals(2,report.get("highPriority").asInt());
        for(var name:List.of("CHARGEBACK_REVIEW","MATCHED","AMOUNT_MISMATCH","AMBIGUOUS"))
            assertEquals(1,report.path("byClassification").required(name).asInt());
        String rule=path+"/review-rule";
        var change=Map.of("thresholdIdr","100","version",0);
        mvc.perform(body(put(rule),analyst,change)).andExpect(status().isForbidden());
        mvc.perform(body(put(rule),admin,Map.of("thresholdIdr","0","version",0))).andExpect(status().isBadRequest());
        assertEquals(1,ok(body(put(rule),admin,change)).required("version").asInt());
        mvc.perform(body(put(rule),admin,change)).andExpect(status().isConflict());
        assertEquals(3,ok(get(url).with(user(admin))).required("highPriority").asInt());
        assertEquals(0,ok(get(foreign+"/review-rule").with(user(admin))).required("version").asInt());
        mvc.perform(get(foreign+"/runs/"+run+"/analytics").with(user(admin))).andExpect(status().isNotFound());
        String id=report.path("highPriorityCaseIds").get(0).asText();
        ok(body(post(path+"/cases/"+id+"/decisions").header("Idempotency-Key",UUID.randomUUID()),
            reviewer,Map.of("action","APPROVE","reason","Checked","version",1)));
        var after=ok(get(url).with(user(admin)));
        assertEquals(2,after.get("highPriority").asInt());
        assertEquals(1,after.get("resolved").asInt());
        assertEquals(report.get("byClassification"),after.get("byClassification"));
    }

    private MockHttpServletRequestBuilder schedule(String url,String actor,UUID key,int hours) throws Exception {
        return body(post(url).header("Idempotency-Key",key),actor,Map.of("runId",run,"intervalHours",hours,"due",due));
    }
    private final String due=Instant.now().plusSeconds(3600).toString();
    private void ready(UUID id,int hours) {
        db.sql("UPDATE report_schedule SET next_due=? WHERE org=? AND id=?")
            .params(java.time.OffsetDateTime.now().minusHours(hours),org,id).update();
    }

    @Test void recurringSnapshotsAndCancellation() throws Exception {
        var key=UUID.randomUUID();
        mvc.perform(schedule(schedules,reviewer,key,1)).andExpect(status().isForbidden());
        mvc.perform(schedule(schedules,analyst,key,0)).andExpect(status().isBadRequest());
        mvc.perform(schedule(foreign+"/report-schedules",analyst,key,1)).andExpect(status().isNotFound());
        var first=ok(schedule(schedules,analyst,key,1));
        assertEquals(first,ok(schedule(schedules,analyst,key,1)));
        mvc.perform(schedule(schedules,analyst,key,2)).andExpect(status().isConflict());
        var id=UUID.fromString(first.get("id").asText());
        controller.dispatch();
        assertEquals(0,ok(get(schedules).with(user(admin))).get(0).get("reportCount").asInt());
        ready(id,6);
        controller.dispatch();
        controller.dispatch();
        var once=ok(get(schedules).with(user(reviewer))).get(0);
        assertEquals(1,once.get("reportCount").asInt());
        assertEquals("19900",once.path("lastReport").path("differenceIdr").asText());
        ready(id,2);
        controller.dispatch();
        assertTrue(ok(get(foreign+"/report-schedules").with(user(admin))).isEmpty());
        mvc.perform(post(foreign+"/report-schedules/"+id+"/cancel").with(user(analyst))).andExpect(status().isNotFound());
        String cancel=schedules+"/"+id+"/cancel";
        mvc.perform(post(cancel).with(user(admin))).andExpect(status().isForbidden());
        var cancelled=ok(post(cancel).with(user(analyst)));
        assertEquals("CANCELLED",cancelled.get("state").asText());
        assertEquals(2,cancelled.get("reportCount").asInt());
        assertEquals(cancelled,ok(post(cancel).with(user(analyst))));
        ready(id,3);
        controller.dispatch();
        assertEquals(2,db.sql("SELECT COUNT(*) FROM scheduled_report WHERE org=? AND schedule_id=?")
            .params(org,id).query(Integer.class).single());
        assertEquals(1,ok(get(path+"/runs").with(user(analyst))).size());
    }

    @Test void lostMembershipCancelsInsteadOfGenerating() throws Exception {
        var result=ok(schedule(schedules,analyst,UUID.randomUUID(),24));
        var id=UUID.fromString(result.get("id").asText());
        db.sql("DELETE FROM membership WHERE org_id=? AND subject=?").params(org,analyst).update();
        ready(id,1);
        controller.dispatch();
        var job=ok(get(schedules).with(user(admin))).get(0);
        assertEquals("CANCELLED",job.get("state").asText());
        assertEquals(0,job.get("reportCount").asInt());
        mvc.perform(get(schedules).with(user(analyst))).andExpect(status().isNotFound());
    }
}

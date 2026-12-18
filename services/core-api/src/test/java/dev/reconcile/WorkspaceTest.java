package dev.reconcile;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.UUID;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
    "spring.datasource.url=${TEST_DATABASE_URL:jdbc:h2:mem:workspace;MODE=PostgreSQL;DB_CLOSE_DELAY=-1}",
    "spring.datasource.username=${TEST_DATABASE_USER:sa}",
    "spring.datasource.password=${TEST_DATABASE_PASSWORD:}"
})
@AutoConfigureMockMvc
class WorkspaceTest {
    static final String ORGS = "/api/v1/organizations";
    @Autowired MockMvc mvc;
    @Autowired JdbcClient db;
    @Autowired ObjectMapper mapper;

    private static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor verified(String subject) {
        return jwt().jwt(j -> j.subject(subject).expiresAt(java.time.Instant.now().plusSeconds(300)));
    }

    private String login() throws Exception {
        var sub = UUID.randomUUID().toString();
        for (int i=0; i<2; i++) {
            mvc.perform(post("/api/v1/me").with(verified(sub)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.subject").value(sub));
        }
        return sub;
    }
    private String create(String user, UUID key, String name, int code) throws Exception {
        var response = mvc.perform(post(ORGS).with(verified(user))
                .header("Idempotency-Key", key).contentType("application/json")
                .content(mapper.writeValueAsBytes(new WorkspaceController.Create(name))))
                .andExpect(status().is(code)).andReturn().getResponse();
        if (code != 200) return null;
        var org = mapper.readTree(response.getContentAsString());
        assertEquals("ADMIN",org.path("role").asText());
        return org.path("id").asText();
    }

    @Test void anonymousAndMalformedRequestsFail() throws Exception {
        mvc.perform(get(ORGS)).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/me").with(verified(" ")))
                .andExpect(status().isUnauthorized());
        var user = login();
        create(user,UUID.randomUUID(),"  ",400);
        mvc.perform(post(ORGS).with(verified(user)).contentType("application/json").content("{}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post(ORGS).with(verified(user)).header("Idempotency-Key",UUID.randomUUID())
                .contentType("application/json").content("{\"name\":\"Shop\",\"role\":\"ADMIN\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test void simultaneousCreationIsIdempotent() throws Exception {
        String user = login();
        UUID key = UUID.randomUUID();
        try (var executor = Executors.newFixedThreadPool(2)) {
            var a = executor.submit(() -> create(user,key,"Shop",200));
            var b = executor.submit(() -> create(user,key,"Shop",200));
            assertEquals(a.get(),b.get());
        }
        create(user,key,"Other",409);
        mvc.perform(get(ORGS).with(verified(user)))
                .andExpect(jsonPath("$.length()").value(1));
        assertEquals(1,db.sql("SELECT count(*) FROM membership_audit WHERE actor=?").param(user)
                .query(Integer.class).single());
    }

    private void grant(String owner,String url,String user,String role,int code) throws Exception {
        mvc.perform(put(url).with(verified(owner)).contentType("application/json")
                .content(mapper.writeValueAsBytes(new WorkspaceController.Member(user,role))))
                .andExpect(status().is(code));
    }

    @Test void accessIsScopedAndImmediatelyRevocable() throws Exception {
        String owner=login(), user=login();
        String org=ORGS+"/"+create(owner,UUID.randomUUID(),"Store",200);
        String members=org+"/members";
        var ordinary=verified(user);
        var admin=verified(owner);
        mvc.perform(get(ORGS).with(ordinary)).andExpect(jsonPath("$.length()").value(0));
        mvc.perform(get(org).with(ordinary)).andExpect(status().isNotFound());
        grant(user,members,user,"ANALYST",404);
        grant(owner,members,"unknown","ANALYST",404);
        grant(owner,members,user,"ADMIN",400);
        grant(owner,members,owner,"ANALYST",409);
        mvc.perform(delete(members+"/"+owner).with(admin)).andExpect(status().isConflict());
        grant(owner,members,user,"ANALYST",200);
        grant(owner,members,user,"ANALYST",200);
        mvc.perform(get(org).with(ordinary)).andExpect(jsonPath("$.role").value("ANALYST"));
        grant(user,members,user,"REVIEWER",403);
        mvc.perform(get(members).with(ordinary)).andExpect(status().isForbidden());
        grant(owner,members,user,"REVIEWER",200);
        mvc.perform(get(members).with(admin)).andExpect(jsonPath("$.length()").value(2));
        mvc.perform(get(org).with(ordinary)).andExpect(jsonPath("$.role").value("REVIEWER"));
        mvc.perform(delete(members+"/"+user).with(admin)).andExpect(status().isNoContent());
        mvc.perform(get(org).with(ordinary)).andExpect(status().isNotFound());
        assertEquals(4,db.sql("SELECT count(*) FROM membership_audit WHERE actor=?").param(owner)
                .query(Integer.class).single());
    }
}

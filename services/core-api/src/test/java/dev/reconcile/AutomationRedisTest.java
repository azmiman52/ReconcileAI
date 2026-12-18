package dev.reconcile;

import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import static org.junit.jupiter.api.Assertions.*;

@EnabledIfSystemProperty(named="automation.redis.port",matches="[0-9]+")
class AutomationRedisTest {
    @Test void signedReadIsTenantScopedAndQuotaIsShared() {
        int port=Integer.getInteger("automation.redis.port");
        var cache=new AutomationCache(new ObjectMapper(),true,"127.0.0.1",port);
        var second=new AutomationCache(new ObjectMapper(),true,"127.0.0.1",port);
        var org=UUID.randomUUID();
        var pair=UUID.randomUUID();
        var rows=List.of(new Matching.Row("orders",2,"O1",null,"100","2026-12-01","orders:2"));
        try {
            assertEquals(rows,cache.rows(org,pair,"O1",()->rows));
            assertEquals(rows,cache.rows(org,pair,"O1",()->fail("Expected a Redis hit")));
            assertTrue(cache.rows(UUID.randomUUID(),pair,"O1",List::of).isEmpty());
            assertTrue(cache.rows(org,UUID.randomUUID(),"O1",List::of).isEmpty());
            assertTrue(second.rows(org,pair,"O1",List::of).isEmpty());
            assertTrue(cache.allow(org.toString(),1,1));
            assertFalse(second.allow(org.toString(),1,1));
            assertTrue(second.allow(org.toString(),1,2));
        } finally { cache.close(); second.close(); }
    }
}

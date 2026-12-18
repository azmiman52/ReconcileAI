package dev.reconcile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.core.type.TypeReference;
import io.lettuce.core.*;
import io.lettuce.core.api.StatefulRedisConnection;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.security.*;
import java.time.Duration;
import java.util.*;
import java.util.function.Supplier;
import static java.nio.charset.StandardCharsets.UTF_8;

@Component
class AutomationCache {
    private final ObjectMapper mapper;
    private final RedisClient client;
    private final byte[] secret = new byte[32];
    private StatefulRedisConnection<String,String> connection;
    private volatile long retryAt;
    private final Map<String,Integer> local = new HashMap<>();
    private long window;

    AutomationCache(ObjectMapper mapper, @Value("${reconcile.redis.enabled:false}") boolean enabled,
                    @Value("${spring.data.redis.host:127.0.0.1}") String host,
                    @Value("${spring.data.redis.port:6379}") int port) {
        this.mapper = mapper;
        if (!enabled) { client = null; return; }
        new SecureRandom().nextBytes(secret);
        Duration timeout = Duration.ofMillis(500);
        client = RedisClient.create(RedisURI.Builder.redis(host,port).withTimeout(timeout).build());
        client.setOptions(ClientOptions.builder().autoReconnect(false)
            .socketOptions(SocketOptions.builder().connectTimeout(timeout).build()).build());
    }

    private synchronized StatefulRedisConnection<String,String> connect() {
        if (client == null || retryAt > System.currentTimeMillis()) return null;
        if (connection == null || !connection.isOpen()) {
            try { connection = client.connect(); }
            catch (RedisException unavailable) { pause(); return null; }
        }
        return connection;
    }

    private synchronized void pause() {
        retryAt = System.currentTimeMillis()+5000;
        if (connection != null) connection.closeAsync();
        connection = null;
    }

    @PreDestroy void close() {
        if (connection != null) connection.close();
        if (client != null) client.shutdown();
    }

    // Redis never supplies unsigned financial evidence. Restarts turn old entries into misses.
    private String sign(String key,String body) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret,"HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal((key+"\n"+body).getBytes(UTF_8)));
        } catch (GeneralSecurityException ex) { throw new IllegalStateException(ex); }
    }

    List<Matching.Row> rows(UUID org, UUID pair, String orderId, Supplier<List<Matching.Row>> load) {
        if (orderId == null) return load.get();
        var c = connect();
        if (c == null) return load.get();
        String key = "reconcile:v2:rows:"+org+":"+pair+":"+orderId;
        try {
            String value = c.sync().get(key);
            if (value != null && value.length()>64 && value.startsWith(sign(key,value.substring(64)))) {
                return mapper.readValue(value.substring(64), new TypeReference<List<Matching.Row>>() {});
            }
        } catch (RedisException ex) { pause(); return load.get(); }
        catch (com.fasterxml.jackson.core.JsonProcessingException ignored) { /* Reload canonical records. */ }
        var rows = load.get();
        if (!rows.isEmpty() && rows.size()<=100) {
            try {
                String body = mapper.writeValueAsString(rows);
                c.sync().setex(key,300,sign(key,body)+body);
            } catch (RedisException ex) { pause(); }
            catch (com.fasterxml.jackson.core.JsonProcessingException ignored) { /* Cache is optional. */ }
        }
        return rows;
    }

    boolean allow(String subject,int limit,long minute) {
        var c = connect();
        if (c != null) {
            String key = "reconcile:v2:limit:"+minute+":"+subject;
            try {
                Long n = c.sync().eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],120) end; return n",
                        ScriptOutputType.INTEGER, new String[]{key});
                return n<=limit;
            } catch (RedisException ex) { pause(); }
        }
        synchronized (local) {
            if (window!=minute) { local.clear(); window=minute; }
            if (local.size()>=10000 && !local.containsKey(subject)) return false;
            return local.merge(subject,1,Integer::sum)<=limit;
        }
    }
}

@Component
@ConditionalOnProperty(name="reconcile.redis.enabled",havingValue="true")
class AutomationLimit implements WebMvcConfigurer, HandlerInterceptor {
    private final AutomationCache cache;
    private final int limit;

    AutomationLimit(AutomationCache cache,@Value("${reconcile.redis.limit:60}") int limit) {
        if (limit<1) throw new IllegalArgumentException("Rate limit must be positive");
        this.cache=cache;
        this.limit=limit;
    }

    @Override public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/v1/**");
    }

    @Override public boolean preHandle(HttpServletRequest request,HttpServletResponse response,Object handler) {
        if (request.getUserPrincipal() instanceof JwtAuthenticationToken jwt) {
            String subject = WorkspaceController.actor(jwt.getToken());
            long seconds = System.currentTimeMillis()/1000;
            if (!cache.allow(subject,limit,seconds/60)) {
                response.setStatus(429);
                response.setHeader("Retry-After",Long.toString(60-seconds%60));
                return false;
            }
        }
        return true;
    }
}

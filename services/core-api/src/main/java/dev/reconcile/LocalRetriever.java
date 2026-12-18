package dev.reconcile;

import java.net.URI;
import java.net.http.*;
import java.io.IOException;
import java.time.Duration;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import static java.nio.charset.StandardCharsets.UTF_8;

@Component
final class LocalRetriever {
    static final String MODEL="clause-nb-v1";
    // Pinned complete synthetic corpus. Any change needs a fresh policy review.
    static final String APPROVED="934437cd20b869867a8f66a8935789b7fa3f42567f5fd0077db87577681fa9a9";
    record Rank(Integer index, Double confidence, String model) {}
    private final ObjectMapper json;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofMillis(500)).build();
    LocalRetriever(ObjectMapper json) { this.json=json; }

    static boolean approved(String[] corpus) {
        return corpus.length==3 && Arrays.stream(corpus).allMatch(Objects::nonNull) &&
            APPROVED.equals(ReconciliationController.hash(String.join("\n",corpus).getBytes(UTF_8)));
    }

    static boolean supported(Rank r) {
        return r!=null && MODEL.equals(r.model) && Integer.valueOf(1).equals(r.index) &&
            r.confidence!=null && r.confidence>=0.8 && r.confidence<=1.0;
    }

    Rank retrieve() throws IOException, InterruptedException {
        var resource=new ClassPathResource("demo-clauses.json");
        if (!resource.exists()) return null;
        String[] corpus=json.readValue(resource.getContentAsByteArray(),String[].class);
        if (!approved(corpus)) return null;
        var request=HttpRequest.newBuilder(URI.create("http://127.0.0.1:18764/rank"))
            .timeout(Duration.ofSeconds(2)).header("Content-Type","application/json")
            .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(corpus))).build();
        // Never send source rows, identity or amounts to the classifier.
        var response=http.send(request,HttpResponse.BodyHandlers.ofString());
        if (response.statusCode()!=200) throw new IOException("Ranker unavailable");
        return json.readValue(response.body(),Rank.class);
    }
}

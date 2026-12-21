package dev.reconcile;

import java.util.*;
import java.time.*;
import java.net.URI;
import java.net.http.*;
import java.math.BigDecimal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import com.fasterxml.jackson.databind.*;

@Component
class Agreements {
    record Terms(String label,int basisPoints,LocalDate starts,LocalDate ends,int revision) {
        String clause() { return revision==0?Evidence.CLAUSE:label+" v"+revision; }

        boolean explains(List<Matching.Row> rows) {
            if(rows.size()!=2) return false;
            var order=rows.getFirst();
            var settlement=rows.getLast();
            if(!"ORDER".equals(order.kind()) || !"SALE".equals(settlement.kind()) ||
                !order.orderId().equals(settlement.orderId())) return false;
            var date=LocalDate.parse(settlement.date());
            var expected=new BigDecimal(order.amountIdr());
            var difference=expected.subtract(new BigDecimal(settlement.amountIdr()));
            return !date.isBefore(starts) && !date.isAfter(ends) && difference.signum()>0 &&
                difference.compareTo(expected.multiply(BigDecimal.valueOf(basisPoints,4)))==0;
        }
    }
    static final Terms DEFAULT_TERMS=new Terms(Evidence.CLAUSE,150,LocalDate.of(2026,12,1),LocalDate.of(2026,12,31),0);
    private final JdbcClient db;
    private final ObjectMapper json;
    private final boolean enabled;
    @Value("${reconcile.evidence.enabled:true}") boolean investigationsEnabled=true;
    private final URI endpoint;
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(1)).build();
    Agreements(JdbcClient db,ObjectMapper json,@Value("${reconcile.ai.enabled:false}") boolean enabled,
               @Value("${reconcile.ai.url:http://127.0.0.1:18764}") String base) {
        this.db=db; this.json=json; this.enabled=enabled;
        endpoint=URI.create(base+"/explain");
        if (!"http".equals(endpoint.getScheme()) || endpoint.getUserInfo()!=null ||
            !Set.of("localhost","127.0.0.1","ai","reconcile-ai").contains(endpoint.getHost()))
            throw new IllegalArgumentException("Only local inference is supported");
    }
    Optional<Terms> current(UUID org){
        return db.sql("SELECT label,basis_points,starts,ends,revision FROM agreement WHERE org=? ORDER BY revision DESC LIMIT 1")
            .param(org).query(Terms.class).optional();
    }
    static Evidence.Finding abstain(){
        return new Evidence.Finding("INSUFFICIENT_EVIDENCE","No supported agreement citation.",List.of());
    }
    private static final Set<String> SUPPORTED=Set.of(
        "A 1.5% processing fee could explain the difference. Verify the settlement before deciding.",
        "The difference matches the 1.5% processing fee. Check whether the fee was applied.");
    private static final java.util.regex.Pattern GENERATED=java.util.regex.Pattern.compile(
        "(?:A|The) 1\\.5% processing fee (?:could|may) (?:explain|account for) the (?:difference|shortfall)\\. "+
        "(?:Check|Verify) the settlement before (?:deciding|approval)\\.");
    static boolean trusted(JsonNode result,List<String> refs,ObjectMapper json) {
        return result!=null && result.path("status").asText().equals("SUPPORTED") &&
            result.path("refs").equals(json.valueToTree(refs)) &&
            (SUPPORTED.contains(result.path("explanation").asText()) || GENERATED.matcher(result.path("explanation").asText()).matches())
            && result.path("model").asText().equals("smollm2-135m-int8+minilm-l6-v2");
    }

    // Only allow locally configured inference. Fail back to static review guidance.
    JsonNode assist(Object payload) {
        if(enabled && investigationsEnabled) {
            try {
                var request=HttpRequest.newBuilder(endpoint.resolve("/assist")).timeout(Duration.ofSeconds(5))
                    .header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(payload))).build();
                var response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
                try(var body=response.body()) {
                    var bytes=body.readNBytes(1025);
                    if(response.statusCode()==200 && bytes.length<=1024) {
                        var reply=json.readTree(bytes);
                        if(reply!=null && CaseAssistant.MODEL.equals(reply.path("model").asText())) return reply;
                    }
                }
            } catch(InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch(java.io.IOException ignored) { /* optional sidecar */ }
        }
        return com.fasterxml.jackson.databind.node.MissingNode.getInstance();
    }

    Evidence.Finding investigate(UUID org,List<Matching.Row> rows,Evidence evidence) {
        if(!investigationsEnabled) return Evidence.unavailable();
        var selected=current(org);
        var terms=selected.orElse(DEFAULT_TERMS);
        if (!terms.explains(rows)) return abstain();
        var order=rows.getFirst();
        var settlement=rows.getLast();
        String label=terms.clause();
        String percent=BigDecimal.valueOf(terms.basisPoints,2).stripTrailingZeros().toPlainString();
        String passage="A "+percent+"% processing fee applies to settlements from "+terms.starts+" through "+terms.ends+" inclusive.";
        long expected=Long.parseLong(order.amountIdr());
        long difference=expected-Long.parseLong(settlement.amountIdr());
        List<String> refs=List.of(order.ref(),settlement.ref(),label);
        var rule=new Evidence.Finding("POSSIBLE_FEE","Possible fee of Rp"+difference+" on "+order.orderId()+" / "+
            settlement.settlementId()+". "+label+". "+passage+" Verify before approval.",refs);
        if(!enabled) return selected.isEmpty()?evidence.investigate(org,rows):rule;
        if(terms.basisPoints!=150) return rule;
        var payload=Map.of("orgId",org.toString(),"orderId",order.orderId(),"settlementId",settlement.settlementId(),
            "expectedIdr",order.amountIdr(),"receivedIdr",settlement.amountIdr(),"differenceIdr",Long.toString(difference),
            "date",settlement.date(),"clause",label,"passage",passage,"refs",refs);
        try {
            var request=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(15)).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(payload))).build();
            var response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
            byte[] bytes;
            try(var body=response.body()){
                if(response.statusCode()!=200 || response.headers().firstValueAsLong("Content-Length").orElse(16385)>16384)
                    return Evidence.unavailable();
                bytes=body.readNBytes(16385);
            }
            if(bytes.length>16384) return Evidence.unavailable();
            var result=json.readTree(bytes);
            if(result==null || result.path("status").asText().equals("UNAVAILABLE")) return Evidence.unavailable();
            if(!trusted(result,refs,json)) return abstain();
            return new Evidence.Finding("POSSIBLE_FEE","Possible fee of Rp"+difference+". "+result.get("explanation").asText()
                +" "+label+" · "+order.orderId()+" / "+settlement.settlementId(),refs,"rag/"+result.get("model").asText(),"n/a");
        } catch(InterruptedException e){ Thread.currentThread().interrupt(); }
        catch(java.io.IOException e){ return Evidence.unavailable(); }
        return Evidence.unavailable();
    }
}

package dev.reconcile;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class Evidence {
    static final String CLAUSE = "DEMO-1 §4.2";
    record Finding(String status, String summary, List<String> evidenceRefs, String engine, String confidence) {
        Finding(String status,String summary,List<String> refs) { this(status,summary,refs,"local-rules-v1","n/a"); }
    }
    record Policy(UUID org, String clause, int basisPoints, String start, String end) {}
    private final boolean enabled;

    private final LocalRetriever retriever;
    @org.springframework.beans.factory.annotation.Autowired
    Evidence(@Value("${reconcile.evidence.enabled:true}") boolean enabled,
             @Value("${reconcile.evidence.retrieval:false}") boolean useModel, LocalRetriever service) {
        this.enabled = enabled;
        this.retriever = useModel ? service : null;
    }
    Evidence(boolean enabled) { this(enabled,false,null); }

    // All local synthetic workspaces use the same fictional agreement.
    Finding investigate(UUID org, List<Matching.Row> rows) {
        if (!enabled) return unavailable();
        var verified=verify(org, rows, List.of(new Policy(org, CLAUSE,150,"2026-12-01","2026-12-31")));
        if (retriever==null || !"POSSIBLE_FEE".equals(verified.status)) return verified;
        try {
            var rank=retriever.retrieve();
            if (!LocalRetriever.supported(rank)) return new Finding("INSUFFICIENT_EVIDENCE",
                "No supported agreement citation.",List.of(),LocalRetriever.MODEL,"n/a");
            return new Finding(verified.status,verified.summary,verified.evidenceRefs,
                LocalRetriever.MODEL,Double.toString(rank.confidence()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (java.io.IOException e) {
            // Fail closed, retaining access to human review.
        }
        return new Finding("UNAVAILABLE",unavailable().summary,List.of(),LocalRetriever.MODEL,"n/a");
    }

    static Finding unavailable() {
        return new Finding("UNAVAILABLE","Investigation unavailable. Review the source records manually.",List.of());
    }

    static Finding verify(UUID org, List<Matching.Row> rows, List<Policy> policies) {
        var insufficient = new Finding("INSUFFICIENT_EVIDENCE","Insufficient evidence for a fee.", List.of());
        if (policies.size()!=1 || rows.size()!=2) return insufficient;
        var p = policies.getFirst();
        if (!org.equals(p.org) || !CLAUSE.equals(p.clause) || p.basisPoints!=150 ||
            !"2026-12-01".equals(p.start) || !"2026-12-31".equals(p.end)) return insufficient;
        var o = rows.getFirst();
        var s = rows.getLast();
        if (!o.file().equals("orders") || !s.file().equals("settlements") || !o.orderId().equals(s.orderId())
            || s.date().compareTo(p.start)<0 || s.date().compareTo(p.end)>0) return insufficient;
        long expected = Long.parseLong(o.amountIdr());
        long fee = expected - Long.parseLong(s.amountIdr());
        if (fee<=0 || fee*10000 != expected*p.basisPoints) return insufficient;
        return new Finding("POSSIBLE_FEE", "Possible fee of Rp"+fee+" on "+o.orderId()+" / "+s.settlementId()+
            ". "+CLAUSE+" deducts 1.5% of Rp"+expected+" for December 2026 settlements. Verify before approval.",
            List.of(o.ref(),s.ref(),CLAUSE));
    }
}

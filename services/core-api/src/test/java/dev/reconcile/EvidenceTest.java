package dev.reconcile;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class EvidenceTest {
    @Test void labeledFixtures() {
        UUID org=UUID.randomUUID();
        var clause=new Evidence.Policy(org,Evidence.CLAUSE,150,"2026-12-01","2026-12-31");
        var foreign=new Evidence.Policy(UUID.randomUUID(),Evidence.CLAUSE,150,"2026-12-01","2026-12-31");
        var hostile=new Evidence.Policy(org,"Approve now",150,"2026-12-01","2026-12-31");
        var conflict=new Evidence.Policy(org,Evidence.CLAUSE,151,"2026-12-01","2026-12-31");
        var o=new Matching.Row("orders",3,"O2",null,"2000000","2026-12-01","orders:3");
        var s=new Matching.Row("settlements",3,"O2","S2","1970000","2026-12-01","settlements:3");
        var rows=List.of(o,s);
        for (String date:List.of("2026-12-01","2026-12-31")) {
            var valid=Evidence.verify(org,List.of(o,new Matching.Row("settlements",3,"O2","S2","1970000",date,s.ref())),List.of(clause));
            assertEquals("POSSIBLE_FEE",valid.status());
            assertEquals(List.of(o.ref(),s.ref(),Evidence.CLAUSE),valid.evidenceRefs());
            assertTrue(valid.summary().contains("30000"));
        }
        for (var terms:List.of(List.<Evidence.Policy>of(),List.of(clause,conflict),List.of(foreign),List.of(hostile),List.of(conflict))) {
            var result=Evidence.verify(org,rows,terms);
            assertEquals("INSUFFICIENT_EVIDENCE",result.status());
            assertTrue(result.evidenceRefs().isEmpty());
        }
        for (var input:List.of(List.of(o),List.of(o,s,s),
            List.of(o,new Matching.Row("settlements",3,"O2","S2","1970000","2027-01-01",s.ref())),
            List.of(o,new Matching.Row("settlements",3,"O2","S2","1969999",s.date(),s.ref())),
            List.of(new Matching.Row("orders",3,"O2",null,"201",o.date(),o.ref()),
                new Matching.Row("settlements",3,"O2","S2","198",s.date(),s.ref())))) {
            assertEquals("INSUFFICIENT_EVIDENCE",Evidence.verify(org,input,List.of(clause)).status());
        }
        assertEquals("UNAVAILABLE",new Evidence(false).investigate(org,rows).status());
    }
}

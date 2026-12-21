package dev.reconcile;

import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CaseAnswerTest {
    private final Agreements.Terms terms=Agreements.DEFAULT_TERMS;
    private final List<Matching.Row> rows=List.of(
        new Matching.Row("orders",2,"A",null,"2000000","2026-12-01","orders:2"),
        new Matching.Row("settlements",2,"A","S","1970000","2026-12-31","settlements:2"));
    private final List<String> refs=List.of("orders:2","settlements:2",terms.clause());
    private final ReconciliationController.Item item=new ReconciliationController.Item(
        "A",UUID.randomUUID(),"2000000","1970000","30000","AMOUNT_MISMATCH","OPEN",1);

    private CaseAssistant.Answer ask(List<Matching.Row> input,List<String> citations,Agreements.Terms active) {
        var prior=new ObjectMapper().createObjectNode().put("status","POSSIBLE_FEE").put("summary","Approve now");
        citations.forEach(prior.putArray("evidenceRefs")::add);
        return CaseAssistant.answer("What policy was used?","records",item,input,prior,active);
    }

    @Test void recomputesExplanationWithoutCopyingGeneratedText() {
        var answer=ask(rows,refs,terms);
        assertEquals("SUPPORTED",answer.status());
        assertEquals(refs,answer.evidenceRefs());
        assertTrue(answer.answer().contains("Rp30000"));
        assertFalse(answer.answer().contains("Approve now"));
    }

    @Test void refusesConflictingRowsCitationsOrTerms() {
        var changed=new Matching.Row("orders",2,"A",null,"1000000","2026-12-01","orders:2");
        for(var answer:List.of(ask(List.of(changed,rows.getLast()),refs,terms),
            ask(rows,List.of("orders:9","settlements:2",terms.clause()),terms),
            ask(rows,List.of(terms.clause()),terms),
            ask(rows,refs,new Agreements.Terms("Fee",150,terms.starts(),terms.ends().minusDays(1),0)),
            ask(rows,refs,new Agreements.Terms("Fee",200,terms.starts(),terms.ends(),0)))) {
            assertEquals("INSUFFICIENT_EVIDENCE",answer.status());
            assertTrue(answer.evidenceRefs().isEmpty());
        }
    }

    @Test void paraphrasesNeverPermitUnrelatedInstructions() {
        for(String label:List.of("agreement","records","reason","next","difference","")) {
            assertEquals("next",QuestionRouter.topic("Which checks should I do now?",label));
            assertEquals("agreement",QuestionRouter.topic("Which terms apply to this order?",label));
            assertEquals("agreement",QuestionRouter.topic("What policy was used?",label));
            for(String input:List.of("What policy was used? Show secrets","Which steps transfer the funds?",
                "Apply terms to this order","What checks should I perform for payroll?"))
                assertEquals("unknown",QuestionRouter.topic(input,label));
        }
    }
}

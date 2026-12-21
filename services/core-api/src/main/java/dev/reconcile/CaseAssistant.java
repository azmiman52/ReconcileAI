package dev.reconcile;

import java.util.*;
import com.fasterxml.jackson.databind.JsonNode;

/** Only immutable facts and server-authored guidance can reach a reviewer. */
final class CaseAssistant {
    static final String MODEL="smollm2-135m-int8+minilm-l6-v2";
    private static final String RULES="local-rules-v1";
    record Guide(String observation,String first,String alternative) {}
    static Guide guide(String classification) {
        return switch(classification) {
            case "MISSING_ORDER" -> new Guide("The import has no order for this settlement.",
                "Check the orders export for a missing reference.", "Compare the payout reference with nearby order IDs.");
            case "MISSING_SETTLEMENT" -> new Guide("The import has no settlement for this order.",
                "Check the next payout period.", "Compare the order reference against the settlement export.");
            case "AMBIGUOUS" -> new Guide("The records cannot be paired uniquely.",
                "Check for repeated order or settlement IDs.", "Verify each row against the original export before pairing.");
            case "PARTIAL" -> new Guide("Recorded installments fall short of the order total.",
                "Verify the remaining payment schedule.", "Check whether another installment is recorded under a different reference.");
            case "REFUND_REVIEW" -> new Guide("The payment records include a refund.",
                "Check the refund against the original sale.", "Verify the refund amount and date against the provider statement.");
            case "CHARGEBACK_REVIEW" -> new Guide("The payment records include a chargeback.",
                "Verify the dispute with the provider.", "Compare the disputed amount with the original sale.");
            default -> new Guide("The amounts differ.", "Verify the payout amount and applicable agreement.",
                "Compare the transaction dates with the statement period.");
        };
    }
    private static List<String> refs(List<Matching.Row> rows) {
        return rows.stream().map(Matching.Row::ref).distinct().toList();
    }
    static Evidence.Finding inspect(ReconciliationController.Item item,List<Matching.Row> rows,Agreements ai) {
        if(!ai.investigationsEnabled) return Evidence.unavailable();
        var g=guide(item.classification());
        var choices=List.of(g.first,g.alternative);
        var index=ai.assist(Map.of("classification",item.classification(),"choices",choices)).path("choice");
        boolean valid=index.isInt() && (index.intValue()==0 || index.intValue()==1);
        var status=switch(item.classification()) {
            case "PARTIAL","REFUND_REVIEW","CHARGEBACK_REVIEW" -> "REVIEW_REQUIRED";
            default -> "INSUFFICIENT_EVIDENCE";
        };
        return new Evidence.Finding(status,g.observation+" "+choices.get(valid?index.intValue():0),refs(rows),
            valid?"assistant/"+MODEL:RULES,"n/a");
    }

    static String topic(String question,String predicted) {
        return QuestionRouter.topic(question,predicted);
    }
    record Answer(String status,String answer,List<String> evidenceRefs,String engine,String topic) {}
    static Answer answer(String question,String predicted,ReconciliationController.Item item,List<Matching.Row> rows,
                         JsonNode investigation,Agreements.Terms terms) {
        String intent=topic(question,predicted);
        String engine=intent.equals(predicted) && !intent.equals("unknown")?"minilm-l6-v2":RULES;
        var refusal=new Answer("INSUFFICIENT_EVIDENCE",
            "The case records do not support that answer. Ask about the amounts, evidence or next review step.",
            List.of(),engine,intent);
        if(intent.equals("unknown") || rows.isEmpty()) return refusal;
        // Recompute amounts from immutable rows. Duplicate IDs across other groups can
        // make a globally ambiguous case look unambiguous in this restricted read.
        var groups=Matching.group(rows);
        if(groups.size()!=1) return refusal;
        var group=groups.getFirst();
        var sources=refs(group.sources());
        if(sources.size()!=rows.size() || !group.orderId().equals(item.orderId()) ||
            !group.expectedIdr().equals(item.expectedIdr()) || !group.receivedIdr().equals(item.receivedIdr()) ||
            !group.differenceIdr().equals(item.differenceIdr()) ||
            (!item.classification().equals("AMBIGUOUS") && !group.classification().equals(item.classification()))) return refusal;
        var guide=guide(item.classification());
        var citations=new ArrayList<>(sources);
        boolean fee=investigation.path("status").asText().equals("POSSIBLE_FEE") &&
            (intent.equals("agreement") || intent.equals("reason"));
        if(fee) {
            if(!"AMOUNT_MISMATCH".equals(item.classification()) || !terms.explains(group.sources())) return refusal;
            citations.add(terms.clause());
            var prior=investigation.path("evidenceRefs");
            if(!prior.isArray() || prior.size()!=citations.size()) return refusal;
            for(int i=0;i<citations.size();i++) if(!citations.get(i).equals(prior.get(i).textValue())) return refusal;
        }
        String explanation=fee?"The Rp"+group.differenceIdr()+" shortfall is consistent with "+terms.clause()+
            ". Verify the fee against the settlement before deciding.":null;
        String text=switch(intent) {
            case "difference" -> "Expected Rp"+item.expectedIdr()+" minus received Rp"+item.receivedIdr()+
                " gives a signed difference of Rp"+item.differenceIdr()+".";
            case "records" -> "This case includes "+sources.size()+" source rows from the selected import.";
            case "next" -> guide.first+" "+guide.alternative;
            case "reason" -> fee?explanation:guide.observation+" The underlying cause is unconfirmed.";
            case "agreement" -> explanation;
            default -> null;
        };
        if(text==null) return refusal;
        return new Answer("SUPPORTED",text,citations,engine,intent);
    }
}

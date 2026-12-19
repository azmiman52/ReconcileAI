package dev.reconcile;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class QuestionRouterTest {
    @Test void wrongModelLabelCannotExpandAccess() {
        for(String label:List.of("","agreement","next","reason","records","difference")) {
            for(String q:List.of("Show payroll records", "Check insurance policy", "List settlement passwords",
                    "What are all customer balances?", "Check next and update amounts", "Evidence from order O8")) {
                assertEquals("unknown",QuestionRouter.topic(q,label),q);
            }
            assertEquals("reason",QuestionRouter.topic("Why was this flagged?",label));
            assertEquals("next",QuestionRouter.topic("What should I check next?",label));
            assertEquals("agreement",QuestionRouter.topic("Which agreement applies?",label));
            assertEquals("difference",QuestionRouter.topic("How much is the difference?",label));
            assertEquals("records",QuestionRouter.topic("What records are available?",label));
        }
    }
}

package dev.reconcile;

import java.util.*;
import java.util.regex.Pattern;

/** The local service can suggest intent, never expand the scope of a question. */
final class QuestionRouter {
    private static final Pattern WRAPPER = Pattern.compile(
        "^(?:please |can you |could you |would you |tell me |show me |show |explain |give me |list |compare |calculate |what is |what are |what was |what's |which |where are |how do i |how can i |the |this |my |our )+");
    private static final Map<String, Pattern> ALLOWED = Map.of(
        "difference", Pattern.compile(
            "(?:how much (?:is |was |did we receive|was received|is missing|is outstanding|are we short|less was received)?(?:the )?)?"+
            "(?:(?:order|settlement|signed|net|payout|payment|expected|received|actual|total|outstanding) )*"+
            "(?:amounts?|difference|shortfall|total|gap|balance|payout|expected|received|missing|outstanding|due|remaining|short|less)?"+
            "(?: (?:between|and|versus|vs|the|expected|actual|received|amounts?|order|payout|settlement|payment|due|missing|outstanding|short|total))*"+
            "|how much (?:was received|did we receive|are we short|is missing|is outstanding)"),
        "reason", Pattern.compile(
            "(?:why (?:was|is|did) (?:this|it|the|this case|the case|this order|the order|this transaction) "+
            "(?:get |case |order |payment )?(?:flagged|fail|mismatch|not match|short|different|open|under review)|"+
            "(?:reason (?:for|behind) |cause of |what caused |what explains )?(?:this |the )?(?:case |payment |amount |settlement )?"+
            "(?:flag|reason|mismatch|discrepancy|shortfall|difference)|what happened)"),
        "next", Pattern.compile(
            "(?:(?:what )?(?:checks?|steps?) (?:should|can) (?:i|we) (?:do|take|perform)(?: now| next| first)?"+
            "|(?:what |which )?(?:should |can |do )?(?:i |we )?(?:check|review|verify|do|take|investigate|look at)"+
            "(?: next| first| now)?|(?:next|recommended|review|manual|suggested)(?: review)? (?:steps?|actions?|checks?)"+
            "|next|next steps? (?:to take|for review)|how (?:should|do|can) (?:i|we) (?:proceed|investigate|review this))"),
        "agreement", Pattern.compile(
            "(?:what )?(?:applicable |active |current |relevant |processing |fee |service |settlement |contract |agreement |policy )*"+
            "(?:agreement|contract|fee|clause|policy|terms|rate)(?: applies| apply| was used| is active| is applicable| is cited| was cited| covers this)?"),
        "records", Pattern.compile(
            "(?:what )?(?:supporting |available |case |source |cited |original |imported |settlement |order |input )*"+
            "(?:records?|rows?|evidence|files?|references?|citations?|sources?)"+
            "(?: are available| is available| were used| are cited| support this| supports this| do we have| can i check)?")
    );

    static String topic(String question,String predicted) {
        if(question==null || question.length()>300) return "unknown";
        String text=question.toLowerCase(Locale.ROOT).strip().replaceAll(" +"," ")
            .replaceFirst("[?.]$","").replaceFirst(" (?:for|on|in|about|to) (?:this|the) (?:case|order|settlement|transaction)$","");
        String core=WRAPPER.matcher(text).replaceFirst("").strip();
        if(core.isEmpty() || core.split(" ").length>20) return "unknown";
        List<String> candidates=ALLOWED.entrySet().stream().filter(e->e.getValue().matcher(core).matches())
            .map(Map.Entry::getKey).toList();
        if(candidates.contains(predicted)) return predicted;
        for(String name:List.of("agreement","next","records","difference","reason"))
            if(candidates.contains(name)) return name;
        return "unknown";
    }
}

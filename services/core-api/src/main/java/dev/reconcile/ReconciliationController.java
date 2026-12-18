package dev.reconcile;

import com.fasterxml.jackson.databind.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.function.Supplier;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/organizations/{org}")
@Transactional
public class ReconciliationController {
    private final JdbcClient db;
    private final JdbcTemplate batch;
    private final ObjectMapper json;
    private final LedgerEvents events;
    private final Evidence evidence;

    ReconciliationController(JdbcClient db, JdbcTemplate batch, ObjectMapper json, LedgerEvents events, Evidence evidence) {
        this.db=db; this.batch=batch; this.json=json; this.events=events; this.evidence=evidence;
    }

    private static ResponseStatusException error(int code) {
        return new ResponseStatusException(HttpStatus.valueOf(code));
    }

    private String authorize(UUID org, Jwt jwt, String role) {
        String actor=WorkspaceController.actor(jwt);
        // Mutations share the membership writer's organization lock. Check permission after acquiring it.
        if (role!=null) db.sql("SELECT id FROM organization WHERE id=? FOR UPDATE")
            .param(org).query(UUID.class).optional().orElseThrow(()->error(404));
        var current=db.sql("SELECT member_role FROM membership WHERE org_id=? AND subject=?")
            .params(org,actor).query(String.class).optional().orElseThrow(()->error(404));
        if (role!=null && !role.equals(current)) throw error(403);
        return actor;
    }

    private String encode(Object value) {
        try { return json.writeValueAsString(value); }
        catch (IOException e) { throw new IllegalStateException(e); }
    }
    private <T> T decode(String value,Class<T> type) {
        try { return json.readValue(value,type); }
        catch (IOException e) { throw new IllegalStateException(e); }
    }
    static String hash(byte[] input) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input)); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }

    record Receipt(String digest,String response) {}
    private JsonNode once(UUID org,String actor,String operation,UUID key,Object input,Supplier<Object> work) {
        String digest=hash(encode(input).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var prior=db.sql("SELECT digest,response FROM replay WHERE org=? AND actor=? AND operation=? AND request_key=?")
            .params(org,actor,operation,key).query(Receipt.class).optional();
        if (prior.isPresent()) {
            if (!prior.get().digest.equals(digest)) throw error(409);
            return decode(prior.get().response,JsonNode.class);
        }
        var result=work.get();
        db.sql("INSERT INTO replay VALUES(?,?,?,?,?,?)").params(org,actor,operation,key,digest,encode(result)).update();
        return json.valueToTree(result);
    }

    @ExceptionHandler(Matching.Invalid.class)
    @ResponseStatus(HttpStatus.UNPROCESSABLE_ENTITY)
    Map<String,Object> invalid(Matching.Invalid e) {
        return Map.of("file",e.file,"record",e.record,"field",e.field,"reason",e.getMessage());
    }

    @PostMapping("/imports")
    public JsonNode upload(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Idempotency-Key") UUID key,
            @RequestParam(required=false) MultipartFile orders,
            @RequestParam(required=false) MultipartFile settlements) throws IOException {
        var actor=authorize(org,jwt,"ANALYST");
        byte[] left=orders==null?new byte[0]:orders.getBytes();
        byte[] right=settlements==null?new byte[0]:settlements.getBytes();
        String digest=hash(left)+":"+hash(right);
        return once(org,actor,"IMPORT",key,digest,()->{
            var existing=db.sql("SELECT id AS import_id,order_count,settlement_count FROM file_pair WHERE org=? AND digest=?")
                .params(org,digest).query(Pair.class).optional();
            if (existing.isPresent()) return existing.get();
            var a=Matching.parse("orders",left);
            var b=Matching.parse("settlements",right);
            UUID id=UUID.randomUUID();
            db.sql("INSERT INTO file_pair VALUES(?,?,?,?,?)").params(org,id,digest,a.size(),b.size()).update();
            var values=new ArrayList<Object[]>();
            for (var side:List.of(a,b)) for (var r:side)
                values.add(new Object[]{org,id,values.size(),r.orderId(),encode(r)});
            batch.batchUpdate("INSERT INTO source_record VALUES(?,?,?,?,?)",values);
            var pair=new Pair(id,a.size(),b.size());
            events.append(org,actor,"IMPORT",id.toString(),encode(pair));
            return pair;
        });
    }
    record Pair(UUID importId,int orderCount,int settlementCount) {}
    record Start(UUID importId) {}
    record Run(UUID runId,UUID importId,String status,String ruleVersion) {}
    static final String RUNS="SELECT id AS run_id,pair AS import_id,'COMPLETED' AS status,'v1' AS rule_version FROM reconciliation WHERE org=?";

    @GetMapping("/runs")
    public List<Run> runs(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt) {
        authorize(org,jwt,null);
        return db.sql(RUNS+" ORDER BY seq DESC").param(org).query(Run.class).list();
    }

    private List<Matching.Row> rows(UUID org,UUID pair,String orderId) {
        var sql=db.sql("SELECT facts FROM source_record WHERE org=? AND pair=?"+
            (orderId==null?"":" AND order_id=?")+" ORDER BY seq").params(org,pair);
        if (orderId!=null) sql=sql.param(orderId);
        return sql.query((rs,i)->decode(rs.getString(1),Matching.Row.class)).list();
    }

    @PostMapping("/runs")
    public JsonNode start(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Idempotency-Key") UUID key,@RequestBody Start input) {
        String actor=authorize(org,jwt,"ANALYST");
        UUID pair=input.importId;
        if (pair==null) throw error(400);
        return once(org,actor,"RUN",key,input,()->{
            var prior=db.sql(RUNS+" AND pair=?").params(org,pair).query(Run.class).optional();
            if (prior.isPresent()) return prior.get();
            var source=rows(org,pair,null);
            if (source.isEmpty()) throw error(404);
            var groups=Matching.group(source);
            UUID id=UUID.randomUUID();
            long expected=0,received=0;
            int matched=0;
            var values=new ArrayList<Object[]>();
            for (var g:groups) {
                boolean exact="MATCHED".equals(g.classification());
                long a=Long.parseLong(g.expectedIdr()), b=Long.parseLong(g.receivedIdr());
                expected+=a; received+=b;
                if (exact) matched++;
                values.add(new Object[]{org,id,values.size(),g.orderId(),a,b,g.classification(),
                    exact?null:UUID.randomUUID(),exact?"NO_CASE":"OPEN",exact?0:1});
            }
            db.sql("INSERT INTO reconciliation(org,id,pair,expected,received,total,matched) VALUES(?,?,?,?,?,?,?)")
                .params(org,id,pair,expected,received,groups.size(),matched).update();
            batch.batchUpdate("INSERT INTO result_group VALUES(?,?,?,?,?,?,?,?,?,?)",values);
            UUID event=UUID.randomUUID();
            var envelope=new Reporting.Event(event,org,id,Reporting.TYPE,Instant.now(),groups.size(),matched);
            db.sql("INSERT INTO delivery(id,org,run_id,envelope) VALUES(?,?,?,?)").params(event,org,id,encode(envelope)).update();
            var run=new Run(id,pair,"COMPLETED","v1");
            events.append(org,actor,"RUN",id.toString(),encode(run));
            return run;
        });
    }

    record Summary(UUID pair,long expected,long received,int total,int matched,int remaining) {}
    private Summary summary(UUID org,UUID run) {
        return db.sql("""
            SELECT pair,expected,received,total,matched,
            (SELECT count(*) FROM result_group WHERE org=? AND run_id=? AND state='OPEN') AS remaining
            FROM reconciliation WHERE org=? AND id=?
            """).params(org,run,org,run).query(Summary.class).optional().orElseThrow(()->error(404));
    }
    record Item(String orderId,UUID caseId,String expectedIdr,String receivedIdr,String differenceIdr,
                String classification,String state,int version) {}
    static final String ITEMS="""
        SELECT order_id,case_id,expected AS expected_idr,received AS received_idr,
        expected-received AS difference_idr,classification,state,version FROM result_group WHERE org=?
        """;
    private static void bounds(int cursor,int limit) {
        if (cursor<0 || limit<1 || limit>100) throw error(400);
    }
    @GetMapping("/runs/{run}/groups")
    @Transactional(isolation=Isolation.REPEATABLE_READ,readOnly=true)
    public Object groups(@PathVariable UUID org,@PathVariable UUID run,@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue="0") int cursor,@RequestParam(defaultValue="50") int limit) {
        authorize(org,jwt,null);
        bounds(cursor,limit);
        var s=summary(org,run);
        var items=db.sql(ITEMS+" AND run_id=? AND position_no>=? ORDER BY position_no LIMIT ?")
            .params(org,run,cursor,limit).query(Item.class).list();
        var page=json.createObjectNode();
        page.set("items",json.valueToTree(items));
        if (cursor<s.total-items.size()) page.put("nextCursor",String.valueOf(cursor+items.size()));
        else page.putNull("nextCursor");
        return page.put("expectedIdr",""+s.expected).put("receivedIdr",""+s.received)
            .put("differenceIdr",""+(s.expected-s.received)).put("matched",s.matched).put("total",s.total).put("open",s.remaining);
    }

    private Item item(UUID org,UUID id) {
        return db.sql(ITEMS+" AND case_id=?").params(org,id).query(Item.class).optional().orElseThrow(()->error(404));
    }
    private List<Matching.Row> sources(UUID org,Item i) {
        UUID pair=db.sql("""
            SELECT r.pair FROM reconciliation r JOIN result_group g ON r.id=g.run_id AND r.org=g.org
            WHERE g.org=? AND g.case_id=?
            """).params(org,i.caseId).query(UUID.class).single();
        return rows(org,pair,i.orderId);
    }
    private List<JsonNode> history(UUID org,UUID id,boolean investigations) {
        return db.sql("SELECT detail FROM ledger_event WHERE org=? AND target=? AND "+
            (investigations?"action='INVESTIGATE'":"action IN ('APPROVE','REJECT')")+" ORDER BY seq")
            .params(org,id.toString()).query((rs,n)->decode(rs.getString(1),JsonNode.class)).list();
    }
    @GetMapping("/cases/{id}")
    @Transactional(isolation=Isolation.REPEATABLE_READ,readOnly=true)
    public JsonNode detail(@PathVariable UUID org,@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt) {
        authorize(org,jwt,null);
        var i=item(org,id);
        com.fasterxml.jackson.databind.node.ObjectNode result=json.valueToTree(i);
        result.set("sources",json.valueToTree(sources(org,i)));
        result.set("decisions",json.valueToTree(history(org,id,false)));
        result.set("investigations",json.valueToTree(history(org,id,true)));
        return result;
    }
    private Item active(UUID org,UUID id,int version) {
        var i=item(org,id);
        if (i.version!=version || !"OPEN".equals(i.state)) throw error(409);
        return i;
    }
    record Investigate(int version) {}
    @PostMapping("/cases/{id}/investigations")
    public JsonNode investigate(@PathVariable UUID org,@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Idempotency-Key") UUID key,@RequestBody Investigate request) {
        var actor=authorize(org,jwt,"ANALYST");
        return once(org,actor,"INVESTIGATE/"+id,key,request,()->{
            var i=active(org,id,request.version);
            long start=System.nanoTime();
            var finding="AMOUNT_MISMATCH".equals(i.classification)?evidence.investigate(org,sources(org,i)):
                new Evidence.Finding("INSUFFICIENT_EVIDENCE","Resolve missing or ambiguous records first.",List.of());
            var response=Map.of("investigationId",UUID.randomUUID(),"version",request.version,
                "status",finding.status(),"summary",finding.summary(),"evidenceRefs",finding.evidenceRefs(),
                "engine",finding.engine(),"confidence",finding.confidence(),"elapsedMicros",(System.nanoTime()-start)/1000);
            events.append(org,actor,"INVESTIGATE",id.toString(),encode(response));
            return response;
        });
    }

    record Decision(int version,String action,String reason,List<String> evidenceRefs) {}
    @PostMapping("/cases/{id}/decisions")
    public JsonNode decide(@PathVariable UUID org,@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt,
            @RequestHeader("Idempotency-Key") UUID key,@RequestBody Decision input) {
        var actor=authorize(org,jwt,"REVIEWER");
        return once(org,actor,"DECIDE/"+id,key,input,()->{
            var i=active(org,id,input.version);
            boolean approve="APPROVE".equals(input.action);
            if ((!approve && !"REJECT".equals(input.action)) || input.reason==null ||
                input.reason.isBlank() || input.reason.length()>1000) throw error(400);
            var refs=sources(org,i).stream().map(Matching.Row::ref).collect(Collectors.toSet());
            for (var past:history(org,id,true)) past.path("evidenceRefs").forEach(ref->refs.add(ref.asText()));
            if (input.evidenceRefs!=null && !refs.containsAll(input.evidenceRefs)) throw error(400);
            String state=approve?"RESOLVED":"OPEN";
            int changed=db.sql("UPDATE result_group SET state=?,version=version+1 WHERE org=? AND case_id=? AND version=? AND state='OPEN'")
                .params(state,org,id,i.version).update();
            if (changed!=1) throw error(409);
            var result=Map.of("decisionId",UUID.randomUUID(),"action",input.action,"reason",input.reason.strip(),
                "version",i.version+1,"priorVersion",i.version,"priorState",i.state,"state",state,
                "evidenceRefs",input.evidenceRefs==null || input.evidenceRefs.isEmpty()?refs.stream().sorted().toList():input.evidenceRefs);
            events.append(org,actor,input.action,id.toString(),encode(result));
            return result;
        });
    }

    @GetMapping("/runs/{run}/export")
    public ResponseEntity<String> export(@PathVariable UUID org,@PathVariable UUID run,@AuthenticationPrincipal Jwt jwt) {
        String actor=authorize(org,jwt,null);
        var s=summary(org,run);
        var grouped=rows(org,s.pair,null).stream().collect(Collectors.groupingBy(Matching.Row::orderId));
        var csv=new StringBuilder("order_id,settlement_ids,source_refs,expected_idr,received_idr,difference_idr,classification,case_id,state,version\r\n");
        for (var i:db.sql(ITEMS+" AND run_id=? ORDER BY position_no").params(org,run).query(Item.class).list()) {
            var records=grouped.get(i.orderId);
            var ids=records.stream().map(Matching.Row::settlementId).filter(Objects::nonNull).collect(Collectors.joining("|"));
            var refs=records.stream().map(Matching.Row::ref).collect(Collectors.joining("|"));
            // Only allowlisted identifiers, generated references and typed values. No free text.
            csv.append(String.join(",",i.orderId,ids,refs,i.expectedIdr,i.receivedIdr,i.differenceIdr,
                i.classification,Objects.toString(i.caseId,""),i.state,""+i.version)).append("\r\n");
        }
        events.append(org,actor,"EXPORT",run.toString(),"groups="+s.total);
        return ResponseEntity.ok().header("Content-Disposition","attachment; filename=run-"+run+".csv")
            .contentType(MediaType.parseMediaType("text/csv;charset=UTF-8")).body(csv.toString());
    }

    record Entry(UUID id,UUID org,String actor,String action,String target,OffsetDateTime at,String detail) {}
    @GetMapping("/audit")
    public Object audit(@PathVariable UUID org,@AuthenticationPrincipal Jwt jwt,
            @RequestParam(required=false) UUID cursor,@RequestParam(defaultValue="50") int limit) {
        authorize(org,jwt,null);
        bounds(0,limit);
        String sql="""
            WITH timeline AS (
              SELECT id,org,actor,action,target,occurred_at,detail FROM ledger_event WHERE org=?
              UNION ALL
              SELECT id,org_id,actor,'MEMBERSHIP',target,occurred_at,
                COALESCE(previous_role,'NONE') || ' -> ' || COALESCE(new_role,'NONE')
                FROM membership_audit WHERE org_id=?
            )
            SELECT * FROM timeline
            """;
        if (cursor!=null) sql+=" WHERE EXISTS (SELECT 1 FROM timeline anchor WHERE anchor.id=? AND (timeline.occurred_at<anchor.occurred_at OR (timeline.occurred_at=anchor.occurred_at AND timeline.id<anchor.id)))";
        var q=db.sql(sql+" ORDER BY occurred_at DESC,id DESC LIMIT ?").params(org,org);
        if (cursor!=null) q=q.param(cursor);
        var items=q.param(limit+1).query((r,n)->new Entry(r.getObject(1,UUID.class),org,r.getString(3),
            r.getString(4),r.getString(5),r.getObject(6,OffsetDateTime.class),r.getString(7))).list();
        var page=json.createObjectNode();
        page.set("items",json.valueToTree(items.stream().limit(limit).toList()));
        if (items.size()>limit) page.put("nextCursor",items.get(limit-1).id.toString());
        else page.putNull("nextCursor");
        return page;
    }
}

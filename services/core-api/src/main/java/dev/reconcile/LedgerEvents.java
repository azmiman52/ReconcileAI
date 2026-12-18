package dev.reconcile;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import java.util.UUID;

@Component
public class LedgerEvents {
    private final JdbcClient db;
    LedgerEvents(JdbcClient db) { this.db = db; }

    public void append(UUID org, String actor, String action, String target, String detail) {
        db.sql("INSERT INTO ledger_event(id,org,actor,action,target,detail) VALUES (?,?,?,?,?,?)")
            .params(UUID.randomUUID(),org,actor,action,target,detail).update();
        if(java.util.Set.of("RUN","APPROVE","REJECT","AGREEMENT").contains(action))
            db.sql("INSERT INTO notification(id,org,action,target) VALUES(?,?,?,?)")
                .params(UUID.randomUUID(),org,action,target).update();
    }
}

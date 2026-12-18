import java.sql.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

/** Read-only, local PostgreSQL only. Outputs aggregate counts and a digest, never finance data. */
class CheckSnapshot {
    public static void main(String[] args) throws Exception {
        String url=System.getenv("RECONCILE_DB_URL");
        if (!url.startsWith("jdbc:postgresql://127.0.0.1:18763/")) throw new IllegalArgumentException();
        try (Connection db=DriverManager.getConnection(url,"reconcile",System.getenv("RECONCILE_DB_PASSWORD"))) {
            db.setReadOnly(true);
            db.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
            db.setAutoCommit(false);
            var digest=MessageDigest.getInstance("SHA-256");
            try(var q=db.createStatement()){
                try(var result=q.executeQuery("""
                    SELECT seq,org,actor,action,target,detail FROM ledger_event
                    WHERE seq <= """+" "+Long.parseLong(args.length==0?"9223372036854775807":args[0])+" ORDER BY seq")){
                    long last=0, count=0;
                    while(result.next()){
                        last=result.getLong(1);
                        count++;
                        for(int field=1;field<=6;field++){
                            digest.update(result.getString(field).getBytes(StandardCharsets.UTF_8));
                            digest.update((byte)0);
                        }
                    }
                    System.out.println("events="+count+" through="+last+" digest="+HexFormat.of().formatHex(digest.digest()));
                }
                try(var result=q.executeQuery("""
                    SELECT (SELECT count(*) FROM reconciliation),
                    (SELECT count(*) FROM report_snapshot),
                    (SELECT count(*) FROM delivery WHERE state='PENDING'),
                    (SELECT count(*) FROM delivery WHERE state='QUARANTINED'),
                    (SELECT count(*) FROM result_group WHERE state='RESOLVED'),
                    (SELECT count(*) FROM ledger_event WHERE action='APPROVE')
                    """)){
                    result.next();
                    System.out.printf("runs=%d snapshots=%d pending=%d quarantined=%d resolved=%d approvals=%d%n",
                        result.getLong(1),result.getLong(2),result.getLong(3),result.getLong(4),result.getLong(5),result.getLong(6));
                    if(result.getLong(5)!=result.getLong(6)) throw new AssertionError("Decision count drift");
                }
            }
            db.rollback();
        }
    }
}

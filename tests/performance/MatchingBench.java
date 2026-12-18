package dev.reconcile;

import java.util.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.nio.file.*;

/** Run from the project root. No network, database or framework. */
public class MatchingBench {
    static byte[][] inputs(int batch) {
        var a=new StringBuilder("order_id,amount_idr,date\n");
        var b=new StringBuilder("settlement_id,order_id,amount_idr,date\n");
        for(int n=0;n<10000;n++) {
            String id="B"+batch+"_"+n;
            a.append(id).append(",100000,2026-12-01\n");
            // Each block of ten has seven matches, one shortfall and two colliding settlements.
            b.append("S").append(n%10==9?n-1:n).append(',').append(id)
                .append(n%10==7?",98500":",100000").append(",2026-12-02\n");
        }
        return new byte[][]{a.toString().getBytes(StandardCharsets.UTF_8),b.toString().getBytes(StandardCharsets.UTF_8)};
    }
    public static void main(String[] args) throws Exception {
        long[] times=new long[50];
        int tp=0,fp=0,fn=0,errors=0;
        for(int i=-5;i<times.length;i++) {
            var files=inputs(i+5);
            long start=System.nanoTime();
            var rows=new ArrayList<>(Matching.parse("orders",files[0]));
            rows.addAll(Matching.parse("settlements",files[1]));
            var groups=Matching.group(rows);
            long elapsed=System.nanoTime()-start;
            if(i<0) continue;
            times[i]=elapsed;
            if(groups.size()!=10000) throw new AssertionError("missing group");
            for(var g:groups) {
                int digit=g.orderId().charAt(g.orderId().length()-1)-'0';
                String label=digit<7?"MATCHED":digit==7?"AMOUNT_MISMATCH":"AMBIGUOUS";
                if(!label.equals(g.classification())) errors++;
                if("MATCHED".equals(g.classification())) { if(digit<7) tp++; else fp++; }
                else if(digit<7) fn++;
            }
        }
        long total=Arrays.stream(times).sum();
        Arrays.sort(times);
        var source=Path.of("services/core-api/src/main/java/dev/reconcile/Matching.java");
        System.out.println("Matching.java SHA256 "+HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(source))));
        System.out.printf(Locale.ROOT,"JDK %s, %s %s, %d logical CPUs%n",System.getProperty("java.version"),
            System.getProperty("os.name"),System.getProperty("os.arch"),Runtime.getRuntime().availableProcessors());
        System.out.printf(Locale.ROOT,"rows=1000000 total_ms=%.2f rows_per_second=%.0f p50_ms=%.2f p95_ms=%.2f TP=%d FP=%d FN=%d errors=%d%n",
            total/1e6,1e15/total,times[24]/1e6,times[47]/1e6,tp,fp,fn,errors);
        if(errors!=0) throw new AssertionError("classification error");
    }
}

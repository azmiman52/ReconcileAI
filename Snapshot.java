package dev.reconcile;

import java.nio.file.*;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;

public class Snapshot {
    public static void main(String[] args) throws Exception {
        List<Object> runs=new ArrayList<>();
        for(String dir:List.of("packages/test-data","packages/test-data/v2")){
            var rows=new ArrayList<Matching.Row>();
            for(String file:List.of("orders","settlements")) {
                var csv=Files.readString(Path.of(dir,file+".csv")).stripTrailing()+"\n";
                if(dir.endsWith("/v2")) csv += file.equals("orders")
                    ? "CB1,100000,IDR,1,2026-12-01\n"
                    : "S10,CB1,100000,IDR,1,SALE,2026-12-01\nS11,CB1,20000,IDR,1,CHARGEBACK,2026-12-02\n";
                rows.addAll(Matching.parse(file,csv.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            }
            runs.add(Matching.group(rows));
        }
        new ObjectMapper().writeValue(Path.of(args[0]).toFile(),runs);
    }
}

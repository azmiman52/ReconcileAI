package dev.reconcile;

import java.nio.file.*;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;

public class Snapshot {
    public static void main(String[] args) throws Exception {
        List<Object> runs=new ArrayList<>();
        for(String dir:List.of("packages/test-data","packages/test-data/v2")){
            var rows=new ArrayList<Matching.Row>();
            for(String file:List.of("orders","settlements"))
                rows.addAll(Matching.parse(file,Files.readAllBytes(Path.of(dir,file+".csv"))));
            runs.add(Matching.group(rows));
        }
        new ObjectMapper().writeValue(Path.of(args[0]).toFile(),runs);
    }
}

package dev.reconcile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static dev.reconcile.Matching.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;

class MatchingTest {
    private static final String ORDERS = "order_id,amount_idr,date\n";
    private static final String SETTLEMENTS = "settlement_id,order_id,amount_idr,date\n";
    private static final String FIRST = "O1,100000,2026-12-01\n";

    private static List<Row> pair(String orders, String settlements) {
        return Stream.concat(parse("orders", (ORDERS + orders).getBytes(UTF_8)).stream(),
                parse("settlements", (SETTLEMENTS + settlements).getBytes(UTF_8)).stream()).toList();
    }

    private static void invalid(String file, byte[] data, int record, String field) {
        Invalid error = assertThrows(Invalid.class, () -> parse(file, data));
        assertEquals(file, error.file);
        assertEquals(record, error.record);
        assertEquals(field, error.field);
        assertFalse(error.getMessage().isBlank());
    }

    @Test
    void referencePairMatchesTheProductFixtureRegardlessOfInputOrder() throws IOException {
        Path fixtures = Path.of("../../packages/test-data");
        var rows = new ArrayList<>(parse("orders", Files.readAllBytes(fixtures.resolve("orders.csv"))));
        rows.addAll(parse("settlements", Files.readAllBytes(fixtures.resolve("settlements.csv"))));
        var result = group(rows);
        Collections.reverse(rows);
        assertEquals(result, group(rows));
        assertEquals(List.of("O1", "O2", "O3", "O4", "O5"), result.stream().map(Group::orderId).toList());
        assertEquals(List.of("MATCHED", "AMOUNT_MISMATCH", "MISSING_SETTLEMENT", "AMBIGUOUS", "MISSING_ORDER"),
                result.stream().map(Group::classification).toList());
        assertEquals(List.of("0", "30000", "75000", "-30000", "-90000"),
                result.stream().map(Group::differenceIdr).toList());
        assertEquals(2_205_000, result.stream().mapToLong(g -> Long.parseLong(g.expectedIdr())).sum());
        assertEquals(2_220_000, result.stream().mapToLong(g -> Long.parseLong(g.receivedIdr())).sum());
        assertEquals(9, rows.size());
        assertEquals(rows.stream().map(Row::ref).sorted().toList(),
                result.stream().flatMap(g -> g.sources().stream()).map(Row::ref).sorted().toList());
        assertEquals(List.of("orders:3", "settlements:3"), result.get(1).sources().stream().map(Row::ref).toList());
    }

    @Test
    void collisionsAffectEveryLinkedGroupAndPrecedeMissingSideAndEqualTotals() {
        var rows = pair(FIRST + "O2,2000000,2026-12-01\nO3,5,2026-12-01\nO3,5,2026-12-01\nO4,9,2026-12-01",
                "S1,O1,100000,2026-12-01\nS1,O2,1970000,2026-12-01\nS3,O4,3,2026-12-01\nS4,O4,6,2026-12-01");
        var result = group(rows);
        assertEquals(4, result.size());
        assertTrue(result.stream().allMatch(g -> "AMBIGUOUS".equals(g.classification())));
        assertEquals("10", result.get(2).expectedIdr());
        assertEquals("0", result.get(3).differenceIdr());
    }

    @Test
    void idsAreCaseSensitiveAndDatesDoNotDetermineMatching() {
        var rows = pair("01,1,2026-01-01\n1,1,2026-01-01\n" + FIRST,
                "S1,01,1,2026-01-03\ns1,o1,100000,2026-12-01");
        assertEquals(List.of("01", "1", "O1", "o1"), group(rows).stream().map(Group::orderId).toList());
        assertEquals(List.of("MATCHED", "MISSING_SETTLEMENT", "MISSING_SETTLEMENT", "MISSING_ORDER"),
                group(rows).stream().map(Group::classification).toList());
    }

    @Test
    void quotedFieldsCrLfAndLeapDayAreAccepted() {
        String id = "A_" + "7".repeat(62);
        var row = parse("orders", ("\"order_id\",amount_idr,date\r\n\"" + id +
                "\",\"0005\",\"2024-02-29\"\r\n").getBytes(UTF_8)).getFirst();
        assertEquals(new Row("orders", 2, id, null, "5", "2024-02-29", "orders:2"), row);
    }

    @ParameterizedTest
    @ValueSource(strings = {"-1", "0", "+5", "", "1.50", "1000000000000", "99999999999999999999999",
            "12 ", " 1", "Rp1000", "\"1,000\"", "１２３", "1e3"})
    void rejectsInvalidAmountsWithoutLeakingSourceData(String value) {
        invalid("orders", (ORDERS + FIRST + "O2," + value + ",2026-12-01").getBytes(UTF_8), 3, "amount_idr");
    }

    @ParameterizedTest
    @ValueSource(strings = {"2026-02-29", "2026-04-31", "2026-1-01", "2026-13-01", "2026-01-01 ", ""})
    void rejectsInvalidDates(String value) {
        invalid("orders", (ORDERS + FIRST + "O2,1," + value).getBytes(UTF_8), 3, "date");
    }

    @Test
    void rejectsInvalidIdentifiersAndMalformedRecords() {
        for (String id : List.of("", "_abc", " O1", "O1 ", "A".repeat(65), "=SUM()", "a\"b", "\"bad\"junk")) {
            invalid("orders", (ORDERS + id + ",1,2026-01-01").getBytes(UTF_8), 2, "order_id");
            invalid("settlements", (SETTLEMENTS + id + "," + FIRST).getBytes(UTF_8), 2, "settlement_id");
        }
        invalid("settlements", (SETTLEMENTS + "S1,-1,5,2026-01-01").getBytes(UTF_8), 2, "order_id");
        invalid("orders", (ORDERS + "\"unfinished").getBytes(UTF_8), 2, "order_id");
        invalid("orders", (ORDERS + "O1,5").getBytes(UTF_8), 2, "date");
        invalid("orders", (ORDERS + "O1,5,2026-01-01,").getBytes(UTF_8), 2, "record");
        invalid("orders", (ORDERS + FIRST + "\n").getBytes(UTF_8), 3, "amount_idr");
    }

    @Test
    void rejectsMissingEmptyMalformedAndWrongHeaderFiles() {
        invalid("orders", null, 1, "file");
        invalid("settlements", new byte[0], 1, "file");
        invalid("orders", ORDERS.getBytes(UTF_8), 2, "record");
        invalid("orders", ("date,amount_idr,order_id\n" + FIRST).getBytes(UTF_8), 1, "header");
        byte[] malformed = (ORDERS + FIRST + FIRST).getBytes(UTF_8);
        malformed[malformed.length - 2] = (byte) 0xff;
        invalid("orders", malformed, 3, "record");
    }

    @Test
    void enforcesByteLimitIncludingHeader() {
        int limit = 5 * 1024 * 1024;
        String value = ORDERS + "A," + "0".repeat(limit - ORDERS.length() - "A,1,2026-01-01".length()) + "1,2026-01-01";
        assertEquals("1", parse("orders", value.getBytes(UTF_8)).getFirst().amountIdr());
        invalid("orders", (value + "\n").getBytes(UTF_8), 1, "file");
    }

    @Test
    void preservesExactTotalsBeyondJavaScriptIntegerPrecisionAndChecksRowLimit() {
        var csv = new StringBuilder(ORDERS);
        for (int i = 0; i < 10_000; i++) csv.append(i).append(",999999999999,2026-12-01\n");
        var rows = parse("orders", csv.toString().getBytes(UTF_8));
        assertEquals(10_000, rows.size());
        assertEquals(9_999_999_999_990_000L, group(rows).stream().mapToLong(g -> Long.parseLong(g.expectedIdr())).sum());
        invalid("orders", csv.append(FIRST).toString().getBytes(UTF_8), 10_002, "record");
        var many = group(pair("A,999999999999,2026-12-01\n".repeat(10_000), "S,A,1,2026-12-01")).getFirst();
        assertEquals("9999999999990000", many.expectedIdr());
        assertEquals("9999999999989999", many.differenceIdr());
    }
}

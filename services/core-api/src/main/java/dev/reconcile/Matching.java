package dev.reconcile;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Pure v1 reconciliation. All input rows must belong to the same validated pair. */
final class Matching {
    private Matching() {}

    private static final List<String> ORDERS = List.of("order_id", "amount_idr", "date");
    private static final List<String> SETTLEMENTS = List.of("settlement_id", "order_id", "amount_idr", "date");
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_-]{0,63}");
    private static final Pattern AMOUNT = Pattern.compile("[0-9]+");
    private static final Pattern DATE = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}");

    record Row(String file, int record, String orderId, String settlementId,
               String amountIdr, String date, String ref) {}
    record Group(String orderId, String expectedIdr, String receivedIdr,
                 String differenceIdr, String classification, List<Row> sources) {}

    static class Invalid extends RuntimeException {
        final String file;
        final String field;
        final int record;

        Invalid(String file, int record, String field, String reason) {
            super(reason);
            this.file = file;
            this.record = record;
            this.field = field;
        }
    }

    static List<Row> parse(String file, byte[] data) {
        List<String> columns = switch (file) {
            case "orders" -> ORDERS;
            case "settlements" -> SETTLEMENTS;
            default -> throw new Invalid(file, 1, "file", "Expected orders or settlements");
        };
        if (data == null || data.length == 0) throw new Invalid(file, 1, "file", "File required");
        if (data.length > 5 * 1024 * 1024) throw new Invalid(file, 1, "file", "File exceeds 5 MiB");

        // No field in either schema can contain a newline. Decode each record strictly
        // so a broken UTF-8 sequence reports its location without echoing source data.
        var decoder = StandardCharsets.UTF_8.newDecoder();
        var rows = new ArrayList<Row>();
        int start = 0;
        for (int record = 1; start < data.length; record++) {
            if (record > 10_001) throw new Invalid(file, record, "record", "Maximum 10000 data rows");
            int end = start;
            while (end < data.length && data[end] != '\n') end++;
            int stop = end;
            if (end < data.length && end > start && data[end - 1] == '\r') stop--;
            String line;
            try {
                line = decoder.decode(ByteBuffer.wrap(data, start, stop - start)).toString();
            } catch (CharacterCodingException e) {
                throw new Invalid(file, record, "record", "Invalid UTF-8");
            }
            start = end + 1;
            List<String> fields = decodeFields(file, record, line, columns);
            if (record == 1) {
                if (!fields.equals(columns)) throw new Invalid(file, 1, "header", "Expected " + String.join(",", columns));
                continue;
            }
            int offset = columns.size() - ORDERS.size();
            String settlement = offset == 1 ? fields.getFirst() : null;
            String order = fields.get(offset);
            if (settlement != null && !ID.matcher(settlement).matches())
                throw new Invalid(file, record, "settlement_id", "Invalid settlement ID");
            if (!ID.matcher(order).matches()) throw new Invalid(file, record, "order_id", "Invalid order ID");
            String amount = amount(file, record, fields.get(offset + 1));
            String date = fields.getLast();
            if (!validDate(date)) throw new Invalid(file, record, "date", "Expected a valid YYYY-MM-DD date");
            rows.add(new Row(file, record, order, settlement, amount, date, file + ":" + record));
        }
        if (rows.isEmpty()) throw new Invalid(file, 2, "record", "At least one data row required");
        return List.copyOf(rows);
    }

    private static List<String> decodeFields(String file, int record, String line, List<String> columns) {
        var fields = new ArrayList<String>(columns.size());
        int pos = 0;
        for (String column : columns) {
            if (pos > line.length()) throw new Invalid(file, record, column, "Missing column");
            int end;
            if (line.startsWith("\"", pos)) {
                // Escaped literal quotes are outside the grammar of every permitted value.
                end = line.indexOf('"', pos + 1);
                if (end < 0 || (end + 1 < line.length() && line.charAt(end + 1) != ','))
                    throw new Invalid(file, record, column, "Invalid quoting");
                fields.add(line.substring(pos + 1, end));
                end++;
            } else {
                end = line.indexOf(',', pos);
                if (end == -1) end = line.length();
                fields.add(line.substring(pos, end));
            }
            pos = end + 1;
        }
        if (pos <= line.length()) throw new Invalid(file, record, "record", "Unexpected extra column");
        return fields;
    }

    private static String amount(String file, int record, String value) {
        if (AMOUNT.matcher(value).matches()) {
            try {
                long amount = Long.parseLong(value);
                if (amount > 0 && amount <= 999_999_999_999L) return Long.toString(amount);
            } catch (NumberFormatException ignored) {
                // Out of range. Return the same safe error as other invalid amounts.
            }
        }
        throw new Invalid(file, record, "amount_idr", "Expected 1–999999999999 whole IDR in ASCII digits");
    }

    private static boolean validDate(String value) {
        if (!DATE.matcher(value).matches()) return false;
        try {
            return LocalDate.parse(value).getYear() > 0;
        } catch (DateTimeParseException ignored) {
            return false;
        }
    }

    static List<Group> group(List<Row> rows) {
        Map<String, List<Row>> groups = new HashMap<>();
        Map<String, Integer> settlementCounts = new HashMap<>();
        for (Row row : rows) {
            groups.computeIfAbsent(row.orderId(), key -> new ArrayList<>()).add(row);
            if (row.settlementId() != null) settlementCounts.merge(row.settlementId(), 1, Integer::sum);
        }

        var result = new ArrayList<Group>(groups.size());
        for (String key : groups.keySet().stream().sorted().toList()) {
            var sources = groups.get(key);
            sources.sort(Comparator.comparing(Row::file).thenComparingInt(Row::record));
            int orders = 0, settlements = 0;
            long expected = 0, received = 0;
            boolean collision = false;
            for (Row row : sources) {
                long amount = Long.parseLong(row.amountIdr());
                if (row.settlementId() == null) {
                    orders++;
                    expected = Math.addExact(expected, amount);
                } else {
                    settlements++;
                    received = Math.addExact(received, amount);
                    collision |= settlementCounts.get(row.settlementId()) > 1;
                }
            }
            String classification;
            if (collision || orders > 1 || settlements > 1) classification = "AMBIGUOUS";
            else if (orders == 0) classification = "MISSING_ORDER";
            else if (settlements == 0) classification = "MISSING_SETTLEMENT";
            else if (expected == received) classification = "MATCHED";
            else classification = "AMOUNT_MISMATCH";
            result.add(new Group(key, Long.toString(expected), Long.toString(received),
                    Long.toString(Math.subtractExact(expected, received)), classification, List.copyOf(sources)));
        }
        return List.copyOf(result);
    }
}

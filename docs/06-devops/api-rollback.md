# Local API release recovery

This rehearsal uses the v2 API from commit `50ea994`, the v3 working tree and PostgreSQL 17. The test exercises Spring Boot, Flyway, MockMvc and synthetic CSV imports against a disposable database. It uses a simulated authenticated principal. It does not exercise real sign-in, production traffic or automatic failover.

## Verified locally on 21 December 2026

Windows, Java 24, offline Maven 4.0.0-rc-5 and Docker Desktop ran all three API tests successfully. Flyway applied V6 over the v2 schema. The restored v2 database retained V5. Checksums matched across every comparison for 9 source records, 5 result groups, 1 reconciliation and 2 ledger events from the original organization. Each API run checked Rp2,205,000 expected, Rp2,220,000 received, a signed difference of −Rp15,000, one match and four open cases. The temporary container was stopped after the drill.

## Rehearsal

1. In an empty ignored workspace create separate v2 and v3 folders. Use `git archive --format=tar -o v2.tar 50ea994 services/core-api packages/test-data` and extract in v2. Copy the current API source directory, pom.xml and packages/test-data into v3 at the same paths. Keep both Maven targets isolated.
2. Generate a disposable POSTGRES_PASSWORD locally. Start `docker run --rm -d --pull never -p 127.0.0.1::5432 -e POSTGRES_PASSWORD --memory 300m postgres:17`. Record its container ID. Use `docker port ID 5432` to get the loopback port. Set TEST_DATABASE_USER to postgres, TEST_DATABASE_PASSWORD to the generated password and TEST_DATABASE_URL to the loopback JDBC URL ending in /postgres.
3. From v2 run `mvn -o -B -ntp -f services/core-api/pom.xml "-DargLine=-Xmx340m -XX:ActiveProcessorCount=2" "-Dtest=ReconciliationTest#canonicalGroupsAndStablePagination" test`. Record the synthetic reconciliation's organization UUID, schema version and scoped row checks below. Keep all writers stopped from here until a recovery decision.
4. Run `docker exec ID pg_dump -U postgres -Fc -d postgres -f /tmp/v2.dump`. Repeat the Maven test from v3 on the same database. The test adds a separate synthetic organization. Verify schema version 6 and the original organization's rows.
5. Recover only into a separate database via `docker exec ID createdb -U postgres recovered` and `docker exec ID pg_restore -U postgres -d recovered --exit-on-error /tmp/v2.dump`. Verify schema version 5 and repeat row checks. Point TEST_DATABASE_URL at /recovered and rerun the v2 test. Check original rows again. Stop this specific temporary container via `docker stop ID`.

For each of source_record, result_group, reconciliation and ledger_event, compare row counts and a deterministic checksum with the baseline. Substitute the table name only from this list. Use the original organization ID at every step.

```sql
SELECT max(version::int) FROM flyway_schema_history WHERE success;
SELECT count(*), md5(string_agg(row_to_json(r)::text,'|' ORDER BY row_to_json(r)::text))
FROM source_record r WHERE org = :'original_org';
```

The restore returns to the snapshot boundary. Later writes require separate reconciliation before cutover. Never run schema downgrades against the upgraded database. This drill checks stored pre-upgrade rows and fresh API requests independently.

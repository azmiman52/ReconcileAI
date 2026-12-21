# Broker and cache rehearsal

Run from the root with PowerShell 7.4+, Java 21+, Maven and its offline dependency cache. Preload the single Kafka and Redis images from `infrastructure/docker/automation.yml`. The local Docker context defaults to `desktop-linux`. The launcher refuses existing Compose projects named `rai-resilience` and removes its own temporary containers and volume on exit.

```powershell
./tests/resilience/run.ps1
./tests/resilience/run.ps1 -ColdRestart
```

The default exercise freezes Kafka and Redis after one successful snapshot. The second mode stops the two processes and starts them again with a persistent broker volume. Both use localhost ports 29792 and 29793 with synthetic organizations, a Spring application context and H2 in PostgreSQL mode. Use `-Maven` for an explicit executable or `-Context default` on Linux.

The test expects one failed publish to enter retry, Redis reads to use the loader and local rate limits to continue. After recovery, the test requires signed cache hits, 250 further events, and 250 duplicate deliveries without extra reports. An intentionally invalid key behind the duplicates on the single partition confirms that the consumer progressed through them. It must be the only quarantined broker record.

Publication stops after four failures. An outage that lasts longer than this window can leave a delivery quarantined. Inspect its existing report and broker state before any separately authorized replay. The drill does not test quorum failover, long outages, distributed rate limits during fallback or production database throughput.

## Local observations · 21 December 2026

Both commands passed on Docker Desktop with Kafka 3.9.1, Redis 7.4 and Maven 4.0.0-rc-5. The pause exercise observed one publication failure and the cold restart observed three. Each recovered, verified 500 signed cache reads, completed 250 new deliveries and replayed 250 duplicate events. Both finished with 252 distinct snapshots and only the malformed sentinel in broker quarantine. The launcher removed both test stacks and their volumes.

An earlier cold restart under contention exhausted all four attempts without reaching DONE within 120 seconds. It passed once on retry, then recurred after the framework upgrade. The outbox publisher now waits 10, 20 and 40 seconds between successive attempts. A fourth failure still quarantines the delivery. The automated test checks the scheduled times and the attempt cap.

On Spring Boot 4.0.11 the revised cold restart recovered after two publication failures. It produced 252 distinct snapshots after replay and quarantined only the malformed event. This demonstrates recovery within the retry window only.

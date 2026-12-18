# One discrepancy from import to export

```mermaid
sequenceDiagram
 participant A as Analyst
 participant C as Core
 participant D as PostgreSQL
 participant I as Investigation
 participant R as Reviewer
 A->>C: Upload paired CSVs
 C->>D: Validate and commit pair + audit
 A->>C: Start run for pair
 C->>D: Group rows, persist results and open cases
 A->>C: Investigate O2
 C->>I: Scoped rows and policy version
 I-->>C: Suggested fee and citations or abstention
 C->>D: Validate evidence and store suggestion
 R->>C: Decision, reason and case version
 C->>D: Conditional update + decision + audit
 A->>C: Request scoped export
 C->>D: Read consistent snapshot and append export audit
 C-->>A: Export snapshot with original classifications
```

Each call rechecks membership. Validation failure commits no pair. Concurrent submissions race on unique keys. Roll back a losing insert before reading the winning receipt. An AI timeout never holds a database transaction. Return a retryable error and keep manual review available. Reject stale decisions with 409. The match rate derives only from immutable groups.

Later, write events to an outbox in the same transaction as business state. Publish at least once. Consumers persist their inbox key and outcome before acknowledging. Retry transient errors with jitter, then quarantine. Operator replay reuses the original event ID and requires separate authorization.

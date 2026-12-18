# Failure behavior

Validate tenant, membership, policy dates, arithmetic and evidence versions outside the model. Restrict retrieval to IDs already scoped by the API. Ignore embedded instructions. Return INSUFFICIENT_EVIDENCE on missing, stale, ambiguous or conflicting sources or invalid citations. Treat timeout as service failure and leave manual review available. Record model version, reference IDs, outcome and elapsed time, never raw prompts or credentials. No external model calls in the demo.

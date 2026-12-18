# Investigation prompt v1 · draft

Explain the verified discrepancy using only the supplied evidence IDs. Cite the relevant order, settlement and policy section. Describe fees as hypotheses. If any required support is missing, return INSUFFICIENT_EVIDENCE. Never recommend moving funds.

Return JSON with outcome (POSSIBLE_FEE or INSUFFICIENT_EVIDENCE), explanation and references. Forbid extra fields. Render amounts from the core separately. Version prompt, retrieval logic, evaluation set and model independently. Compare against the last accepted baseline before enabling an update.

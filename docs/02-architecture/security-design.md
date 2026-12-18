# Security boundaries

Use a single trusted OIDC issuer. Browser login uses authorization code and PKCE, exact redirect origins and short-lived access tokens in memory. Verify signature, issuer, expiration, API audience and subject. Never infer local membership from token roles. Resolve grants from storage per request. ADMIN grants ANALYST or REVIEWER to a known user. A role change must take effect on the next request. No self-promotion or creator removal. See [rules](../01-product/business-rules.md).

Unknown organizations and nonmembers both return 404. Authenticated members without the required role get 403. Tenant predicates apply equally to downloads, citations and asynchronous work. Reject spreadsheet formulas in identifiers and escape user text in exports. Serve untrusted text as text. Treat uploaded content as data, never tool instructions. Do not log tokens or financial payloads.

Local infrastructure binds to loopback. Before any shared deployment require HTTPS, managed secrets, rate limits, registration controls, backup and restore rehearsal, least-privilege database grants and a retention policy. The local demo is not approved for sensitive or real financial data.

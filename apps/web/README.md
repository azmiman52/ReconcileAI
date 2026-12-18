# ReconcileAI web · Local reconciliation

Run from apps/web with Node 22.15.1+ and npm. The project uses a local Keycloak realm and a Spring API. Start those first using the repository setup guide.

```sh
npm ci
npm test
npm run build
npm start
```

For development use `npm run dev` in place of build and start. Open http://localhost:18761/ using the exact hostname. The local public client `reconcile-web` must allow that origin and root redirect with the authorization code flow and S256 PKCE. Keycloak runs at http://localhost:18762/realms/reconcile. Registration must be enabled for the Create account action. The API at http://localhost:18760/api/v1 must allow that UI origin, methods GET/POST/PUT/DELETE and Authorization, Content-Type and Idempotency-Key headers.

## Walkthrough

1. Sign in or register a synthetic account. POST /me records the verified subject. Share your subject ID only with the local workspace administrator.
2. Create an organization. Your account is its admin. A network retry with the same normalized name reuses the request key while the page remains open.
3. Register a second synthetic account in a separate browser profile and copy its subject ID. As admin, grant Analyst access, change it to Reviewer, then revoke it. Refresh the second account after each operation to check the result.
4. Sign out. Tokens stay in memory. Reloading the page requires starting sign-in again, and the identity provider may reuse an existing session.

## Reconciliation

Use three synthetic accounts for the same organization. Assign one Analyst and one Reviewer alongside the creator. Select the organization and choose **Open reconciliation**.

1. As Analyst, upload both CSVs from the [reference fixture](../../docs/01-product/business-rules.md#reference-fixture). Choose **Import pair** then **Start run**. Verify 4 orders, 5 settlements, 20% matched, 4 cases open and a difference of −15,000 IDR.
2. Choose **View O2** and **Investigate**. Check both source references and the fictional fee clause. A finding alone leaves the case open.
3. As Reviewer, refresh runs, open O2 and enter a reason. An empty evidence selection includes source rows only. The active agreement is selectable when the latest investigation cites it. Reject to keep the case open or approve to resolve it. Refresh the case before resubmitting a stale decision.
4. Members can export the selected run and inspect organization audit history. Order and audit searches use case-sensitive partial matches across all pages. The open-only filter covers the entire run. Totals and CSV exports include all groups regardless of the filters.
5. Analysts can also upload single-sheet XLSX or text PDF files containing CSV lines. Choose **Schedule import and run** to queue a pair, then **Refresh jobs** to check progress. Refresh runs after completion. Administrators can publish new fee terms under **Agreements**.

The API enforces permissions independently of the UI. The frontend keeps idempotency keys in memory for retries in the same workspace. File selection changes start a new import attempt. Vitest exercises the views against mock OIDC and API responses. Run a separate local browser smoke test for actual identity and API integration. Use synthetic data only.

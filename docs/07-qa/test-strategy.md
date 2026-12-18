# Test strategy

Start with the [acceptance criteria](../01-product/acceptance-criteria.md) and the [MVP cases](test-cases/mvp.md). A case number shares its three-digit parent with the PRD, story and criterion. For example, TC-003.2 checks AC-003.

## Test layers

| Layer | Evidence | Boundary |
| --- | --- | --- |
| Unit | Table-driven parser and grouping examples, permission rules and signed IDR arithmetic | No network or credentials |
| Integration | Fresh PostgreSQL migrations, rollback, competing writes and replay | Use the actual database for uniqueness and locking. Mark substitutes explicitly. |
| API | Status codes, response shape, authorization and organization isolation | Include missing, invalid and unauthorized identities. Do not log tokens. |
| Browser | Login through the local identity provider, organization creation, import, review and export | Use separate browser sessions per role. Check manual review with AI offline. |
| AI evaluation | Labeled supported, unsupported and adversarial examples with citation checks | Separate deterministic examples from real model runs. Never send real financial records. |
| Reliability | Crash, replay and load reports with baseline and error counts | Run only on isolated local data. Measure against [defined metrics](../09-portfolio/engineering-achievements.md). |

## Test execution

1. Record the tested revision or local snapshot, environment, dataset version and dependency versions. Use a fresh test organization and synthetic identities. For isolation tests, use a second organization with distinct memberships.
2. Run checks appropriate to the changed feature. Repeat affected cases after a fix. For a cross-service failure, trace one request through the API, persistence and downstream work, recording the last verified step.
3. Classify each case as **PASS**, **FAIL**, **BLOCKED** or **NOT RUN**. Record the exact failed observation or missing prerequisite. A successful build cannot substitute for a browser or integration test.
4. Treat cross-tenant disclosure, incorrect automatic matches, lost source rows, repeated financial effects, unauthorized decisions and unsupported AI approvals as release blockers. Resolve and retest before sign-off.
5. Keep local validation, hosted CI, deployment and post-deployment verification distinct. A mock can validate a contract, but a mock-only run leaves the corresponding live path unverified.

## Report format

Save each compact result in `test-results/QA-YYYYMMDD-NNN.md`. Record local date and time zone, owner, revision, environment, scope, service substitutes, commands, fixture and links to sanitized evidence. Use one row per case.

| Case | Steps / command | Expected | Observed | Status | Evidence or defect | Retest |
| --- | --- | --- | --- | --- | --- | --- |

Record defects in `bug-reports/BUG-NNN.md` with severity, affected case, minimal reproduction, impact, owner, fix reference and retest evidence. Preserve initial failures. Keep raw reports out of version control if they contain secrets, personal data or high-volume logs.

# Merchant workflow

Each story shares the numeric suffix of its [requirement](PRD.md), [business rule](business-rules.md) and [acceptance criterion](acceptance-criteria.md).

| Story | User need | Completion evidence |
| --- | --- | --- |
| US-001 | As a merchant owner, I want to create a workspace and assign existing users so only my team can see the reconciliation. | The creator remains ADMIN. The analyst and reviewer can access the workspace. An outsider cannot. |
| US-002 | As an analyst, I want to upload orders and settlements together and see which row failed so I can correct the source without introducing partial data. | A corrected pair imports once. Retrying the upload returns the same import. |
| US-003 | As an analyst, I want to separate exact matches from exceptions so I can focus on uncertain payments. | Every row maps to one group. Counts, amounts and classification reconcile to the fixture. |
| US-004 | As an analyst, I want a cited explanation for a discrepancy so I can inspect the underlying terms before passing it to a reviewer. | The fee example references both rows and the applicable clause. The system abstains for unsupported explanations. |
| US-005 | As a reviewer, I want to accept or reject a proposed explanation, or decide manually, so I remain accountable for each resolution. | A reasoned approval resolves the case. Rejection leaves it open. No operation moves money. |
| US-006 | As a finance team member, I want an export and decision history so I can explain the reporting period to my team. | The exported groups and totals agree with the dashboard. The history preserves earlier decisions. |

# ReconcileAI · Project overview

A merchant analyst receives an order ledger and a settlement report. Which orders cleared for the expected amount? Which differences need a second pair of eyes? ReconcileAI answers those questions in a local demo using synthetic data, whole rupiah and a record of each decision.

## What success looks like

1. An administrator assigns organization roles. An analyst imports two CSVs and runs reconciliation.
2. A unique pair with the same order ID and amount matches automatically. The analyst can trace every other group back to its source rows.
3. An investigation explains a possible fee using cited evidence or reports insufficient evidence. A reviewer makes the decision.
4. A teammate can reproduce the outcome from the export and audit history. No money moves.

The [PRD](../01-product/PRD.md) defines product scope. The [roadmap](roadmap.md) sequences work. [Milestones](milestones.md) state what must be demonstrated. Use the [project tracker](../../TASKS.md) for actual status.

## Working boundaries

- The project lead resolves routine design choices. The business analyst owns product definitions, the coordinator checks dependencies, and QA records release evidence.
- The product owner decides on paid providers, real data, public publishing and changes to the product direction. Plan infrastructure locally until separately authorized.
- Use generated records for demos, screenshots, tests and benchmarks. Keep credentials, customer statements and employer assets out of the project.
- Track useful measurements in the [engineering evidence register](../09-portfolio/engineering-achievements.md). A target, test fixture or configured capacity is never a measured achievement.

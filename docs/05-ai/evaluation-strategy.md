# Evaluation plan

Build a held-out synthetic set with known labels covering valid fees, fractional fees, conflicting policies, duplicates, missing records, hostile text and foreign-tenant references. Compare deterministic baseline and proposed model on identical inputs. Record counts, confusion matrix, correct abstentions, unsupported claims, latency and cost per case. Report accuracy as correct outcomes / all cases, and citation support as valid citations / all citations. Report empty denominators as unavailable. Evaluate coverage separately to reveal excessive abstention.

Proposed goals exceed 90% accuracy and 95% citation support before validation. Block any fabricated financial claim, unauthorized retrieval or write, regardless of score. See the [local retrieval evaluation](local-model.md) for initial measurements and limitations.

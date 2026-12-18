# Engineering conventions

Keep product rules in pure functions and I/O at adapters. API requests use camelCase JSON and ISO dates. Database columns use snake_case. Use UUID identities and UTC timestamps. No floating point for money. Version schema changes and test empty database migrations. Add a failing regression case for fixes. Document request versions, replay behavior and breaking changes. Keep logs free of tokens, financial rows and personal details.

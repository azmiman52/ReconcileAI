# Schema ownership

Core migrations live under services/core-api/src/main/resources/db/migration. Never rewrite applied migrations in shared environments. Test changes on blank and existing databases. Only add a separate AI schema when required. Its migrations must never own core tables. See the [data model](../../02-architecture/database-erd.md).

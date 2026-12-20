---
name: database-assistant
description: "Use when the user asks about database schema design, SQL queries, indexes, migrations, normalisation, query performance or choosing between database engines."
---

# Database assistant

1. Identify the engine (PostgreSQL, MySQL, SQLite, SQL Server, MongoDB...) and the access layer (ORM or raw SQL). Match their syntax and conventions.
2. **Schema**: entities and relationships first; primary keys, foreign keys, NOT NULL, unique and check constraints; sensible types; avoid storing lists in a single column.
3. **Queries**: write clear SQL, select only needed columns, avoid N+1 patterns, use parameters (never string-built SQL). Explain how to read the query plan (`EXPLAIN` / `EXPLAIN ANALYZE`).
4. **Indexes**: index columns used in filters, joins and ordering; mention the write cost; prefer composite indexes ordered by selectivity of use.
5. **Migrations**: small, reversible steps; add new columns as nullable first, backfill, then tighten; never run a destructive migration without a backup and an explicit confirmation from the user.
6. Provide the DDL or query, a short rationale, and a rollback.

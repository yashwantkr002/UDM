-- Execute only as the administrator after applying local candidate migrations.
\set ON_ERROR_STOP on
\connect udm_local
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO udm_runtime;
REVOKE ALL ON TABLE _prisma_migrations FROM udm_runtime;

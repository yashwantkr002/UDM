-- Execute interactively as a PostgreSQL administrator against a fresh
-- native local installation. Does not drop/replace existing data or roles.
\set ON_ERROR_STOP on
CREATE ROLE udm_migrator LOGIN;
\password udm_migrator
CREATE ROLE udm_runtime LOGIN;
\password udm_runtime
CREATE DATABASE udm_local;
REVOKE ALL ON DATABASE udm_local FROM PUBLIC;
GRANT CONNECT ON DATABASE udm_local TO udm_migrator, udm_runtime;
\connect udm_local
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO udm_migrator;
GRANT USAGE ON SCHEMA public TO udm_runtime;

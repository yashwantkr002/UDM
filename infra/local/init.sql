\getenv migration_secret UDM_MIGRATOR_PASSWORD
\getenv runtime_secret UDM_RUNTIME_PASSWORD
CREATE ROLE udm_migrator LOGIN PASSWORD :'migration_secret';
CREATE ROLE udm_runtime LOGIN PASSWORD :'runtime_secret';
REVOKE ALL ON DATABASE udm_local FROM PUBLIC;
GRANT CONNECT ON DATABASE udm_local TO udm_migrator, udm_runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO udm_migrator;
GRANT USAGE ON SCHEMA public TO udm_runtime;

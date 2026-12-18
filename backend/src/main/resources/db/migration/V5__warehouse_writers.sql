-- Separate database principals per warehouse (T-5.2.1, US-5.2 AC2): the reader runs queries,
-- the import writer loads SQL/file imports into its own namespace and the ingestion writer
-- runs the transformation pipeline. Only env:NAME references are stored, never secrets.
ALTER TABLE warehouse ADD COLUMN import_username varchar(255);
ALTER TABLE warehouse ADD COLUMN import_credential_reference varchar(256);
ALTER TABLE warehouse ADD COLUMN ingestion_username varchar(255);
ALTER TABLE warehouse ADD COLUMN ingestion_credential_reference varchar(256);

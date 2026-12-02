-- Transformation pipelines (T-6.1.2): a reviewed RAW → STAGING → WAREHOUSE → MART definition,
-- idempotent run requests and one claim per generated target table.
CREATE TABLE transformation_pipeline (
 id varchar(100) PRIMARY KEY,
 source_warehouse_id varchar(100) NOT NULL REFERENCES warehouse(id),
 target_warehouse_id varchar(100) NOT NULL REFERENCES warehouse(id),
 document jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE transformation_request (
 actor varchar(255) NOT NULL,
 pipeline_id varchar(100) NOT NULL REFERENCES transformation_pipeline(id),
 request_key varchar(200) NOT NULL,
 signature varchar(64) NOT NULL,
 run_id varchar(100) NOT NULL REFERENCES operation_run(id),
 PRIMARY KEY(actor, pipeline_id, request_key)
);

CREATE TABLE transformation_target_claim (
 warehouse_id varchar(100) NOT NULL REFERENCES warehouse(id),
 target_schema varchar(63) NOT NULL,
 target_table varchar(63) NOT NULL,
 run_id varchar(100) NOT NULL REFERENCES operation_run(id),
 PRIMARY KEY(warehouse_id, target_schema, target_table)
);

CREATE INDEX transformation_pipeline_updated ON transformation_pipeline(updated_at DESC);

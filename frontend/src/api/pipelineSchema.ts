import { z } from "zod";
import { CellSchema, ErrorBodySchema, TableRefSchema } from "./schema";

const id = z.string().min(1);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const time = z.iso.datetime({ offset: true });

export const PipelineTargetsSchema = z.object({
  warehouseId: id,
  namespaces: z.array(id),
});

export const TransformSchema = z.strictObject({
  columns: z
    .array(
      z.strictObject({
        name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,62}$/),
        expression: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(200),
  filter: z.string().max(4000),
  groupBy: z.array(z.string().min(1).max(4000)).max(20),
});
export type Transform = z.infer<typeof TransformSchema>;
export const PipelineInputSchema = z.strictObject({
  pipelineId: id.optional(),
  name: z.string().trim().min(1).max(120),
  sourceWarehouseId: id,
  sourceDatasetId: id,
  sourceTable: TableRefSchema,
  targetWarehouseId: id,
  targetSchema: id,
  targetTable: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,44}$/),
  datasetName: z.string().trim().min(1).max(120),
  stages: z.strictObject({
    staging: TransformSchema,
    warehouse: TransformSchema,
    mart: TransformSchema,
  }),
  maxRows: z.number().int().min(1).max(10000),
  maxBytes: z.number().int().min(1024).max(52428800),
  timeoutSeconds: z.number().int().min(1).max(60),
  status: z.enum(["ACTIVE", "DISABLED"]).optional(),
});
export type PipelineInput = z.infer<typeof PipelineInputSchema>;
export const PipelineSchema = PipelineInputSchema.extend({
  pipelineId: id,
  status: z.enum(["ACTIVE", "DISABLED"]),
});
export type Pipeline = z.infer<typeof PipelineSchema>;
export const PipelineColumnSchema = z.object({
  name: id,
  dataType: id,
  nullable: z.boolean(),
});
export const PipelinePreviewSchema = z.object({
  valid: z.literal(true),
  sourceColumns: z.array(PipelineColumnSchema),
  stages: z.array(
    z.object({
      name: id,
      columns: z.array(PipelineColumnSchema),
      rows: z.array(z.record(z.string(), CellSchema)).max(20),
      rowCount: count,
      sql: z.string(),
    }),
  ),
  targetTables: z.array(z.object({ stage: id, schema: id, name: id })),
  warnings: z.array(z.string()),
});
export type PipelinePreview = z.infer<typeof PipelinePreviewSchema>;
export const PipelineRunSchema = z.object({
  runId: id,
  pipelineId: id,
  status: z.enum(["RUNNING", "SUCCESS", "FAILED"]),
  outcomeUnknown: z.boolean().optional(),
  datasetId: z.string().nullable(),
  startedAt: time,
  completedAt: time.nullable(),
  stages: z.array(
    z.object({
      name: id,
      status: z.enum([
        "PENDING",
        "RUNNING",
        "SUCCESS",
        "FAILED",
        "SKIPPED",
        "ROLLED_BACK",
      ]),
      rowsWritten: count,
      startedAt: time.nullable().optional(),
      completedAt: time.nullable().optional(),
    }),
  ),
  createdTables: z.array(TableRefSchema),
  error: ErrorBodySchema.nullable(),
  partialFailure: z.boolean(),
});
export type PipelineRun = z.infer<typeof PipelineRunSchema>;

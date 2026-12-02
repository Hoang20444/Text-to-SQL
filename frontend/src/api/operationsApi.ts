import { z } from "zod";
import { pageSchema, QuerySummarySchema } from "./schema";
import { request, type Params } from "./client";

export const AuditEventSchema = z.object({
  id: z.string(),
  actor: z.string(),
  action: z.string(),
  resourceId: z.string().nullable(),
  correlationId: z.string(),
  createdAt: z.string(),
});

const probe = z.object({
  id: z.string(),
  status: z.string(),
  name: z.string().optional(),
  engine: z.string().optional(),
  active: z.number().int().nonnegative().optional(),
  waiting: z.number().int().nonnegative().optional(),
  limit: z.number().int().nonnegative().optional(),
});

export const MonitoringOperationsSchema = z.object({
  checkedAt: z.string(),
  services: z.array(probe),
  warehouses: z.array(probe),
  events: z.array(AuditEventSchema),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const historyApi = {
  list: (params: Params, signal?: AbortSignal) =>
    request("/query/history", pageSchema(QuerySummarySchema), {
      params,
      signal,
    }),
  audit: (params: Params, signal?: AbortSignal) =>
    request("/audit/events", pageSchema(AuditEventSchema), { params, signal }),
};

import { encodeId, request, type Params } from "./client";
import { pageSchema } from "./schema";
import {
  PipelineInputSchema,
  PipelinePreviewSchema,
  PipelineRunSchema,
  PipelineSchema,
  PipelineTargetsSchema,
  type PipelineInput,
} from "./pipelineSchema";

const pipelinePath = (id: string) => `/pipelines/${encodeId(id)}`;
export const pipelineApi = {
  targets: (warehouseId: string, signal?: AbortSignal) =>
    request("/pipelines/targets", PipelineTargetsSchema, {
      params: { warehouseId },
      signal,
    }),
  list: (params?: Params, signal?: AbortSignal) =>
    request("/pipelines", pageSchema(PipelineSchema), { params, signal }),
  get: (id: string, signal?: AbortSignal) =>
    request(pipelinePath(id), PipelineSchema, { signal }),
  create: (body: PipelineInput) =>
    request("/pipelines", PipelineSchema, {
      method: "POST",
      body: PipelineInputSchema.parse(body),
      timeoutMs: 120000,
    }),
  update: (
    id: string,
    body: PipelineInput | { status: "ACTIVE" | "DISABLED" },
  ) =>
    request(pipelinePath(id), PipelineSchema, {
      method: "PATCH",
      body,
      timeoutMs: 120000,
    }),
  preview: (body: PipelineInput) =>
    request("/pipelines/preview", PipelinePreviewSchema, {
      method: "POST",
      body: PipelineInputSchema.parse(body),
      timeoutMs: 120000,
    }),
  run: (id: string, idempotencyKey: string) =>
    request(`${pipelinePath(id)}/run`, PipelineRunSchema, {
      method: "POST",
      body: { idempotencyKey },
      timeoutMs: 120000,
    }),
  runs: (params?: Params, signal?: AbortSignal) =>
    request("/pipelines/runs", pageSchema(PipelineRunSchema), {
      params,
      signal,
    }),
  runStatus: (id: string, signal?: AbortSignal) =>
    request(`/pipelines/runs/${encodeId(id)}`, PipelineRunSchema, { signal }),
};

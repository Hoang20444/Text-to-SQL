import { z } from "zod";
import { encodeId, request, requestEmpty } from "./client";
import {
  KnowledgeExamplesSchema,
  KnowledgeExampleSchema,
  KnowledgeRunSchema,
  KnowledgeSearchInputSchema,
  KnowledgeSearchSchema,
  KnowledgeStatusSchema,
} from "./workbenchSchema";

const path = (id: string) => `/datasets/${encodeId(id)}/knowledge`;
const approval = z.object({
  example: KnowledgeExampleSchema,
  indexed: z.boolean(),
});

export const knowledgeApi = {
  status: (id: string, signal: AbortSignal) =>
    request(path(id), KnowledgeStatusSchema, { signal }),
  examples: (id: string, signal: AbortSignal) =>
    request(`${path(id)}/examples`, KnowledgeExamplesSchema, { signal }),
  search: (id: string, question: string) =>
    request(`${path(id)}/search`, KnowledgeSearchSchema, {
      method: "POST",
      body: KnowledgeSearchInputSchema.parse({ question, limit: 8 }),
    }),
  reindex: (id: string) =>
    request(`${path(id)}/reindex`, KnowledgeRunSchema, { method: "POST" }),
  approve: (id: string, question: string, sql: string) =>
    request(`${path(id)}/examples`, approval, {
      method: "POST",
      body: { question, sql },
    }),
  remove: (id: string, entryId: string) =>
    requestEmpty(`${path(id)}/examples/${encodeId(entryId)}`, {
      method: "DELETE",
    }),
};

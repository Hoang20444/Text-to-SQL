import { request, type Params } from "./client";
import { MonitoringOperationsSchema } from "./operationsApi";
import { MonitoringSchema } from "./schema";
export const monitoringApi = {
  operations: (signal?: AbortSignal) =>
    request("/monitoring/operations", MonitoringOperationsSchema, { signal }),
  summary: (params?: Params, signal?: AbortSignal) =>
    request("/monitoring/summary", MonitoringSchema, {
      params: Object.fromEntries(
        Object.entries(params || {}).filter(([key]) =>
          ["warehouseId", "engine", "datasetId", "from", "to"].includes(key),
        ),
      ),
      signal,
    }),
};

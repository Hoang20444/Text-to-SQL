import { z } from "zod";
import { encodeId, request } from "./client";
import { ErrorBodySchema, QuerySchema } from "./schema";

export const monthlyReportSectionSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["OVERVIEW", "BREAKDOWN", "TREND", "ADJUSTMENT"]),
  metricNames: z.array(z.string()),
  dimension: z.string().nullable(),
  dimensionLabel: z.string().nullable().optional(),
  queries: z.array(QuerySchema.extend({ executedSql: z.string().optional() })),
  errors: z.array(ErrorBodySchema),
});

const calendarDate = z.iso.date();

const monthlyReportSchema = z.object({
  reportId: z.string().min(1),
  createdAt: z.iso.datetime({ offset: true }),
  status: z.enum(["SUCCESS", "PARTIAL", "FAILED"]),
  timeDimension: z.string().min(1),
  consistency: z.literal("PER_QUERY"),
  timeBasis: z.literal("DATASET_LOCAL_CALENDAR"),
  metrics: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      expression: z.string(),
      unit: z.string(),
    }),
  ),
  datasetId: z.string().min(1),
  question: z.string(),
  timezone: z.string().min(1),
  period: z.object({
    startInclusive: calendarDate,
    endExclusive: calendarDate,
  }),
  metric: z.string().min(1),
  semanticVersion: z.string().min(1),
  schemaVersion: z.string().min(1),
  sections: z.array(monthlyReportSectionSchema),
});

export type MonthlyReport = z.infer<typeof monthlyReportSchema>;
export type MonthlyReportSection = z.infer<typeof monthlyReportSectionSchema>;

export type MonthlyReportInput = {
  question: string;
  metric: string;
  timeDimension: string;
  overviewMetrics: string[];
  breakdowns: string[];
  adjustmentMetrics: string[];
  schemaVersion: string;
  semanticVersion: string;
  referenceDate?: string;
};

const reportPath = (datasetId: string) =>
  `/datasets/${encodeId(datasetId)}/reports/monthly`;

export const reportApi = {
  run: (datasetId: string, body: MonthlyReportInput) =>
    request(reportPath(datasetId), monthlyReportSchema, {
      method: "POST",
      body,
    }),
  get: (datasetId: string, reportId: string, signal?: AbortSignal) =>
    request(
      `${reportPath(datasetId)}/${encodeId(reportId)}`,
      monthlyReportSchema,
      { signal },
    ),
};

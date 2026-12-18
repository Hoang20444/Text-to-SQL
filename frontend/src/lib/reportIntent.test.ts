import { describe, expect, it } from "vitest";
import { isMonthlyReportQuestion } from "./reportIntent";

describe("monthly report entry point", () => {
  it.each([
    "Báo cáo doanh thu tháng này",
    "Tại sao doanh thu tháng này giảm?",
    "Vi sao doanh thu sut trong thang hien tai?",
    "Why did revenue decline this month?",
    "Why did invoice counts increase this month?",
  ])("opens the governed monthly report for %s", (question) => {
    expect(isMonthlyReportQuestion(question)).toBe(true);
  });

  it.each([
    "How many invoices were issued this month?",
    "Tại sao doanh thu tuần này giảm?",
    "Why did net revenue decline last month?",
  ])("keeps general queries in their existing path for %s", (question) => {
    expect(isMonthlyReportQuestion(question)).toBe(false);
  });
});

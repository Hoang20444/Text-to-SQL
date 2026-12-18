import { useLocale } from "../app/providers";

const copy = {
  title: ["Báo cáo phân tích", "Analytics report"],
  subtitle: [
    "Chọn chỉ số và kỳ báo cáo để xem tổng, phân rã và diễn biến theo ngày.",
    "Choose a metric and reporting month to see totals, breakdowns, and daily trends.",
  ],
  open: ["Mở báo cáo tháng", "Open monthly report"],
  entry: [
    "Câu hỏi này phù hợp với báo cáo tháng. Xác nhận chỉ số và cột thời gian trước khi chạy nhiều truy vấn.",
    "This question fits a monthly report. Confirm the metric and date field before running its queries.",
  ],
  query: ["Quay lại truy vấn", "Back to query"],
  input: ["Câu hỏi phân tích", "Analysis question"],
  request: ["Định nghĩa báo cáo", "Report definition"],
  source: ["Nguồn dữ liệu", "Data source"],
  primary: ["Chỉ số chính", "Primary metric"],
  date: ["Chiều thời gian", "Date dimension"],
  noDate: [
    "Chỉ số này cần một chiều ngày hoặc thời điểm đã cấu hình.",
    "This metric needs a configured date or timestamp dimension.",
  ],
  month: ["Tháng báo cáo", "Reporting month"],
  monthHint: [
    "Để trống để dùng tháng hiện tại theo múi giờ dataset.",
    "Leave blank to use the current month in the dataset time zone.",
  ],
  timezone: ["Múi giờ dataset", "Dataset time zone"],
  rule: [
    "Định nghĩa và điều kiện nghiệp vụ",
    "Metric definition and business rules",
  ],
  noDefinition: [
    "Chọn chỉ số đã được định nghĩa trong dataset. Kiểm tra phạm vi doanh thu và trạng thái đơn theo công thức trước khi chạy.",
    "Select a metric defined in the dataset. Review the formula for revenue scope and eligible orders before running.",
  ],
  confirm: [
    "Tôi đã kiểm tra công thức, trạng thái nghiệp vụ và kỳ báo cáo.",
    "I have reviewed the formula, business rules, and reporting period.",
  ],
  choose: ["Chọn một mục", "Select an option"],
  overview: ["Tổng quan", "Overview"],
  breakdown: ["Phân rã", "Breakdown"],
  trend: ["Diễn biến theo ngày", "Daily trend"],
  adjustment: ["Điều chỉnh", "Adjustments"],
  overviewMetrics: ["Chỉ số tổng quan bổ sung", "Additional overview metrics"],
  breakdowns: ["Chiều phân rã", "Breakdown dimensions"],
  adjustments: ["Chỉ số điều chỉnh", "Adjustment metrics"],
  max: ["Chọn tối đa", "Select up to"],
  none: [
    "Dataset chưa có mục tương thích để chọn.",
    "This dataset has no compatible options.",
  ],
  noMetrics: [
    "Dataset chưa có chỉ số nghiệp vụ dùng được cho báo cáo.",
    "The dataset does not have a usable business metric for this report.",
  ],
  noAdjustments: [
    "Chưa chọn chỉ số điều chỉnh. Báo cáo sẽ dùng đúng công thức của chỉ số chính đã xác nhận.",
    "No adjustment metrics selected. The report uses the confirmed primary metric formula.",
  ],
  definitions: ["Mở Ngữ nghĩa nghiệp vụ", "Open business semantics"],
  advanced: [
    "Thêm chỉ số, phân rã hoặc điều chỉnh",
    "Add metrics, breakdowns, or adjustments",
  ],
  plannedQueries: ["câu SQL dự kiến", "planned SQL statements"],
  plan: ["Các phần sẽ chạy", "Planned sections"],
  run: ["Chạy báo cáo", "Run report"],
  running: ["Đang chạy các phần báo cáo…", "Running the report sections…"],
  adjust: ["Sửa định nghĩa", "Edit definition"],
  sql: ["Chi tiết SQL", "SQL details"],
  summary: ["Tổng hợp kết quả", "Report results"],
  snapshot: [
    "Các phần dùng cùng kỳ và cùng định nghĩa. Mỗi câu truy vấn có snapshot kết quả riêng.",
    "Sections use the same period and definitions. Each query has its own result snapshot.",
  ],
  current: ["Tháng hiện tại", "Current month"],
  sourceTables: ["Bảng nguồn", "Source tables"],
  schemaVersion: ["Phiên bản schema", "Schema version"],
  semanticVersion: ["Phiên bản ngữ nghĩa", "Semantic version"],
  execution: ["SQL đã thực thi", "Executed SQL"],
  candidate: ["SQL đề xuất trước khi dừng", "SQL candidate before failure"],
  noSql: [
    "Truy vấn dừng trước khi có câu SQL.",
    "The request stopped before SQL was available.",
  ],
  noRows: [
    "Kỳ này không có dòng dữ liệu phù hợp.",
    "No rows matched this period.",
  ],
  result: ["Mở kết quả gốc", "Open original result"],
  unavailable: ["Phần này chưa có kết quả", "This section has no result"],
  failures: [
    "Một số truy vấn chưa hoàn tất. Mở Chi tiết SQL để xem từng trạng thái.",
    "Some queries did not complete. Open SQL details to review their statuses.",
  ],
  role: [
    "Chạy báo cáo yêu cầu quyền ANALYST hoặc ADMIN.",
    "Running a report requires ANALYST or ADMIN access.",
  ],
  passed: ["Đã thực thi", "Executed"],
  failed: ["Chưa hoàn tất", "Incomplete"],
  questionHint: [
    "Ví dụ: Báo cáo doanh thu tháng này",
    "Example: Report revenue this month",
  ],
  selectReportDataset: [
    "Chọn lại dataset nguồn để sửa và chạy báo cáo.",
    "Select the original dataset to edit and rerun this report.",
  ],
  selectedScope: [
    "Báo cáo dùng chỉ số, chiều và kỳ bạn chọn. Các điều kiện bổ sung viết trong câu hỏi cần được thể hiện trong định nghĩa nghiệp vụ.",
    "The report uses the selected metrics, dimensions, and period. Put any extra conditions from the question in the business definition.",
  ],
  completedQueries: ["truy vấn đã hoàn tất", "queries completed"],
  partial: ["Hoàn tất một phần", "Partially completed"],
  reportPeriodTitle: ["Báo cáo", "Report"],
  reportMetadata: ["Phạm vi báo cáo", "Report scope"],
  method: ["Cách xác định", "How this was calculated"],
  investigation: ["Đối chiếu biến động", "Investigate changes"],
  loadComparison: ["So với tháng trước", "Compare with previous month"],
  loadingComparison: ["Đang chạy đối chiếu…", "Running comparison…"],
  runComparisonHelp: [
    "Chạy báo cáo kỳ trước bằng cùng chỉ số, công thức và chiều thời gian.",
    "Run the previous month with the same metric, formula, and date dimension.",
  ],
  unavailableComparison: [
    "Cần báo cáo tháng đã kết thúc và có giá trị chỉ số để đối chiếu.",
    "Comparison requires a closed reporting month with a recorded metric value.",
  ],
  incompatibleComparison: [
    "Kết quả kỳ trước thiếu giá trị hoặc không cùng định nghĩa và phạm vi để so sánh.",
    "The previous result has no recorded value or uses a different definition or scope.",
  ],
  periodChange: ["Chênh lệch", "Change"],
  groupDeclines: ["Nhóm giảm nhiều nhất", "Largest group declines"],
  noGroupDeclines: [
    "Không có nhóm trùng khóa nào ghi nhận giảm trong chiều này.",
    "No groups with matching keys declined in this dimension.",
  ],
  unavailableBreakdowns: [
    "Một số chiều chưa đủ điều kiện đối soát. Cần công thức SUM trực tiếp và tổng các nhóm ở mỗi kỳ phải khớp chỉ số.",
    "Some dimensions could not be reconciled. Group attribution requires a direct SUM and group values that reconcile to each period total.",
  ],
  noBreakdownsComparison: [
    "Báo cáo chưa có chiều phân rã để xem nhóm nào giảm.",
    "This report has no breakdown dimensions to identify declining groups.",
  ],
  contributionMethod: [
    "So sánh các nhóm có cùng khóa và cùng đơn vị. Mỗi chiều phân rã sự thay đổi theo một cách riêng. Các mức giảm cho biết biến động quan sát được. Để xác định nguyên nhân, cần kiểm tra thêm dữ liệu liên quan.",
    "Compare groups with matching keys and units. Each dimension explains a separate view of the change. The declines describe observed changes. Further evidence is needed to establish causes.",
  ],
  currentSql: ["SQL kỳ báo cáo", "Reporting month SQL"],
  previousSql: ["SQL kỳ trước", "Previous month SQL"],
  versionChanged: [
    "Schema hoặc lớp ngữ nghĩa đã đổi. Tải lại cấu hình trước khi chạy báo cáo.",
    "The schema or semantic model changed. Reload the definition before running the report.",
  ],
  timeUnsupported: [
    "Chọn cột ngày hoặc giờ địa phương của dataset. Chuẩn hóa cột có múi giờ hoặc offset trước khi dùng.",
    "Select a dataset-local date or time column. Normalize time-zone or offset columns before using them.",
  ],
} as const;

export function useReportCopy() {
  const { locale } = useLocale();
  return (key: keyof typeof copy): string => copy[key][locale === "en" ? 1 : 0];
}

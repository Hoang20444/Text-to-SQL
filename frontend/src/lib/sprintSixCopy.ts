import { useLocale } from "../app/providers";

const en: Readonly<Record<string, string>> = {
  "Warehouse đích": "Destination warehouse",
  "Kiểm tra và xem trước": "Validate and preview",
  "Trạng thái": "Status",
  "Bắt đầu": "Started",
  "Hoàn tất": "Completed",
  "Chưa chọn dataset": "No dataset selected",
  "Nguồn dữ liệu": "Source",
  "Đang gửi…": "Submitting…",
  "Thời gian": "Time",
  Đóng: "Close",
  Không: "No",
  "Warehouse nguồn": "Source warehouse",
  "Thao tác": "Actions",
  "Kiểm tra": "Check",
  "Đang tải dataset…": "Loading dataset…",
  "Dataset nguồn": "Source dataset",
  "cột ·": "columns ·",
  "Không được trống": "Required value",
  "Kiểm tra lại": "Check again",
  "Đang lưu…": "Saving…",
  Hủy: "Cancel",
  dòng: "rows",
  "Staging · Chuẩn hóa": "Staging · Standardize",
  "Warehouse · Tích hợp": "Warehouse · Integrate",
  "Mart · Phân tích": "Mart · Analyze",
  "Pipelines dữ liệu": "Data pipelines",
  "Đọc bảng từ nguồn đã đăng ký, chuyển đổi độc lập qua bốn lớp và tạo dataset phân tích. Xem trước cấu trúc, dữ liệu và các bảng đích trước khi nạp.":
    "Read a registered source table, transform it through four stages, and publish an analytics dataset. Preview the structure, data, and tables before loading.",
  "Tạo pipeline": "Create pipeline",
  "Pipelines đã lưu": "Saved pipelines",
  "Tìm pipeline": "Find pipelines",
  "Tìm theo tên hoặc ID pipeline…": "Search by pipeline name or ID…",
  "Tên pipeline": "Pipeline name",
  "Bảng nguồn": "Source table",
  "Tiền tố bảng đích": "Destination table prefix",
  "Vô hiệu hóa": "Disable",
  "Kích hoạt": "Enable",
  Chạy: "Run",
  "Chưa có pipeline": "No pipelines",
  "ADMIN có thể tạo pipeline từ bảng trong dataset đã đăng ký. Mỗi lớp có mapping và phép chuyển đổi riêng.":
    "An administrator can build a pipeline from an existing dataset table. Each stage has its own mapping and transformation.",
  "Lịch sử chạy": "Run history",
  "Lần chạy": "Run",
  "Dòng tại Mart": "Mart rows",
  "Kết quả một phần": "Partial result",
  "Có — xem chi tiết": "Yes — see details",
  "Chưa có lần chạy": "No runs",
  "Lần chạy và số dòng từng lớp được lưu lại khi thực thi pipeline.":
    "Run details and row counts for each stage are recorded when a pipeline runs.",
  "Bảng nguồn đã thay đổi hoặc không còn trong dataset.":
    "The source table changed or is no longer in the dataset.",
  "Điền tên, nguồn, đích và mapping của cả ba lớp. Tên bảng/cột cần là identifier hợp lệ, giới hạn chạy trong phạm vi cho phép.":
    "Set a name, source, destination, and mappings for each transformation. Use valid identifiers and stay within the run limits.",
  "Cấu hình đã thay đổi. Kiểm tra lại trước khi lưu.":
    "The configuration changed. Check it again before saving.",
  "Tạo pipeline chuyển đổi": "Create a transformation pipeline",
  "Đóng trình tạo pipeline": "Close pipeline wizard",
  "1. Chọn nguồn và đích": "1. Source and destination",
  "2. Chuyển đổi từng lớp": "2. Stage transformations",
  "3. Xem trước và lưu": "3. Preview and save",
  "Tên dataset kết quả": "Output dataset name",
  "Đích dữ liệu": "Destination",
  "Namespace có quyền tạo bảng": "Namespace with table creation rights",
  "Chọn namespace đích": "Choose a destination namespace",
  "Warehouse chưa có namespace được cấp quyền CREATE cho tài khoản import. Cấu hình writer trong Warehouses.":
    "No namespace grants CREATE to the import account. Configure a writer in Warehouses.",
  "Tiền tố tên bảng mới": "New table name prefix",
  "Tối đa 45 ký tự: chữ, số, dấu gạch dưới; bắt đầu bằng chữ hoặc gạch dưới.":
    "Up to 45 letters, digits, or underscores. Begin with a letter or underscore.",
  "Pipeline tạo bốn bảng mới với hậu tố _raw, _staging, _warehouse, _mart. Bảng đã tồn tại sẽ bị từ chối để bảo vệ dữ liệu. Nguồn và đích có thể dùng engine khác nhau.":
    "The pipeline creates _raw, _staging, _warehouse, and _mart tables. Existing tables are protected. The source and destination may use different engines.",
  "Số dòng tối đa (1–10.000)": "Maximum rows (1–10,000)",
  "Giới hạn dữ liệu (byte)": "Data limit (bytes)",
  "Thời gian mỗi bước (giây)": "Per-stage timeout (seconds)",
  "Thiết lập chuyển đổi": "Configure transformations",
  "Raw giữ dữ liệu nguồn. Mỗi lớp sau đọc cột của lớp trước; chọn, đổi tên, chuyển kiểu, lọc hoặc tổng hợp bằng biểu thức. Chỉ SELECT được compiler cho phép, không dùng câu lệnh ghi trong mapping.":
    "Raw retains the source. Each later stage can select, rename, cast, filter, or aggregate columns from the previous stage. Transformation expressions are read-only.",
  "Quay lại nguồn/đích": "Back to source and destination",
  "Đang xem trước…": "Preparing preview…",
  "Kế hoạch hợp lệ. Kiểm tra từng lớp và các bảng sẽ tạo trước khi lưu.":
    "The plan passed validation. Review each stage and the tables it will create before saving.",
  "dòng trong bản xem trước": "rows in preview",
  "Lớp này không có dòng phù hợp bộ lọc.": "No rows match this stage's filter.",
  "Chưa có bản xem trước hợp lệ": "No valid preview yet",
  "Chọn nguồn, đích và mapping, sau đó kiểm tra cấu hình để xem dữ liệu thực của từng lớp.":
    "Choose a source, destination, and mapping, then validate to view data for each stage.",
  "Chỉnh chuyển đổi": "Edit transformations",
  "Lưu pipeline": "Save pipeline",
  "Dùng cột lớp trước": "Use columns from the previous stage",
  "Cột đầu vào:": "Input columns:",
  "Chọn bảng nguồn hoặc định nghĩa lớp trước.":
    "Choose a source table or configure the previous stage.",
  "Thêm cột": "Add column",
  "Điều kiện lọc (WHERE)": "Filter condition (WHERE)",
  "Để trống nếu giữ mọi dòng.": "Leave blank to keep all rows.",
  "Nhóm theo biểu thức (GROUP BY)": "Group by expression (GROUP BY)",
  "Mỗi dòng một biểu thức; cần thiết khi trộn phép tổng hợp với cột chiều.":
    "Use one expression per line. Grouping is required when mixing aggregates and dimensions.",
  "Chi tiết lần chạy": "Run details",
  "Bắt đầu:": "Started:",
  "Lần chạy còn các bảng đã được tạo hoặc dữ liệu đã ghi một phần. Kiểm tra danh sách dưới đây trước khi chạy kế hoạch mới; ứng dụng không tự xóa các bảng này.":
    "This run left created tables or partially written data. Check the tables below before starting another run.",
  "Chưa xác định được kết quả commit do mất kết nối. Kiểm tra các bảng đích trước khi quyết định chạy lại; không coi lần chạy này đã rollback.":
    "The connection was lost before commit could be confirmed. Inspect the destination tables before running again.",
  "Bảng đã tạo": "Created tables",
  "Mart đã được đăng ký thành dataset.": "The mart is registered as a dataset.",
  "Dataset đã tạo nhưng chưa tải được thông tin. Chọn lại từ bộ chọn dataset phía trên.":
    "The dataset was created, but its details could not load. Select it again in the dataset picker.",
  "Chất lượng dữ liệu": "Data quality",
  "Định nghĩa quy tắc theo schema hiện tại, kiểm tra toàn bộ dữ liệu được phép và theo dõi kết quả có lịch sử. Không tự sửa dữ liệu nguồn.":
    "Define rules using the current schema, scan the authorized data, and review results over time.",
  "Đã lưu bộ quy tắc. Các lần chạy trước giữ nguyên snapshot và kết quả.":
    "Rules saved. Earlier runs retain their definitions and results.",
  "Quy tắc đã lưu": "Saved rules",
  "Đang lấy cấu hình": "Loading configuration",
  "Đang bật": "Enabled",
  "Chỉ quy tắc đã lưu được chạy": "Checks use saved rules",
  "Lần chạy mới nhất": "Latest run",
  "Chưa có lần kiểm tra": "No check runs yet",
  "Phạm vi kiểm tra": "Scope",
  "Toàn bảng": "Full table",
  "Theo quyền đọc và thời hạn thực thi":
    "Within the granted read scope and execution deadline",
  "Bộ quy tắc của dataset": "Dataset rules",
  "Thêm quy tắc": "Add a rule",
  "Lưu bộ quy tắc": "Save rules",
  "· tối đa 20 quy tắc. Các kiểm tra chỉ đọc dữ liệu và lưu số liệu tổng hợp, không lấy mẫu dòng nhạy cảm.":
    "· up to 20 rules. Checks are read-only and store only aggregate results.",
  "Bản nháp chưa lưu. Lưu bộ quy tắc trước khi chạy; thay đổi này chưa ảnh hưởng tới dữ liệu hoặc lịch sử.":
    "Unsaved draft. Save the rules before running checks.",
  "Bỏ nháp / tải lại": "Discard draft / reload",
  "Tải lại cấu hình sau xung đột": "Reload after conflict",
  "Đã tắt": "Disabled",
  "Chưa có quy tắc": "No rules",
  "Tạo quy tắc từ bảng và cột được phép của dataset hiện tại. Không có dữ liệu kiểm tra giả hoặc quy tắc mẫu được tự chèn.":
    "Create a rule from an authorized table and column in the selected dataset.",
  "Chạy trên bộ quy tắc đã lưu": "Run the saved rules",
  "Đọc toàn bảng; tối đa 15 giây mỗi kiểm tra và 120 giây mỗi lần chạy. Dữ liệu có thể thay đổi giữa các kiểm tra.":
    "Scan the full table. Each check has up to 15 seconds, and each run up to 120 seconds. Data can change between checks.",
  "Đang kiểm tra…": "Checking…",
  "Chạy kiểm tra": "Run checks",
  "Lịch sử kiểm tra": "Check history",
  "Làm mới lịch sử kiểm tra": "Refresh check history",
  "Kết quả": "Result",
  "Phiên bản": "Version",
  "Chạy kiểm tra để lưu kết quả đầu tiên cho dataset này.":
    "Run checks to save the first results for this dataset.",
  "Chưa chọn lần chạy": "Select a run",
  "Chọn lịch sử hoặc chạy bộ quy tắc đã lưu để xem số liệu thật.":
    "Choose a run from history or run the saved rules to see results.",
  "Kết quả từng quy tắc": "Rule results",
  "Quy tắc": "Rule",
  "Bảng / cột": "Table / column",
  "Dòng đã kiểm": "Rows checked",
  "Vi phạm": "Violations",
  "Không cộng số vi phạm giữa các quy tắc vì một dòng có thể vi phạm nhiều lần. Kiểm tra số dòng báo 0 hoặc 1 lần assertion vi phạm; các kiểm tra khác đếm dòng theo định nghĩa riêng.":
    "A row can fail several rules, so violation counts are separate for each rule. A row count check records one failed assertion when the count is outside the allowed range.",
  "Thêm quy tắc chất lượng": "Add a quality rule",
  "Chỉnh sửa quy tắc chất lượng": "Edit quality rule",
  "không giới hạn": "unbounded",
  "Đang kiểm tra… Đã hoàn tất": "Checking… Completed",
  "kiểm tra. Kết quả tự cập nhật; chuyển trang không hủy tác vụ trên server.":
    "checks. Results update automatically. Leaving this page keeps the server run active.",
  "Phân bố kết quả kiểm tra": "Distribution of check results",
  Đạt: "Passed",
  "Lỗi thực thi": "Execution error",
  "Khởi tạo": "Starting",
  "Chưa hoàn tất": "Incomplete",
  "Phạm vi": "Scope",
  "Toàn bộ dữ liệu được cấp quyền": "All authorized data",
  "Tính nhất quán": "Consistency",
  "Riêng từng kiểm tra (PER_CHECK)": "Per check (PER_CHECK)",
  "Mỗi kiểm tra đọc tại thời điểm riêng. Đây không phải một snapshot giao dịch chung cho cả lần chạy.":
    "Each check reads data at its own time, so the run may reflect several snapshots.",
  "Đóng chi tiết kiểm tra": "Close check details",
  "Định nghĩa lúc chạy:": "Definition at run time:",
  "Giá trị quan sát:": "Observed value:",
  "Không trùng giá trị": "Unique value",
  "Khoảng số hợp lệ": "Numeric range",
  "Danh sách giá trị cho phép": "Allowed values",
  "Số dòng trong bảng": "Table row count",
  "Tham chiếu tồn tại": "Reference exists",
  "Đếm mọi dòng có giá trị NULL trong cột.":
    "Count rows with NULL in this column.",
  "Bỏ qua NULL. Đếm số bản ghi trùng thừa, không phải tất cả thành viên trong nhóm trùng.":
    "Ignore NULL and count extra duplicate rows beyond the first occurrence.",
  "Giới hạn dưới và trên đều bao gồm giá trị biên. NULL được bỏ qua; dùng quy tắc không trống nếu cần.":
    "Both bounds are inclusive. Use the required-value rule to check NULLs.",
  "Bỏ qua NULL. So sánh theo collation của database; chữ hoa/thường có thể khác giữa các engine.":
    "Ignore NULL. Comparisons follow the database collation and can vary in case sensitivity across engines.",
  "Kiểm tra tổng số dòng của toàn bảng. Nếu ngoài khoảng, ghi một lần kiểm tra vi phạm, không phải số dòng lỗi.":
    "Count all table rows. A count outside the bounds records one failed assertion.",
  "Bỏ qua NULL. Mỗi dòng nguồn phải có giá trị tương ứng trong cột tham chiếu; bảng đích trùng không nhân số lỗi.":
    "Ignore NULL in the source. Each source value must exist in the reference column. Duplicate reference values are counted once per source row.",
  "Chọn bảng từ metadata hiện tại trước khi áp dụng.":
    "Choose a table from the current catalog before applying.",
  "Kiểm tra lại quy tắc.": "Review the rule.",
  "Mã quy tắc đã tồn tại.": "This rule ID already exists.",
  "Chọn bảng và cột hợp lệ từ metadata hiện tại.":
    "Choose a valid table and column from the current catalog.",
  "Chọn bảng và cột tham chiếu có kiểu tương thích.":
    "Choose a reference table and a column of a compatible type.",
  "Tên quy tắc": "Rule name",
  "Loại kiểm tra": "Check type",
  "Bảng cần kiểm tra": "Table to check",
  "Cột cần kiểm tra": "Column to check",
  "Chọn cột phù hợp": "Choose a compatible column",
  "Bảng này không có cột với kiểu phù hợp cho loại kiểm tra đã chọn.":
    "This table has no columns compatible with the selected check.",
  "Giới hạn dưới (bao gồm)": "Lower bound (inclusive)",
  "Số nguyên không âm; để trống nếu không giới hạn.":
    "Non-negative integer. Leave blank for no lower bound.",
  "Số thập phân, dùng dấu chấm; để trống nếu không giới hạn.":
    "Use a dot for decimals. Leave blank for no lower bound.",
  "Giới hạn dưới": "Lower bound",
  "Giới hạn trên (bao gồm)": "Upper bound (inclusive)",
  "Giới hạn trên": "Upper bound",
  "Giá trị cho phép": "Allowed values",
  "Mỗi dòng là một giá trị nguyên vẹn, tối đa 50 giá trị. Dòng trống cho phép chuỗi rỗng; không tự cắt khoảng trắng.":
    "Enter one value per line, up to 50. A blank line allows an empty string. Spaces are preserved.",
  "Bảng tham chiếu": "Reference table",
  "Cột tham chiếu": "Reference column",
  "Chọn cột tương thích": "Choose a compatible column",
  "Bật quy tắc khi chạy kiểm tra": "Enable this rule during runs",
  "Quy tắc chỉ dùng metadata đã được cấp quyền. Java kiểm tra lại kiểu dữ liệu, phạm vi bảng/cột và phiên bản trước khi lưu hoặc chạy.":
    "Rules use authorized metadata. The server checks types, table and column access, and the configuration version before saving or running.",
  "Áp dụng vào bản nháp": "Apply to draft",
  "Bảng không còn trong metadata được phép. Chọn lại bảng hoặc làm mới catalog.":
    "This table is no longer in the authorized catalog. Choose another table or refresh the catalog.",
  "Bạn có thể xem quy tắc và kết quả. Chỉ ADMIN có quyền tài nguyên được lưu quy tắc và chạy kiểm tra.":
    "You can view rules and results. Only administrators with access to the resource can save rules or run checks.",
  "Kết thúc:": "Finished:",
  "Truy vấn dataset": "Query dataset",
  "Chỉnh sửa": "Edit",
  Từ: "From",
  đến: "to",
  "(bao gồm biên)": "(inclusive)",
  RAW: "Raw data",
  STAGING: "Staging",
  WAREHOUSE: "Warehouse",
  MART: "Reporting mart",
  "Dừng chờ": "Stop waiting",
  "Đang xử lý…": "Processing…",
  "Thời gian chờ": "Elapsed time",
  "Đã hủy chờ phản hồi. Nếu máy chủ đã bắt đầu truy vấn, kết quả có thể xuất hiện trong lịch sử.":
    "Stopped waiting for a response. If the server already started the query, its result may appear in history.",
  "Hệ thống đang bận. Hãy thử lại sau vài giây. Câu hỏi hiện tại vẫn được giữ.":
    "The system is busy. Try again in a few seconds. Your question has been kept.",
  Gửi: "Send",
  "Thử lại truy vấn": "Retry query",
  "Nhập tên quy tắc.": "Enter a rule name.",
  "Nhập số thập phân dùng dấu chấm, không dùng số mũ.":
    "Enter a decimal number using a dot and no exponent.",
  "Số phải có tối đa 38 chữ số và 18 chữ số thập phân.":
    "Enter up to 38 digits, with no more than 18 after the decimal point.",
  "Số dòng phải là số nguyên không âm.":
    "The row count must be a nonnegative integer.",
  "Vượt giới hạn BIGINT.": "The value exceeds the BIGINT limit.",
  "Nhập ít nhất một giới hạn.": "Enter at least one bound.",
  "Giới hạn dưới không được lớn hơn giới hạn trên.":
    "The lower bound cannot exceed the upper bound.",
  "Các giá trị cho phép phải khác nhau.": "Allowed values must be distinct.",
  "Mã quy tắc phải duy nhất.": "Rule IDs must be unique.",
};

const stageVi: Readonly<Record<string, string>> = {
  RAW: "Raw · Dữ liệu thô",
  STAGING: "Staging · Chuẩn hóa",
  WAREHOUSE: "Warehouse · Tích hợp",
  MART: "Mart · Báo cáo",
};

export function useSprintSixCopy() {
  const { locale, t } = useLocale();
  return (value: string) =>
    locale === "en" ? (en[value] ?? t(value)) : (stageVi[value] ?? value);
}

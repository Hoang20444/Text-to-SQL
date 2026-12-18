import { useLocale } from "../app/providers";

const en: Readonly<Record<string, string>> = {
  "Tải file, xem tiến độ hoặc đăng ký nguồn từ một warehouse hiện có.":
    "Upload a file, track progress, or register a source from a connected warehouse.",
  "Lưu cách đọc dữ liệu và bốn bảng đích. Kiểm tra kết nối và quyền ghi trước khi đăng ký.":
    "Save the read configuration and four destination tables. Verify connectivity and write access before registering.",
  "Bạn cần quyền ANALYST hoặc ADMIN để nạp file vào warehouse.":
    "You need the ANALYST or ADMIN role to upload data to a warehouse.",
  "Chỉ quản trị viên được kiểm tra và nhập file SQL.":
    "Only administrators can validate and import SQL files.",
  "Quay lại nạp dữ liệu": "Back to ingestion",
  "Xem trước thao tác": "Review statements",
  "Các bước nhập SQL": "SQL import steps",
  "Tải lên": "Upload",
  "Xem trước": "Preview",
  "Xác nhận nạp": "Confirm import",
  "Không tải được warehouse của dataset vừa nạp.":
    "Could not load the warehouse for the imported dataset.",
  "Tên đích cho cột": "Destination name for column",
  "Kiểu dữ liệu cho cột": "Data type for column",
  "Cho phép giá trị rỗng cho cột": "Allow null values for column",
  "Câu lệnh": "Statements",
  "Tải lên script SQL để phân tích, xem trước kế hoạch và nhập dữ liệu đã xác thực vào warehouse. File không được thực thi trực tiếp.":
    "Upload an SQL script to preview and import validated data into a warehouse. The script is never run directly.",
  "Chọn một file .sql để kiểm tra.": "Choose a .sql file to validate.",
  "Chỉ chấp nhận tệp có phần mở rộng .sql.":
    "Use a file with a .sql extension.",
  "Kích thước file phải từ 1 byte đến 2 MiB.":
    "File size must be between 1 byte and 2 MiB.",
  "Kiểu nội dung file không được hỗ trợ.":
    "This file content type is unsupported.",
  "Chọn dialect, warehouse và schema đích.":
    "Choose a dialect, warehouse, and destination schema.",
  "Tạo kế hoạch import": "Create import plan",
  "Java phân tích và validate file trước. Chỉ kế hoạch đã xem trước mới có thể được xác nhận; SQL gốc không được gửi trực tiếp tới database.":
    "The server validates the file before showing a plan you can review and confirm.",
  "Dialect nguồn": "Source dialect",
  "Tự nhận diện": "Detect automatically",
  "Warehouse đích": "Destination warehouse",
  "Chọn warehouse": "Choose a warehouse",
  "Schema đích": "Destination schema",
  "Nhập namespace đã tạo và cấp quyền writer":
    "Enter an existing namespace with writer access",
  "File SQL (tối đa 2 MiB)": "SQL file (up to 2 MiB)",
  "Đang kiểm tra file…": "Validating file…",
  "Kiểm tra và xem trước": "Validate and preview",
  "Hủy kế hoạch": "Discard plan",
  "Lịch sử SQL Import": "SQL import history",
  "Trạng thái": "Status",
  "Thời gian tạo": "Created at",
  "Chi tiết lần import": "Import details",
  "Xác nhận thực thi kế hoạch?": "Run this import plan?",
  "câu lệnh sẽ tác động lên warehouse": "statements will affect the warehouse",
  ". Hành động này chỉ chạy những statement đã được server validate.":
    ". Only statements validated by the server are executed.",
  "Quay lại xem": "Back to preview",
  "Đang tạo lần import…": "Starting import…",
  "Xác nhận import": "Confirm import",
  "Kế hoạch đã xác thực": "Validated plan",
  "Dialect được chọn": "Selected dialect",
  "Dialect nhận diện": "Detected dialect",
  "Engine đích": "Destination engine",
  "Chế độ": "Mode",
  "Hết hạn": "Expires at",
  "Cảnh báo từ parser": "Parser warnings",
  "Có feature không được hỗ trợ; kế hoạch không thể chạy.":
    "This plan contains unsupported features and cannot run.",
  Loại: "Type",
  "Đối tượng": "Object",
  "Thao tác đã phân tích": "Parsed actions",
  "Parser đã tạo preview schema/table có cấu trúc. Server không gửi danh sách statement thô trong phản hồi này.":
    "The parser returned a structured schema and table preview. Raw statements are excluded from this response.",
  bảng: "tables",
  cột: "columns",
  "Ràng buộc": "Constraints",
  "Xem lại và xác nhận": "Review and confirm",
  "Kế hoạch đã hết hạn. Hãy validate file lại.":
    "The plan has expired. Validate the file again.",
  "Statements hoàn tất": "Completed statements",
  "Bắt đầu": "Started",
  "Hoàn tất": "Completed",
  "Các bước thực thi": "Execution steps",
  "Chưa có kết quả statement": "No statement results yet",
  "Chi tiết sẽ tự làm mới khi lần import đang chạy.":
    "Details refresh automatically while the import runs.",
  "Nạp dữ liệu vào Warehouse": "Load data into a warehouse",
  "Chọn cách nạp dữ liệu": "Choose an ingestion method",
  "Nạp file": "Upload a file",
  "Nguồn warehouse": "Warehouse source",
  "Chạy pipeline mới": "Start ingestion",
  "Cấu hình nguồn chưa tải xong.": "Source configuration is still loading.",
  "Nguồn dữ liệu đã lưu": "Registered sources",
  "Đăng ký nguồn": "Register a source",
  "Đã lưu nguồn": "Source saved",
  "Chỉ quản trị viên mới được đăng ký, sửa hoặc kiểm tra nguồn.":
    "Only administrators can register, edit, or check sources.",
  "Đang tải nguồn đã đăng ký…": "Loading registered sources…",
  "Chưa có nguồn dữ liệu đã lưu": "No registered sources",
  "Lưu cách lấy dữ liệu từ một bảng hoặc truy vấn, cùng nơi nhận dữ liệu, để dùng lại mỗi lần nạp.":
    "Save the data selection and destination for future ingestion runs.",
  Nguồn: "Source",
  "Warehouse nguồn": "Source warehouse",
  "Thao tác": "Actions",
  "Kiểm tra": "Check",
  Sửa: "Edit",
  Tắt: "Disable",
  Bật: "Enable",
  "Thêm nguồn dữ liệu": "Add a source",
  "Sửa nguồn dữ liệu": "Edit source",
  "Đang tải cấu hình nguồn…": "Loading source settings…",
  "Nguồn và đích sẵn sàng": "Source and destination are ready",
  "Kiểm tra chưa đạt": "Check failed",
  "dòng mẫu": "sample rows",
  "(đã giới hạn)": "(limited)",
  "Cột trả về:": "Returned columns:",
  "không có": "none",
  "Đích đã kiểm tra:": "Verified destinations:",
  "Không tải được tên nguồn": "Could not load source name",
  "Đang tải kết nối…": "Loading connection…",
  "Đang tải dataset…": "Loading dataset…",
  "Dữ liệu gốc": "Raw data",
  "Giữ bản sao dữ liệu vừa đọc từ nguồn.":
    "Keep a copy of the data as read from the source.",
  "Dữ liệu chuẩn hóa": "Standardized data",
  "Chứa các dòng đạt quy tắc chất lượng.":
    "Store rows that pass quality rules.",
  "Kho dữ liệu": "Data warehouse",
  "Lưu dữ liệu đã chuẩn hóa để dùng chung.":
    "Store standardized data for reuse.",
  "Dữ liệu phân tích": "Analytics data",
  "Bảng cuối được dùng để phân tích trong dataset đích.":
    "The final table serves the destination dataset.",
  "Chọn kết nối và dataset nguồn.": "Choose a source connection and dataset.",
  "Chọn nguồn, xem trước dữ liệu và chọn nơi nhận trước khi tiếp tục.":
    "Choose the source, preview the data, and select a destination before continuing.",
  "Đặt tên nguồn trước khi tiếp tục.": "Enter a source name before continuing.",
  "Chọn đủ bốn bảng nhận dữ liệu.":
    "Choose a destination table for each of the four stages.",
  "Mỗi bước cần một bảng riêng. Hãy chọn bốn bảng đích khác nhau.":
    "Choose four different destination tables. Each stage needs its own table.",
  "Kiểm tra lại cấu hình.": "Review the settings.",
  "Bạn muốn lấy dữ liệu nào?": "Which data would you like to read?",
  "Dữ liệu sẽ được đưa tới đâu?": "Where should the data go?",
  "Xem lại trước khi lưu": "Review before saving",
  "Các bước đăng ký nguồn": "Source registration steps",
  "Chọn dữ liệu": "Choose data",
  "Chọn nơi nhận": "Choose a destination",
  "Kiểm tra và lưu": "Verify and save",
  "Đang tải nguồn đã lưu…": "Loading the registered source…",
  "Chọn bảng từ một kết nối có sẵn. Ứng dụng sẽ đọc thử dữ liệu và tự nhận diện các cột; bạn không cần nhập từng cột hay viết SQL.":
    "Choose a table from an existing connection. The application previews the data and discovers the columns automatically.",
  "Kết nối nguồn": "Source connection",
  "Dataset nguồn": "Source dataset",
  "Dataset giới hạn những bảng được phép đọc. Chưa có kết nối?":
    "A dataset controls which tables you can read. Need a connection?",
  "Thêm kết nối warehouse": "Add a warehouse connection",
  "trước khi đăng ký nguồn.": "before registering the source.",
  "Cách chọn dữ liệu nguồn": "How to select source data",
  "Chọn bảng có sẵn": "Choose an existing table",
  "Dùng SQL nâng cao": "Use advanced SQL",
  "Bảng cần lấy dữ liệu": "Source table",
  "Chọn cột cần lấy (": "Select columns (",
  "Chọn tối đa 100 cột cho mỗi nguồn.": "Choose up to 100 columns per source.",
  "SELECT nguồn": "Source SELECT",
  "Dùng khi cần lọc, tổng hợp hoặc ghép bảng. Chỉ cho phép đọc các bảng trong dataset nguồn.":
    "Use this to filter, aggregate, or join authorized tables in the source dataset.",
  "Đọc thử tối đa 20 dòng, không thay đổi dữ liệu nguồn. Sau đó bạn sẽ chọn nơi nhận và kiểm tra trước khi lưu.":
    "Preview up to 20 rows without modifying the source. Then select and verify the destination before saving.",
  "SELECT đã kiểm tra": "Validated SELECT",
  "cột ·": "columns ·",
  "dòng xem trước": "preview rows",
  "· nguồn còn dữ liệu": "· more source rows available",
  "Xem dữ liệu và các cột đã nhận diện": "View data and detected columns",
  "Tên nguồn": "Source name",
  "Đặt tên dễ nhận biết để chọn lại mỗi lần nạp dữ liệu.":
    "Use a descriptive name so you can find this source again.",
  "Nhập tên mô tả nguồn dữ liệu": "Enter a descriptive source name",
  "Kết nối đích": "Destination connection",
  "Dataset đích": "Destination dataset",
  "Luồng này ghi vào bốn bảng đã được chuẩn bị sẵn. Mỗi bảng cần cùng tên và kiểu cột với dữ liệu nguồn, được tài khoản nạp cấp quyền ghi. Ứng dụng sẽ kiểm tra trước khi lưu.":
    "This workflow writes to four existing tables. Each must have column names and types matching the source, and the ingestion account must have write access. The application verifies these before saving.",
  "Chưa có bảng đích? Nhờ quản trị viên chuẩn bị bảng và quyền ghi. Nếu muốn tạo bảng mới từ file, dùng tab":
    "Missing destination tables? Ask an administrator to prepare the tables and grant write access. To create tables from a new file, use",
  "Tùy chọn nâng cao: chất lượng dữ liệu và giới hạn":
    "Advanced options: quality and limits",
  "Cột và kiểu dữ liệu được nhận diện tự động. Các quy tắc dưới đây áp dụng khi kiểm tra và nạp.":
    "Columns and types are detected automatically. The rules below apply during validation and ingestion.",
  "Không được trống": "Required value",
  "Không giới hạn thêm": "No further limit",
  "Số dòng tối đa mỗi lần nạp": "Maximum rows per run",
  "Thời gian chờ tối đa (giây)": "Maximum wait time (seconds)",
  "Dung lượng tối đa (byte)": "Maximum size (bytes)",
  "Lưu nguồn chỉ lưu cấu hình, chưa chuyển dữ liệu. Sau khi lưu, chọn nguồn này rồi bấm":
    "Saving a source stores its configuration. To load data, select this source and click",
  "để bắt đầu nạp.": "to begin the run.",
  "Lấy từ": "Read from",
  "Đưa tới": "Write to",
  "Các cột": "Columns",
  "Chưa chọn": "Not selected",
  "Xem SELECT sẽ được thực thi": "View the SELECT that will run",
  "Nguồn và bốn bảng đích đã kiểm tra thành công.":
    "Source and all four destination tables passed validation.",
  "dòng đã kiểm tra ·": "rows checked ·",
  "cột khớp. Có thể lưu cấu hình.": "matching columns. Ready to save.",
  "Đang kiểm tra nguồn và đích…": "Checking source and destination…",
  "Kiểm tra lại": "Check again",
  "Kiểm tra nguồn và bảng đích": "Check source and destination tables",
  Bước: "Step",
  "Quay lại": "Back",
  "Đang đọc dữ liệu…": "Reading data…",
  "Xem trước và tiếp tục": "Preview and continue",
  "Xem lại cấu hình": "Review configuration",
  "Đang lưu…": "Saving…",
  "Lưu nguồn dữ liệu": "Save source",
  "Bảng chưa có dòng dữ liệu; các cột được đọc từ metadata thật.":
    "No rows were found. The columns came from live metadata.",
  "Hãy phân tích file trước.": "Analyze the file first.",
  "Kế hoạch nạp dữ liệu chưa được xác thực.":
    "The ingestion plan has not been validated.",
  "Kế hoạch đã hết hạn. Hãy xác thực lại file và mapping.":
    "The plan expired. Validate the file and mapping again.",
  "Định dạng file chưa được hỗ trợ.": "This file format is unsupported.",
  "File vượt giới hạn 25 MiB.": "The file exceeds 25 MiB.",
  "Nạp file dữ liệu": "Load a data file",
  "Tối đa 25 MiB · 100.000 dòng · 200 cột":
    "Up to 25 MiB · 100,000 rows · 200 columns",
  "Các bước nạp file": "File ingestion steps",
  "Tải file và phân tích": "Upload and analyze",
  "Chỉnh mapping và đích": "Map columns and choose a destination",
  "Xác nhận kế hoạch": "Confirm plan",
  "Theo dõi pipeline": "Track progress",
  "Chọn file dữ liệu": "Choose a data file",
  "Đang phân tích file…": "Analyzing file…",
  "Kéo file vào đây hoặc chọn file": "Drop a file here or choose one",
  "Chọn file": "Choose a file",
  "Hủy phân tích file": "Cancel analysis",
  Hủy: "Cancel",
  dòng: "rows",
  "Đặt lại": "Reset",
  "Trang tính": "Worksheet",
  "Dấu phân cách": "Delimiter",
  "Tự phát hiện": "Detect automatically",
  "Dấu phẩy (,)": "Comma (,)",
  "Chấm phẩy (;)": "Semicolon (;)",
  "Gạch đứng (|)": "Pipe (|)",
  "dòng ·": "rows ·",
  "Ánh xạ cột được phát hiện": "Detected column mapping",
  "Hệ thống nhận diện toàn bộ cột và kiểu dữ liệu. Có thể chỉnh tên, kiểu hoặc nullable trước khi kiểm tra kế hoạch.":
    "Review the detected columns and types. You can edit names, types, and whether values can be null before validating.",
  "Cột trong file": "Source column",
  "Tên cột đích": "Destination column name",
  "Kiểu dữ liệu": "Data type",
  "Cho phép rỗng": "Allow null",
  "Xem trước 20 dòng": "Preview up to 20 rows",
  "Dữ liệu file xem trước": "File preview",
  "Không có dòng xem trước": "No preview rows",
  "Kiểm tra file hoặc chọn một trang tính khác.":
    "Check the file or select another worksheet.",
  "Đích và dataset": "Destination and dataset",
  "Đang kiểm tra quyền tạo bảng…": "Checking table creation rights…",
  "Chọn namespace được phép ghi": "Select a writable namespace",
  "Bảng đích": "Destination table",
  "Tên dataset": "Dataset name",
  "Warehouse này chưa có namespace mà tài khoản writer được phép tạo bảng.":
    "The writer for this warehouse cannot create tables in any namespace.",
  "Đang xác thực…": "Validating…",
  "Kiểm tra và tạo kế hoạch": "Validate and create plan",
  "Chọn warehouse đang hoạt động và cần quyền Operator.":
    "Select an active warehouse. This action requires the OPERATOR role.",
  "Kế hoạch được đóng dấu bằng digest. Mọi thay đổi file, mapping hoặc đích sẽ yêu cầu xác thực lại.":
    "The server records a digest for this plan. Validate again whenever the file, mapping, or destination changes.",
  Đích: "Destination",
  "Số dòng": "Row count",
  "Đang bắt đầu…": "Starting…",
  "Xác nhận và nạp dữ liệu": "Confirm and load data",
  "Tiến độ nạp dữ liệu": "Ingestion progress",
  "Đang tải tiến độ…": "Loading progress…",
  "Lịch sử nạp file": "File ingestion history",
  "Đang tải lịch sử…": "Loading history…",
  "Chưa có lần nạp file": "No file ingestion runs",
  "Các lần nạp file đã xác nhận sẽ xuất hiện tại đây.":
    "Confirmed file loads appear here.",
  "Dataset đã đăng ký.": "Dataset registered.",
  "Đặt câu hỏi": "Ask a question",
  "Đã nạp": "Loaded",
  "Pipeline hoàn tất một phần. Hãy xem lỗi chi tiết trước khi tiếp tục.":
    "The pipeline completed only in part. Review the error details before continuing.",
  "Các bảng được tạo": "Created tables",
  "Đang hủy…": "Canceling…",
  "Hủy lần nạp": "Cancel load",
  "Kết quả": "Result",
  "Nhập file SQL": "Import SQL file",
};

export function useSprint5Copy() {
  const { locale, t } = useLocale();
  return (source: string) =>
    locale === "en" ? (en[source] ?? t(source)) : source;
}

const statusLabels: Readonly<Record<string, readonly [string, string]>> = {
  ACTIVE: ["Hoạt động", "Active"],
  DISABLED: ["Đã tắt", "Disabled"],
  VALIDATED: ["Đã xác thực", "Validated"],
  EXPIRED: ["Hết hạn", "Expired"],
  PENDING: ["Đang chờ", "Pending"],
  RUNNING: ["Đang chạy", "Running"],
  SUCCESS: ["Thành công", "Succeeded"],
  FAILED: ["Thất bại", "Failed"],
  PARTIAL: ["Hoàn tất một phần", "Partially completed"],
  CANCELLED: ["Đã hủy", "Cancelled"],
  SKIPPED: ["Đã bỏ qua", "Skipped"],
  ROLLED_BACK: ["Đã hoàn tác", "Rolled back"],
};

export function useSprint5Status() {
  const { locale } = useLocale();
  return (status: string) =>
    statusLabels[status]?.[locale === "en" ? 1 : 0] ?? status;
}

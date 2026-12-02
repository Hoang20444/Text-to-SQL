# Báo cáo tháng và diễn giải kết quả

## Cách dùng

Trong **Truy vấn**, nhập “Báo cáo doanh thu tháng này” hoặc mở **Báo cáo tháng**. Cụm có dấu, không dấu và cách viết “danh thu” đều được nhận diện. Nếu một tên hoặc đồng nghĩa duy nhất khớp câu hỏi, form điền trước metric của dataset đó. Kiểm tra công thức, chiều thời gian, tháng và các phần sẽ chạy. Khi có nhiều metric hoặc chiều tương thích, người dùng tự chọn phương án. Điều kiện về đơn hoàn tất, đơn huỷ, chiết khấu và định nghĩa gộp/thuần đến từ công thức đã lưu. Các quy tắc mô tả có thể hỗ trợ đọc công thức. Muốn áp dụng điều kiện mới từ câu hỏi, cần đưa điều kiện đó vào định nghĩa nghiệp vụ trước khi chạy.

Tháng mặc định là tháng lịch hiện tại theo múi giờ dataset. Có thể chọn tháng lịch khác trong form. Ví dụ, dữ liệu Chinook dùng để kiểm thử có dữ liệu tháng 1/2025. Chọn tháng đó để xem doanh thu, xếp hạng quốc gia và diễn biến theo ngày. Dataset chưa khai báo AOV, chiết khấu hoặc hoàn trả sẽ không có các chỉ số tương ứng cho đến khi có metric hợp lệ.

## Một câu hỏi trở thành những truy vấn nào

| Phần | Cách lấy dữ liệu |
| --- | --- |
| Tổng quan | Một câu cho chỉ số chính và một câu riêng cho từng chỉ số bổ sung đã xác nhận, ví dụ số đơn và AOV theo công thức của dataset. |
| Phân rã | Một câu cho mỗi chiều đã chọn. Nhóm theo chiều đó, xếp hạng theo chỉ số chính rồi theo khóa nhóm để ổn định thứ tự khi đồng hạng. Nhóm thiếu giá trị chiều được giữ lại nếu chiều nối qua bảng tra cứu. |
| Diễn biến | Một câu cho chỉ số chính, gom nhóm theo ngày của chiều thời gian đã xác nhận. Ngày không có số liệu được để trống. |
| Điều chỉnh | Một câu riêng cho mỗi metric điều chỉnh. Metric có thể ở bảng giao dịch hoàn trả riêng nếu mô hình có đường nối nhiều-một an toàn tới chiều ngày chung. |

Mọi câu dùng cùng khoảng nửa mở `[đầu tháng, đầu tháng sau)`. PostgreSQL, MySQL và SQL Server dùng literal ngày và giới hạn dòng theo phương ngữ tương ứng. Trường hợp dùng ngày khác để tính hoàn trả cần định nghĩa rõ trong mô hình, vì một lần chạy báo cáo dùng chung một chiều thời gian. Các cột thời điểm có offset hoặc bị driver chuyển theo múi giờ phiên cần được chuẩn hóa về ngày hoặc giờ địa phương trước.

## Từ form đến snapshot

1. [React](../../frontend/src/pages/ReportPage.tsx) đọc semantic model đang active, đưa công thức và phiên bản lên form, rồi gửi lựa chọn đã xác nhận. Câu hỏi được lưu để nhận diện báo cáo và điều hướng. Luồng báo cáo tháng dùng Java semantic compiler và có thể chạy khi Ollama hoặc provider online tắt.
2. [MonthlyReportService](../../backend/src/main/java/dev/nla/query/MonthlyReportService.java) kiểm tra phiên bản, bảng/cột, quyền truy cập warehouse và xây toàn bộ kế hoạch trước khi chạy. Mỗi câu khóa vào grain của đúng một metric. [SemanticCompiler](../../backend/src/main/java/dev/nla/query/SemanticCompiler.java) chỉ đi từ grain qua các quan hệ nhiều-một hoặc một-một. [RelationshipCardinality](../../backend/src/main/java/dev/nla/registry/RelationshipCardinality.java) kiểm lại tính duy nhất của phía “một” trên dữ liệu hiện tại. Tách doanh thu và hoàn trả thành hai câu tránh cộng lại số tiền đơn hàng khi một đơn có nhiều khoản hoàn trả.
3. [QueryService](../../backend/src/main/java/dev/nla/query/QueryService.java) kiểm tra AST và allowlist bảng, dùng tài khoản đọc, giới hạn thời gian, byte và dòng. Một báo cáo dùng một suất admission và cùng ngân sách 60 giây cho kế hoạch và các câu. Mỗi câu lấy tối đa 100 dòng trong giới hạn cấu hình hệ thống. Có thêm một dòng kiểm tra để báo snapshot bị cắt. Câu phân rã giữ `ORDER BY` và giới hạn dòng tại cùng cấp SELECT.
4. Một báo cáo có thể `PARTIAL` nếu một câu dừng và các câu khác có kết quả. `SUCCESS` phản ánh thực thi, kể cả khi tháng được chọn không có dữ liệu. Mỗi câu dùng giao dịch đọc riêng, nên các cập nhật warehouse đồng thời có thể làm những phần đọc ở thời điểm khác nhau. Metadata báo cáo lưu định nghĩa và các Query ID. GET mở lại snapshot theo Query ID trong 24 giờ, không chạy lại warehouse.
5. Trong **Chi tiết SQL**, mở từng mục để xem công thức, nguồn, phiên bản, trạng thái và câu `executedSql`. Đây là câu thực sự chuyển cho JDBC, có `LIMIT`, `TOP` hoặc `OFFSET … FETCH` nếu adapter đã thêm. `candidateSql` là đầu ra của compiler trước cổng kiểm tra. `generatedSql` trên Query là câu đã qua cổng kiểm tra trước khi adapter áp giới hạn. Nếu câu thất bại, màn hiển thị trạng thái và SQL đề xuất nếu có. Có thể mở từng Query gốc để đối chiếu bảng kết quả.

## Từ kết quả tới biểu đồ và nhận xét

[Chart selection và diễn giải](../../frontend/src/lib/reportInsights.ts) đọc schema kết quả, kiểu số và số dòng thực, sau đó chọn KPI cho giá trị đơn, thanh ngang xếp hạng cho nhóm, đường theo trục lịch cho chuỗi thời gian, bảng khi dữ liệu không đủ cấu trúc. Mỗi điểm xuất phát từ một dòng kết quả. Ngày không có dòng được chừa khoảng trống trên đường, còn ngày quan sát độc lập có dấu chấm. [Visualization](../../frontend/src/components/Visualization.tsx) dùng Recharts cho trục, tooltip và tương tác bàn phím. So sánh hạng mục đặt mốc 0 và định dạng theo locale trình duyệt. Tab bảng cho phép đối chiếu giá trị gốc. [UK Analysis Function](https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-charts/), [Observable Plot](https://observablehq.com/plot/marks/bar), [Recharts accessibility](https://github.com/recharts/recharts/blob/main/storybook/stories/API/Accessibility.mdx).

**Đọc nhanh** tính từ snapshot. Với phân rã, chỉ ra nhóm cao nhất và xử lý đồng hạng. Với chuỗi ngày, so sánh ngày quan sát đầu và cuối. Khi có ít nhất bảy ngày liên tiếp, snapshot đầy đủ và MAD lớn hơn 0, modified z-score theo median và MAD có thể gắn cờ một quan sát có độ lệch tuyệt đối trên 3,5. Dấu hiệu này giúp chọn điểm để xem lại. Có thể mở cách tính và câu hỏi đào sâu theo đúng tháng đã phân tích. Kết quả bị cắt sẽ ghi rõ phạm vi nhận xét. Biểu đồ tỷ trọng ở màn truy vấn thường vẫn dùng kiểm tra cấu trúc của chart. Báo cáo metric giữ phân rã theo giá trị tuyệt đối vì mô hình hiện chưa khai báo tính cộng được của metric. [NIST EDA Handbook](https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm).

## Nguồn tái sử dụng và phần phát triển trong đợt này

Hoàng vẫn dùng **Wren Engine** (`Canner/wren-engine`) ở luồng planner Python. [Planner](../../ai-service/semantic_planner.py) gọi gói Python đã đưa vào [ai-service/wren](../../ai-service/wren/) và wheel `wren-core-py==0.4.0` để chuyển mô hình logic sang SQL vật lý khi caller yêu cầu lập kế hoạch. Đợt này mở rộng đường chạy SQL có cấu trúc bằng Java compiler hiện có. Nhận diện kế hoạch báo cáo, biên khoảng lịch, chạy riêng theo grain, lưu dấu vết và diễn giải từ kết quả là phần triển khai trong repo Hoàng. [Contract Semantic Planner](semantic-planner.md), [Wren Engine](https://github.com/Canner/wren-engine).

**MCP Toolbox for Databases** (`googleapis/mcp-toolbox`) được tái sử dụng ở repo Hoàng dưới dạng các đoạn SQL catalog đã điều chỉnh để đọc mô tả bảng/cột. [NativeMetadataDescriptions](../../backend/src/main/java/dev/nla/warehouse/NativeMetadataDescriptions.java) gọi các truy vấn đó qua JDBC. Báo cáo dùng hạ tầng metadata của Warehouse và JDBC executor của Hoàng. Chi tiết attribution và giấy phép nằm trong [NOTICE](../../backend/src/main/resources/META-INF/licenses/data-tool-runtime/NOTICE.md). [MCP Toolbox for Databases](https://github.com/googleapis/mcp-toolbox).

## Hợp đồng React ↔ Java

`POST /api/v1/datasets/{datasetId}/reports/monthly` trả `201` với báo cáo terminal. Cần vai trò ANALYST hoặc ADMIN và quyền warehouse.

```json
{
  "question": "Báo cáo doanh thu tháng này",
  "metric": "total_sales",
  "timeDimension": "invoice_date",
  "overviewMetrics": ["invoice_count"],
  "breakdowns": ["billing_country"],
  "adjustmentMetrics": [],
  "schemaVersion": "phiên-bản-schema-đang-active",
  "semanticVersion": "phiên-bản-ngữ-nghĩa-đang-active",
  "referenceDate": "2025-01-01"
}
```

`referenceDate` là ngày tùy chọn nằm trong tháng cần báo cáo. Ba danh sách có tối đa 3 chỉ số bổ sung, 4 chiều phân rã và 3 chỉ số điều chỉnh. Cùng một metric không xuất hiện trong hai mục. Java chỉ nhận tên trong mô hình và không chấp nhận SQL người dùng tạo ở endpoint này.

Báo cáo trả `reportId`, `createdAt`, `status`, `datasetId`, `question`, `metric`, `metrics` (tên, mô tả, công thức, đơn vị), `timeDimension`, `timezone`, `period` (`startInclusive`, `endExclusive`), `schemaVersion`, `semanticVersion`, `timeBasis=DATASET_LOCAL_CALENDAR`, `consistency=PER_QUERY` và `sections`. Mỗi section có `id`, `kind`, `metricNames`, `dimension`, `dimensionLabel`, `queries` theo [Query](domain.md) và `errors[]` dùng [error envelope](errors.md) cho câu dừng trước khi có Query ID.

`GET /api/v1/datasets/{datasetId}/reports/monthly/{reportId}` yêu cầu quyền kho hiện hành và người tạo hoặc ADMIN. Thay đổi phiên bản giữa preview và submit trả `409 REPORT_VERSION_CHANGED`. Cột ngày chưa được chuẩn hóa trả `400 REPORT_TIME_TYPE_UNSUPPORTED`. Snapshot quá 24 giờ trả `410 RESULT_EXPIRED`.

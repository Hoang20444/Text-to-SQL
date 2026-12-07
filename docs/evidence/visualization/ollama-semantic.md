# Kiểm chứng truy vấn phân tích với semantic layer và Ollama

Hai lượt cuối dùng cùng sáu câu hỏi có trong bộ kiểm, ứng dụng thật trên PostgreSQL Chinook và Ollama local 0.40.6 với `qwen3:4b`. Tài khoản đăng nhập qua OIDC, Java thực thi với tài khoản đọc của dataset. Ngân sách suy luận giữ 35 giây. Mỗi lượt chạy tuần tự và giữ cả ca lỗi trong nhật ký. Lượt nghiêm ngặt cuối có **6/6 snapshot khớp SQL và 6/6 biểu đồ khớp trên Chrome**.

| Kiểu | Dòng đối chứng | Nội dung kiểm trên trình duyệt | Thời gian API lượt cuối |
| --- | ---: | --- | ---: |
| [Pareto](ollama-semantic/pareto.png) | 24 | Doanh thu từng thể loại và phần trăm lũy kế | 12,66 s |
| [Cột kết hợp đường](ollama-semantic/combo.png) | 12 | Tổng tháng và tổng lũy kế trên cùng 12 kỳ | 4,21 s |
| [Cột chồng](ollama-semantic/stacked-bar.png) | 15 | Năm kiểu số, 5 kỳ × 3 quốc gia, tổng từng nhóm | 9,85 s |
| [Bong bóng](ollama-semantic/bubble.png) | 25 | Hai tọa độ, số bản nhạc điều khiển kích thước, vùng zoom giữ điểm gốc | 8,44 s |
| [Phễu](ollama-semantic/funnel.png) | 4 | Đủ bốn ngưỡng, giữ ngưỡng có số lượt bằng 0, đúng tỷ lệ trên tập gốc | 9,00 s |
| [Bump](ollama-semantic/bump.png) | 15 | Cùng ba quốc gia, 5 năm và hạng tính riêng mỗi kỳ | 3,90 s |

Lượt đầu đợt này khớp 3/6, trung vị API 31,93 giây với ba ca hết hạn. Lượt cuối khớp 6/6, trung vị 8,72 giây. Trung vị gồm cả thực thi Java và độ trễ của các ca thất bại; đây là kết quả quan sát trong những lượt nối tiếp trên một máy. Hồi quy trước đợt này ghi nhận 3/6 với cùng bộ câu. Xem cả các lượt mà Java chặn hàm, model trả thiếu cột hoặc SQL làm sai grain. [Các lượt đo](ollama-semantic/rounds.json) · [Câu hỏi, SQL đối chứng, alias và số liệu](ollama-semantic/runs.json) · [Kết quả Chrome](ollama-semantic/browser.json) · [Đợt đo trước](ollama-complex.md).

## Cách pipeline xử lý

1. Java đọc danh mục được cấp quyền và gửi ảnh chụp metadata cho Python. Chỉ mục dùng tên, mô tả, đồng nghĩa và grain thật để chọn bảng. Khi lập kế hoạch theo metric và chiều đã duyệt, BusinessCompiler xác thực CASE và chỉ duyệt quan hệ một lần theo bảng gốc. Hai đường ngắn bằng nhau vẫn cần người dùng làm rõ.
2. Nhận dạng yêu cầu biểu đồ và alias nêu rõ. Với Combo, Bump và phễu phù hợp, Ollama sinh SQL, độ tin cậy và tên định nghĩa semantic đã dùng. Ứng dụng tự dựng metadata hiển thị. Các ca còn lại tiếp tục dùng prompt đầy đủ.
3. Kiểm cú pháp, nguồn, alias và grain. Sửa cục bộ khi chứng minh được phép biến đổi, ví dụ truyền thêm một cột đã có qua CTE chạy cửa sổ, chuẩn hóa khóa năm theo yêu cầu hoặc giới hạn bước ở SELECT chỉ chiếu kết quả phễu. Lỗi cú pháp hoặc sai điều kiện có thể yêu cầu đúng một lần sửa trong cùng ngân sách. Lỗi tham chiếu bảng ngoài quyền dừng ngay.
4. Java vẫn quyết định kiểm duyệt và thực thi. Trình duyệt ánh xạ kiểu biểu đồ vào cột của snapshot thực tế. Ca bong bóng vẫn được Java gắn nhãn gợi ý dạng bảng trong lượt đo. Browser chọn bong bóng theo ý định tường minh, rồi kiểm các cột đúng kiểu. Phễu yêu cầu người dùng xác nhận cùng tập đối tượng. Thao tác này không đổi SQL.
5. Bộ nghiệm thu truy vấn đối chứng độc lập bằng SQL chỉ đọc, tải đủ các trang, yêu cầu đúng tập alias, kiểu kỳ phù hợp và toàn bộ giá trị. Chrome phải kiểm đủ sáu ca duy nhất, mở đúng kiểu mặc định và so các giá trị ECharts với đối chứng. Gallery riêng xác nhận 22/22 loại biểu đồ có tooltip khi rê chuột trên snapshot SQL thật.

[Mã dựng yêu cầu Ollama](../../../ai-service/app.py) · [Ràng buộc kiểu đồ thị](../../../ai-service/chart_intent.py) · [Ánh xạ frontend](../../../frontend/src/lib/chartCatalogue.ts) · [Ollama Structured Outputs](https://docs.ollama.com/capabilities/structured-outputs).

## Đối chiếu theo các bài toán

- **Phân tích nhiều bước.** Báo cáo tháng chạy các câu KPI, chuỗi ngày, phân rã và điều chỉnh theo mô hình. Câu hỏi vì sao KPI giảm mở báo cáo và cho chạy tháng trước. Phần đóng góp chỉ hiện khi tổng chi tiết khớp KPI cả hai kỳ. CTE của Combo giữ một dòng cho mỗi tháng trước khi tính lũy kế. Hai luồng đã kiểm chứng có phạm vi riêng.
- **Diễn giải kết quả.** Đọc chênh lệch và nhóm tăng giảm từ số liệu thật. Dashboard hiện có tiêu chí phát hiện ngày bất thường dựa trên MAD. Điều tra tháng ghi nhận biến động quan sát được. Chứng minh quan hệ nhân quả hoặc tác động của khuyến mại, hủy và hoàn tiền cần dữ liệu nghiệp vụ tương ứng.
- **Sửa SQL và tải kho.** Đã kiểm sửa cú pháp trước khi thực thi, sửa lệch alias và grain trong phạm vi nhận dạng được. Giới hạn dòng, byte, thời gian và quyền gọi warehouse thuộc Java. Bộ nghiệm thu chưa đánh giá tự chạy lại sau kết quả rỗng, phát hiện full scan, gợi ý index, phân quyền từng dòng hoặc che PII theo người dùng.
- **Quản trị định nghĩa.** Chuẩn hóa KPI trên mô hình đã duyệt, gồm tổng có điều kiện như loại giao dịch không hợp lệ hoặc trừ chiết khấu. Kho ví dụ SQL và tư liệu catalog vẫn theo quy trình hiện hành. Chưa triển khai tự cập nhật mô tả bảng, cột từ lịch sử trong đợt này.
- **Tích hợp công cụ và cảnh báo.** Slack, Teams, Zalo, CRM và lịch cảnh báo chủ động nằm ngoài bộ hạng mục đã kiểm chứng ở đây.

[Quy trình báo cáo tháng và ảnh đối chiếu](../../contracts/monthly-report.md#đối-chiếu-khi-chỉ-số-biến-động).

## Nguồn thư viện

**Wren Engine** (`Canner/wren-engine`) cung cấp planner native qua `wren-core-py==0.4.0` và SDK Python trong `ai-service/wren/`. Caller riêng ở `semantic_planner.py` gọi `WrenEngine.plan_for_dataset` để biên dịch, kiểm tra liên kết cột và trả lineage. Phần kiểm bản nháp của `semantic_assist.py` gọi BusinessCompiler của repo. Đợt này mở rộng compiler đó để xử lý CASE, tái sử dụng cây công thức và giới hạn chi phí dò đường nối. Ca KPI có điều kiện đi qua API nội bộ và Wren rồi đối chiếu độc lập trên 24 quốc gia ở cả ba engine. Luồng câu hỏi tự do trong ma trận sáu ca đi qua SQL guard Java hiện hành. [Planner](../../../ai-service/semantic_planner.py) · [BusinessCompiler](../../../ai-service/wren/nla_business.py) · [Wren Engine](https://github.com/Canner/wren-engine).

**MCP Toolbox for Databases** (`googleapis/mcp-toolbox`) cung cấp các câu đọc metadata native đã được điều chỉnh và gọi từ JDBC trong bản Hoàng. Nguồn này hỗ trợ catalog và ngữ cảnh. JDBC ứng dụng vẫn thực thi truy vấn, còn Ollama và ECharts xử lý hai công đoạn riêng. [Caller JDBC](../../../backend/src/main/java/dev/nla/warehouse/NativeMetadataDescriptions.java) · [NOTICE](../../../backend/src/main/resources/META-INF/licenses/data-tool-runtime/NOTICE.md) · [MCP Toolbox for Databases](https://github.com/googleapis/mcp-toolbox).

## Chạy lại

Dùng PostgreSQL Chinook, Java, Python, Vite, OIDC và profile Ollama `qwen3:4b` đã bật. Nhập mật khẩu QA qua biến môi trường `CHART_QA_PASSWORD`. Nếu Playwright nằm ngoài repo, đặt đường dẫn package qua `CHART_QA_PLAYWRIGHT`. Không đưa thông tin đăng nhập vào Git.

```sh
node docs/evidence/visualization/complex-ollama.cjs .local/complex-ollama.json
node docs/evidence/visualization/capture-complex.cjs \
  .local/complex-ollama.json .local/complex-ollama-captures
```

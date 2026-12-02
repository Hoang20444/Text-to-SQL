# Biểu đồ phân tích từ kết quả truy vấn

Trong **Kết quả truy vấn → Biểu đồ → Chọn kiểu biểu đồ**, người dùng chọn kiểu và gán cột. Giao diện lấy danh sách cột, đơn vị và dòng từ snapshot của truy vấn hiện tại. Nếu câu hỏi nêu rõ một kiểu, màn Biểu đồ mở cấu hình của kiểu đó và chỉ tự chọn cột khi xác định được. Có thể thay đổi kiểu biểu đồ mà không chạy lại SQL hoặc model. Java có thể đề xuất biểu đồ từ metadata kết quả. Frontend kiểm tiếp điều kiện liên quan đến giá trị, cấu trúc nhóm và phần dữ liệu tải được trước khi vẽ.

## Level 1

| Biểu đồ | Kết quả truy vấn cần có |
| --- | --- |
| Cột | Nhãn hạng mục và cột số |
| Đường | Cột ngày/giờ và một hoặc nhiều chỉ số |
| Hình tròn | Nhóm loại trừ nhau, chỉ số không âm, snapshot đủ |
| Vành khuyên | Cùng điều kiện hình tròn, tổng hiển thị ở giữa |
| Diện tích | Cột ngày/giờ và một hoặc nhiều chỉ số cùng đơn vị |
| KPI | Một dòng tổng hợp, mỗi thẻ đọc trực tiếp một cột số |

## Level 2

| Biểu đồ | Kết quả truy vấn cần có |
| --- | --- |
| Cột theo nhóm | Hạng mục và nhiều chuỗi cùng đơn vị, hoặc hạng mục, nhóm và một chỉ số |
| Cột chồng | Dạng dữ liệu như cột nhóm, mỗi phần phải có ý nghĩa cộng được |
| Phân tán | Hai đại lượng số đo trên cùng một quan sát |
| Histogram | Một cột số, mỗi dòng là một quan sát |
| Ma trận nhiệt | Hai chiều và một đại lượng số, mỗi ô có một giá trị |
| Bong bóng | Cột X, Y và cột kích thước không âm |
| Cột kết hợp đường | Hạng mục/kỳ và hai chỉ số, với trục riêng khi đơn vị khác |
| Bản đồ cây | Chỉ số quy mô không âm, hạng mục và có thể có nhóm cha |

Dữ liệu dài của biểu đồ nhóm/chồng được chuyển thành chuỗi hiển thị từ một phép đo chung. Một cặp hạng mục và nhóm xuất hiện lặp phải được tổng hợp hoặc phân loại lại trong truy vấn, và ô thiếu được giữ trống. Tham khảo cách trình bày theo từng dấu đồ họa trong [Recharts](https://recharts.github.io/en-US/examples/) và [Observable Plot](https://observablehq.com/plot/features/marks).

## Level 3

| Biểu đồ | Kết quả truy vấn cần có |
| --- | --- |
| Thác nước | Các bước có thứ tự rõ và mức tăng/giảm có dấu |
| Pareto | Mỗi nhóm một số không âm, đủ nhóm để tính phần trăm lũy kế và mốc 80% |
| Hộp phân phối | Nhiều quan sát thô trên mỗi nhóm để tính tứ phân vị, IQR và điểm ngoài râu |
| Phễu | Tên bước, thứ tự tường minh và số còn lại không tăng qua các bước |
| Bump | Cột thời gian, thực thể và giá trị, cùng tập thực thể trong các kỳ để so sánh hạng |
| Nến | Bốn cột OHLC và một mốc thời gian cho mỗi nến |
| Bất thường | Chuỗi ngày đủ liên tiếp, median và MAD xác định được |
| Lịch nhiệt | Mỗi ngày có tối đa một giá trị, ô trống phân biệt với giá trị 0 |

SQL có thể dùng `WITH`, `CASE`, `HAVING`, `LAG`, `RANK` và hàm cửa sổ khi câu hỏi cần chuẩn bị số liệu. Ví dụ, mức thay đổi tháng này trong waterfall có thể là hiệu giữa giá trị tháng này và `LAG` qua cùng một nhóm. Với hộp phân phối, giao diện tính tứ phân vị từ các quan sát đã tải. Nhiều phép dựng biểu đồ chọn kiểu tổng hợp hoặc thứ tự dựa trên cột rõ nghĩa, nên một truy vấn trả đúng grain hữu ích hơn việc ép mọi dialect dùng cùng một cú pháp. [NIST về hộp phân phối](https://itl.nist.gov/div898/handbook/eda/section3/boxplot.htm), [NIST về modified z-score](https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h.htm).

## Giới hạn và tài liệu đối chiếu

Snapshot biểu đồ đọc tối đa 1.000 dòng và 5 MiB. Biểu đồ cần toàn bộ phân phối hoặc mẫu số chỉ vẽ khi có đủ các dòng cần thiết. Để tránh sai nghĩa trên dữ liệu tổng hợp, gán cột cần đúng đơn vị và đúng grain của câu hỏi. Trục riêng của combo có nhãn đơn vị cho từng chuỗi. Hộp phân phối yêu cầu dữ liệu quan sát trước khi tổng hợp theo nhóm. Mỗi nến cần thứ tự OHLC đúng và quy tắc giá cao nhất/thấp nhất hợp lệ.

Các ảnh Level 4 và 5 làm tài liệu đối chiếu về đọc độ đậm, phân cấp và luồng. Các bảng cohort, ma trận đồng mua, Sankey và Chord cần cohort hoặc sự kiện theo phiên trước khi dựng được ý nghĩa tương ứng.

Luồng báo cáo tháng tiếp tục dùng [hợp đồng báo cáo](monthly-report.md). Thư viện dựng đồ thị của đợt này là Recharts cùng bộ tính giá trị từ snapshot do dự án viết. Vai trò của Wren Engine và MCP Toolbox for Databases trong kiến trúc dữ liệu được ghi ở phần nguồn tái sử dụng của hợp đồng báo cáo.

[Bộ ảnh kiểm tra, câu hỏi và SQL chuẩn](../evidence/visualization/README.md) ghi riêng kết quả render và chất lượng gợi ý từ model.


## Đọc một điểm dữ liệu

Rê chuột lên thanh, điểm, cây nến, ô lịch hoặc ô nhiệt để xem giá trị. Tooltip nhận dữ liệu từ chính mark đã chọn. Recharts dùng tooltip từ payload của mark. [ChartDatumTooltip](../../frontend/src/components/ChartDatumTooltip.tsx) gắn metadata theo khóa của mark SVG hoặc HTML, đặt tooltip trong viewport và hiển thị đúng nhãn, đơn vị, OHLC hoặc tỷ lệ lũy kế. Với bàn phím, dùng Tab để tới mark có focus, mũi tên để đi trong lịch, hoặc điều khiển điểm trước/sau và bảng chi tiết. Esc đóng tooltip của các đồ thị SVG/HTML.

# Kiểm toán trực quan hóa

Baseline của lần kiểm toán là commit `9789041` trong nhánh `module/analytics-report-and-charts`. UI là React 19 và TypeScript, đóng gói bằng Vite. `frontend/package.json` và lockfile của baseline có Recharts. Các SVG của nhóm trung cấp và nâng cao do React tự vẽ. Bộ minh chứng trước đợt này dùng 21 kết quả Chinook và một fixture bất thường. Việc chạy được renderer không chứng minh rằng câu hỏi, dữ liệu và biểu đồ phù hợp với nhau.

## Dòng dữ liệu qua các tầng

| Tầng | Mã hiện có | Phát hiện |
| --- | --- | --- |
| SQL + snapshot | [QueryService](../../backend/src/main/java/dev/nla/query/QueryService.java) | JDBC trả tên cột đã định danh, kiểu dữ liệu, đơn vị nếu xác định được và giá trị gốc. Kết quả có thể bị giới hạn. |
| Gợi ý | [ChartSpecs](../../backend/src/main/java/dev/nla/query/ChartSpecs.java) · [AI service](../../ai-service/app.py) | Python đề xuất tên biểu đồ và ánh xạ. Java kiểm alias và shape. Kiểm ở đây không chứng minh mẫu số, đơn vị hay thứ tự nghiệp vụ. |
| Nạp trang | [chartSnapshot](../../frontend/src/lib/chartSnapshot.ts) | Đọc snapshot đã phân trang. Giữ cờ thiếu dòng và giới hạn byte. |
| Phân loại và cấu hình | [chartCatalogue](../../frontend/src/lib/chartCatalogue.ts) · [ChartWorkbench](../../frontend/src/components/ChartWorkbench.tsx) | Registry có vai trò cột, nhưng mặc định quá phụ thuộc vào tên/kiểu và làm form chiếm diện tích. |
| Tính toán | [chartPoints](../../frontend/src/lib/chartPoints.ts) · [intermediateCharts](../../frontend/src/lib/intermediateCharts.ts) · [advancedCharts](../../frontend/src/lib/advancedCharts.ts) | Có dữ liệu gốc cho tooltip. Cần kiểm riêng tính cộng được, khoảng chia bin, độ đầy đủ, phạm vi thời gian và định nghĩa thống kê. |

## Đối chiếu từng loại ở baseline

Ký hiệu nguồn baseline [Cơ bản](../../frontend/src/components/Visualization.tsx), [Trung cấp](../../frontend/src/components/IntermediateChart.tsx), [Nâng cao](../../frontend/src/components/AdvancedChart.tsx). Liên kết ảnh trong [chỉ mục minh chứng](../evidence/visualization/README.md) là đường dẫn làm mới theo phiên bản hiện hành.

| # | Dạng | Renderer baseline | Vấn đề và tiêu chí sửa |
| --- | --- | --- | --- |
| 01 | Bar | Recharts Bar | Hình thức phù hợp. Cần trục, đơn vị, nhãn giá trị, kiểm duplicate và mốc 0. |
| 02 | Line | Recharts Line | Dùng độ phân giải ngày cố định làm mất ngữ nghĩa tháng/năm. Min/max thời gian và khoảng đứt cần xác định theo dữ liệu. |
| 03 | Pie | Recharts Pie | Cần xác nhận toàn bộ các nhóm và nhãn phần trăm dễ đọc. |
| 04 | Donut | Recharts Pie | Cần tổng giữa vòng, giá trị và tỷ lệ theo nhóm. |
| 05 | Area | Recharts Area | Nhiều vùng chồng hình mà chưa xác định có thể cộng. Cho phép bật chồng có chủ đích, tách phần âm/dương. |
| 06 | KPI | HTML | HTML phù hợp với thẻ chỉ số. Kiểm đúng một dòng, nhiều cột khác đơn vị và giá trị trống. |
| 07 | Grouped Bar | Recharts Bar | Kiểm mức nhóm, vị trí, màu/legend cố định và dữ liệu dạng dài. |
| 08 | Stacked Bar | Recharts Bar | Tách dương/âm, không dùng cột tổng đã tính làm một thành phần nữa. |
| 09 | Scatter | SVG React | Thiếu phân nhóm màu, quy mô điểm phải thống nhất và không nối điểm. |
| 10 | Histogram | SVG React | Cần bin liền kề với biên và quy tắc bao gồm cực đại rõ ràng. |
| 11 | Heatmap | SVG React | Cần thang màu định lượng, phân biệt ô trống với 0 và một giá trị mỗi tọa độ. |
| 12 | Bubble | SVG React | Cần diện tích tỷ lệ theo phép đo và chú giải cỡ của cả miền. |
| 13 | Combo | SVG React | Hình thức trục kép chưa đủ linh hoạt, cần trục riêng đúng đơn vị cho cột và đường. |
| 14 | Treemap | SVG React | Chia ô kiểu dải gây nhiều hình dài. Cần thuật toán xếp hình theo diện tích và hỗ trợ nhánh cha. |
| 15 | Waterfall | SVG React | Chỉ hiểu thay đổi tương đối. Cần mốc tuyệt đối và mức tổng có thứ tự. |
| 16 | Pareto | SVG React | Cần chú giải trục phần trăm, mốc 80% và giữ mẫu số đủ nhóm. |
| 17 | Box Plot | SVG React | Dạng hộp và râu đã đúng cơ bản. Cần trục đẹp, tứ phân vị có phương pháp, điểm ngoài râu và tùy chọn dữ liệu thống kê có sẵn. |
| 18 | Funnel | HTML/CSS | Thanh thu nhỏ thiếu hình học chuyển tiếp và định nghĩa tập người dùng. Fixture cũ có ba bước đều 59 nên không minh họa được drop-off. |
| 19 | Bump | SVG React | Các tick cùng hiện “1 thg 1”. Fixture cũ có ba nhóm giữ nguyên hạng. Cần tick theo kỳ, xếp trục ngược và kiểm giao nhau/đồng hạng. |
| 20 | Candlestick | SVG React | Ví dụ đầu/cuối hóa đơn có thể giải thích được như số liệu giao dịch nhưng không đại diện giá tài sản. Cần OHLC thật hoặc fixture được đánh dấu, trục thời gian và khối lượng tách riêng. |
| 21 | Anomaly | SVG React | Một đường trung vị chưa thể hiện ranh giới được dùng để gắn cờ. Chỉ hiển thị dải ngưỡng tính được từ thuật toán. |
| 22 | Calendar Heatmap | HTML/CSS | Khối tháng tự dàn chỉ đủ một năm. Cần tọa độ lịch theo ngày và xử lý năm nhuận/nhiều năm. |

Đánh giá thư viện dựa trên ví dụ và kiểu series chính thức của [Apache ECharts](https://echarts.apache.org/examples/en/index.html) cùng [danh mục chart](https://echarts.apache.org/en/cheat-sheet.html). Plotly finance bundle chứa trace [Waterfall](https://plotly.com/javascript/waterfall-charts/) và [Histogram](https://plotly.com/javascript/histograms/), có thể tải riêng ở hai chart. KPI là nội dung HTML truy cập được vì hiển thị chỉ số và trạng thái bằng chữ.

## Renderer hiện hành và ví dụ đã đối chiếu

[RuntimeChart](../../frontend/src/components/RuntimeChart.tsx) đăng ký các series và thành phần ECharts dùng thực tế, dùng SVG renderer của ECharts, tự resize theo vùng chứa và giải phóng instance khi rời màn. Histogram và Waterfall tải riêng Plotly finance bundle. Dấu dữ liệu xuất phát từ thư viện vẽ, còn thẻ KPI, tooltip, legend và bảng đọc số có thể dùng HTML có ngữ nghĩa.

[Bộ phân loại cột](../../frontend/src/lib/chartCatalogue.ts), [thống kê cột](../../frontend/src/lib/chartProfile.ts) và [validation của Visualization](../../frontend/src/components/Visualization.tsx) tách việc nhận dạng cột, kiểm kiểu và kiểm grain khỏi việc sinh option. [Cấu hình Level 1 và cột nhóm/chồng](../../frontend/src/lib/basicChartOptions.ts) dùng dữ liệu đã được ánh xạ. [Level 2](../../frontend/src/lib/intermediateCharts.ts) và [Level 3](../../frontend/src/lib/advancedCharts.ts) kiểm riêng hợp đồng đầu vào, giữ liên kết tới dòng SQL và trả dữ liệu đã chuẩn bị. [IntermediateChart](../../frontend/src/components/IntermediateChart.tsx) và [advancedChartOptions](../../frontend/src/lib/advancedChartOptions.ts) chuyển dữ liệu này thành cấu hình renderer cố định. Metadata từ Java và gợi ý từ Python chỉ chọn kiểu cùng các cột, còn các option và tooltip do mã ứng dụng tạo. Quyết định để các phép tính nghiệp vụ và kiểm tra ngữ nghĩa ở lớp chuẩn bị dữ liệu dựa trên khả năng dùng series đã định hình của thư viện. [ECharts Dataset](https://echarts.apache.org/handbook/en/concepts/dataset/) · [ECharts Data Transform](https://echarts.apache.org/handbook/en/concepts/data-transform/).

| # | Renderer và phép biến đổi | Đối chiếu chính thức |
| --- | --- | --- |
| 01 | ECharts `bar`, mỗi giá trị ánh xạ theo hạng mục và miền số chứa 0. | [Basic Bar](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/bar-simple.ts) |
| 02 | ECharts `line` trên trục thời gian. Giá trị NULL ngắt đoạn. Công cụ thêm vị trí trống theo kỳ ngày đã khai báo hoặc kỳ tháng/năm nhận dạng được từ dữ liệu. | [Basic Line](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/line-simple.ts) |
| 03 | ECharts `pie`, kiểm dấu và độ đầy đủ trước khi tính tỷ trọng và gắn nhãn. | [Pie](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/pie-simple.ts) |
| 04 | ECharts `pie` hai bán kính, tổng tính từ các hàng hiển thị cùng mẫu số. | [Doughnut](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/pie-doughnut.ts) |
| 05 | ECharts `line` với `areaStyle`. Chỉ xếp chồng khi người dùng chọn và miền giá trị bảo toàn dấu. | [Basic Area](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/area-basic.ts) · [Stacked Area](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/area-stack.ts) |
| 06 | Thẻ KPI HTML, số định dạng từ giá trị gốc của từng cột. | [WHATWG về danh sách tên và mô tả](https://html.spec.whatwg.org/multipage/grouping-content.html#the-dl-element) |
| 07 | Các series `bar` đặt cạnh nhau. Dạng dài pivot theo nhóm sau kiểm tra đơn vị, cardinality và cặp trùng. | [Grouped series example](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/bar-label-rotation.ts) |
| 08 | Các series `bar` cùng stack và `stackStrategy: "samesign"`. | [Stacked Column](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/bar-stack.ts) |
| 09 | ECharts `scatter` trên hai trục số; màu nhóm và nhãn tùy chọn. | [Basic Scatter](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/scatter-simple.ts) |
| 10 | Plotly `histogram` với bin bằng nhau. Bộ chuyển đổi đưa từng quan sát đã phân bin tới tâm bin trong hệ tọa độ chuẩn hóa để giữ chính xác điểm nằm trên biên. Vạch trục và phần kiểm tra đọc lại biên theo đơn vị SQL. | [Histogram và xbins](https://plotly.com/javascript/histograms/) |
| 11 | ECharts `heatmap` hai chiều, `visualMap` định lượng và lớp nền riêng cho ô chưa có số. | [Cartesian Heatmap](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/heatmap-cartesian.ts) |
| 12 | ECharts `scatter` dùng `symbolSize` khác nhau theo căn bậc hai của biến quy mô, một thang kích thước chung cho mọi nhóm. | [Bubble Chart](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/bubble-gradient.ts) |
| 13 | ECharts `bar` và `line` trên cùng trục X; `yAxisIndex` tách giá trị khác đơn vị. | [Mixed Line and Bar](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/mix-line-bar.ts) |
| 14 | ECharts `treemap` xếp ô theo diện tích từ cây cha–lá hoặc danh sách lá phẳng. | [Basic Treemap](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/treemap-simple.ts) · [Hierarchical Treemap](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/treemap-drill-down.ts) |
| 15 | Plotly `waterfall` nhận mảng kiểu bước. Tổng chạy được kiểm và tính từ dữ liệu thập phân trước khi tạo trace. | [Waterfall](https://plotly.com/javascript/waterfall-charts/) |
| 16 | ECharts `bar` + `line` trên hai trục. Cộng lũy kế chính xác theo thứ tự giảm, đường mốc `markLine` ở 80%. | [Mixed Line and Bar](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/mix-line-bar.ts) · [Line with Marklines](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/line-markline.ts) |
| 17 | ECharts `boxplot` với một series `scatter` cho điểm ngoài râu. Có chế độ năm thống kê đã tính và chế độ tính từ quan sát. | [Boxplot Light Velocity](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/boxplot-light-velocity.ts) |
| 18 | ECharts `funnel` với `sort: "none"` để tôn trọng thứ tự nghiệp vụ. Tỷ lệ bước đầu điều khiển chiều ngang; số tuyệt đối, chuyển đổi và drop-off được đối chiếu từ các dòng nguồn. | [Funnel](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/funnel.ts) |
| 19 | ECharts `line` cho mỗi thực thể, xếp hạng từng kỳ, kiểm cột hạng có sẵn theo `RANK()` hoặc `DENSE_RANK()`, đảo trục thứ hạng và gắn nhãn cuối đường. | [Line Race](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/line-race.ts) |
| 20 | ECharts `candlestick` nhận [open, close, low, high] sau kiểm bounds. Cột volume tách vùng đồ thị khi có dữ liệu, dùng chung miền zoom thời gian với nến. | [Shanghai Index](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/candlestick-sh-2015.ts) |
| 21 | ECharts `line` + `markLine` cho median, `markArea` cho hai ngưỡng và `scatter` cho quan sát gắn cờ. Ngưỡng thuộc mô hình median/MAD của ứng dụng. | [Line with Marklines](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/line-markline.ts) · [Basic Scatter](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/scatter-simple.ts) |
| 22 | ECharts `heatmap` đặt trong tọa độ `calendar` theo từng năm, cùng thang màu và giữ ô chưa quan sát. | [Calendar Heatmap](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/calendar-heatmap.ts) |

Ví dụ gallery được dùng để đối chiếu loại series, thứ tự trường, nhãn, tỷ lệ và tọa độ. Dữ liệu mẫu từ gallery không đi vào runtime. Các fixture, bộ truy vấn kiểm lại và ảnh do Chrome chụp được ghi trong [bằng chứng trực quan hóa](../evidence/visualization/README.md). Điều kiện dữ liệu, thao tác và các giới hạn được mô tả trong [cách dùng 22 biểu đồ](visualization-levels.md).

## Phạm vi tái sử dụng trong đợt này

Apache ECharts và Plotly.js chịu trách nhiệm bố trí và vẽ dấu, trục, tương tác hover và export. Phần tích hợp của ứng dụng là lấy snapshot thật, kiểm kiểu dữ liệu và grain, tính các giá trị phân tích, ánh xạ vào renderer và tạo đối chiếu giá trị gốc. Wren Engine tiếp tục phục vụ lập kế hoạch ngữ nghĩa và MCP Toolbox for Databases đóng góp truy vấn metadata. Hai nguồn này nằm ở tầng truy vấn và warehouse, bên ngoài pipeline dựng biểu đồ sau thực thi. [Caller, gói và attribution của hai nguồn trong repo Hoàng](monthly-report.md#nguồn-tái-sử-dụng-và-phần-phát-triển-trong-đợt-này).

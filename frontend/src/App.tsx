import { Component, lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./app/auth";
import {
  LocaleProvider,
  WarehouseProvider,
  queryClientDefaults,
} from "./app/providers";
import { Shell } from "./components/Shell";
import { Card, Button, Empty, Loading } from "./components/ui";
const Query = lazy(() =>
    import("./pages/QueryPage").then((m) => ({ default: m.QueryPage })),
  ),
  Home = lazy(() =>
    import("./pages/HomePage").then((m) => ({ default: m.HomePage })),
  ),
  Result = lazy(() =>
    import("./pages/ResultPage").then((m) => ({ default: m.ResultPage })),
  ),
  Evaluation = lazy(() =>
    import("./pages/EvaluationPage").then((m) => ({
      default: m.EvaluationPage,
    })),
  ),
  Monitoring = lazy(() =>
    import("./pages/MonitoringPage").then((m) => ({
      default: m.MonitoringPage,
    })),
  ),
  Settings = lazy(() =>
    import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
  );
const Catalog = lazy(() =>
  import("./pages/CatalogPage").then((module) => ({
    default: module.CatalogPage,
  })),
);
const Warehouses = lazy(() =>
  import("./pages/WarehousesPage").then((module) => ({
    default: module.WarehousesPage,
  })),
);
const SemanticWorkbench = lazy(() =>
  import("./pages/SemanticWorkbenchPage").then((module) => ({
    default: module.SemanticWorkbenchPage,
  })),
);
const Knowledge = lazy(() =>
  import("./pages/KnowledgePage").then((module) => ({
    default: module.KnowledgePage,
  })),
);
const Ingestion = lazy(() =>
  import("./pages/IngestionPage").then((module) => ({
    default: module.IngestionPage,
  })),
);
const SqlImport = lazy(() =>
  import("./pages/SqlImportPage").then((module) => ({
    default: module.SqlImportPage,
  })),
);
const Pipelines = lazy(() =>
  import("./pages/PipelinesPage").then((module) => ({
    default: module.PipelinesPage,
  })),
);
const Quality = lazy(() =>
  import("./pages/QualityPage").then((module) => ({
    default: module.QualityPage,
  })),
);
const History = lazy(() =>
  import("./pages/HistoryPage").then((module) => ({
    default: module.HistoryPage,
  })),
);
const Report = lazy(() =>
  import("./pages/ReportPage").then((module) => ({
    default: module.ReportPage,
  })),
);
export const client = new QueryClient({ defaultOptions: queryClientDefaults });
export function AppRoutes() {
  return (
    <Suspense fallback={<Loading label="Đang mở màn hình…" />}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="home" element={<Home />} />
          <Route path="query" element={<Query />} />
          <Route path="query/report" element={<Report />} />
          <Route
            path="query/report/:datasetId/:reportId"
            element={<Report />}
          />
          <Route path="query/:id" element={<Result />} />
          <Route path="query/:id/:tab" element={<Result />} />
          <Route path="history" element={<History />} />
          <Route path="evaluation" element={<Evaluation />} />
          <Route path="evaluation/results/:resultId" element={<Evaluation />} />
          <Route path="ingestion" element={<Ingestion />} />
          <Route path="import/sql" element={<SqlImport />} />
          <Route path="import/sql/:runId" element={<SqlImport />} />
          <Route path="monitoring" element={<Monitoring />} />
          <Route path="catalog" element={<Catalog />} />
          <Route path="catalog/:section" element={<Catalog />} />
          <Route path="catalog/:section/:itemId" element={<Catalog />} />
          <Route path="warehouses" element={<Warehouses />} />
          <Route path="knowledge" element={<Knowledge />} />
          <Route path="semantic" element={<SemanticWorkbench />} />
          <Route path="pipelines" element={<Pipelines />} />
          <Route path="quality" element={<Quality />} />
          <Route path="settings" element={<Settings />} />
          <Route
            path="auth/silent-callback"
            element={<Loading label="Đang làm mới phiên đăng nhập…" />}
          />
          <Route
            path="auth/callback"
            element={<Loading label="Đang hoàn tất đăng nhập…" />}
          />
          <Route
            path="*"
            element={
              <Card>
                <h1>Không tìm thấy trang</h1>
                <Empty
                  title="Không tìm thấy trang"
                  description="Đường dẫn không tồn tại hoặc đã thay đổi."
                  action={
                    <Link className="button primary" to="/">
                      Quay lại trang chủ
                    </Link>
                  }
                />
              </Card>
            }
          />
        </Route>
      </Routes>
    </Suspense>
  );
}
class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="fatal-error">
        <h1>Không thể hiển thị ứng dụng</h1>
        <p>
          Vui lòng tải lại trang. Nếu lỗi tiếp tục, kiểm tra cấu hình frontend
          và kết nối Java API.
        </p>
        <Button onClick={() => window.location.reload()}>Tải lại</Button>
      </div>
    ) : (
      this.props.children
    );
  }
}
export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <LocaleProvider>
            <WarehouseProvider>
              <BrowserRouter>
                <AppRoutes />
              </BrowserRouter>
            </WarehouseProvider>
          </LocaleProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

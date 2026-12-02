import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { FileSpreadsheet, FileText, Network } from "lucide-react";
import { Artwork } from "../components/Artwork";
import { PageHeading } from "../components/Shell";
import { activateTabByKeyboard, ApiAccess } from "../components/ui";
import { useSprint5Copy } from "../lib/sprint5Copy";
import { FileIngestionWorkflow } from "./FileIngestionWorkflow";
import { IngestionSourceRegistry } from "./IngestionSourceRegistry";

export function IngestionPage() {
  const copy = useSprint5Copy();
  const panelId = useId();
  const [mode, setMode] = useState<"file" | "warehouse">("file");
  return (
    <>
      <PageHeading
        title={copy("Nạp dữ liệu vào Warehouse")}
        description={copy(
          "Tải file, xem tiến độ hoặc đăng ký nguồn từ một warehouse hiện có.",
        )}
        art={<Artwork kind="ingestion" />}
      />
      <ApiAccess>
        <Link className="button secondary" to="/import/sql">
          <FileText size={16} /> {copy("Nhập file SQL")}
        </Link>
        <div
          className="ingestion-modes"
          role="tablist"
          aria-label={copy("Chọn cách nạp dữ liệu")}
          onKeyDown={activateTabByKeyboard}
        >
          <button
            type="button"
            role="tab"
            id={`${panelId}-file`}
            aria-controls={panelId}
            aria-selected={mode === "file"}
            tabIndex={mode === "file" ? 0 : -1}
            className={mode === "file" ? "active" : ""}
            onClick={() => setMode("file")}
          >
            <FileSpreadsheet size={18} /> {copy("Nạp file")}{" "}
          </button>
          <button
            type="button"
            role="tab"
            id={`${panelId}-warehouse`}
            aria-controls={panelId}
            aria-selected={mode === "warehouse"}
            tabIndex={mode === "warehouse" ? 0 : -1}
            className={mode === "warehouse" ? "active" : ""}
            onClick={() => setMode("warehouse")}
          >
            <Network size={18} /> {copy("Nguồn warehouse")}{" "}
          </button>
        </div>
        <div
          role="tabpanel"
          id={panelId}
          aria-labelledby={`${panelId}-${mode}`}
        >
          {mode === "file" ? (
            <FileIngestionWorkflow />
          ) : (
            <IngestionSourceRegistry />
          )}
        </div>
      </ApiAccess>
    </>
  );
}

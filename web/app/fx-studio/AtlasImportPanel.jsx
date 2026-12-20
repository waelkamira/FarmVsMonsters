"use client";

import AtlasFolderImport from "./AtlasFolderImport.jsx";

export default function AtlasImportPanel({ assets = [], busy = false, onImported = () => {} }) {
  return <div className="fx-atlas-import-dashboard">
    <section id="atlas-folder-import" className="fx-atlas-import-workspace" aria-labelledby="fx-atlas-import-workspace-title">
      <header className="fx-atlas-import-workspace-heading">
        <div>
          <small>استيراد جماعي · Atlas</small>
          <h2 id="fx-atlas-import-workspace-title">إضافة الشخصيات من مجلد أو ZIP</h2>
          <p>مسار استيراد موحد للمزارعين والنباتات والوحوش؛ افحص الأطلس واضبط جميع خصائص الشخصية قبل حفظها في Studio.</p>
        </div>
      </header>
      <AtlasFolderImport assets={assets} busy={busy} defaultType="plant" onImported={onImported} />
    </section>
  </div>;
}

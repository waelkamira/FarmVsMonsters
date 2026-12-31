export function openStagePlaytestWindow({ stage, openWindow }) {
  if (typeof openWindow !== "function") throw new TypeError("A window opener is required.");
  const previewWindow = openWindow("about:blank", "_blank");
  if (!previewWindow) throw new Error("The stage preview window was blocked.");
  try {
    previewWindow.opener = null;
  } catch {
    // The preview can still be navigated if the browser protects the opener property.
  }
  const stageNumber = Math.max(1, Math.min(100, Math.round(Number(stage) || 1)));
  return {
    navigate() {
      previewWindow.location.href = "/stage/1/select?stage=" + stageNumber + "&studioPlaytest=1";
      previewWindow.focus?.();
    },
    close() {
      previewWindow.close?.();
    }
  };
}

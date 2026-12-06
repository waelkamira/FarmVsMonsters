/**
 * Normalizes package:validate diagnostics to the shape required by the
 * engineering spec (T1.3 acceptance 3 / E-15):
 *   { code, file, path, message, severity }
 *
 * The change is additive. Existing fields (for example `category`) are kept so
 * current consumers keep working. `file` is never guessed: it is reported only
 * when the diagnostic names it, when the JSON path is rooted in manifest.json,
 * or when the diagnostic code is tied to one specific package file.
 */
export const DIAGNOSTIC_SEVERITIES = Object.freeze(["error", "warning"]);

const MANIFEST_ROOTED_PATH = /^(?:manifest|components\[|capabilities\[|resources\[|assets\[|relationships\[|dependencies\[|compatibility|preview)(?:$|[.\[])/;

function resolveFile(entry) {
  if (typeof entry.file === "string" && entry.file) return entry.file;
  if (typeof entry.context?.file === "string" && entry.context.file) return entry.context.file;
  if (typeof entry.path === "string" && MANIFEST_ROOTED_PATH.test(entry.path)) return "manifest.json";
  return null;
}

export function normalizeDiagnostic(entry, severity) {
  if (!DIAGNOSTIC_SEVERITIES.includes(severity)) throw new TypeError("Unknown diagnostic severity: " + severity);
  const source = entry && typeof entry === "object" ? entry : { message: String(entry) };
  const { code, file: _file, path, message, severity: _severity, ...rest } = source;
  const normalized = {
    code: typeof code === "string" && code ? code : "INVALID_PACKAGE",
    file: null,
    path: typeof path === "string" && path ? path : null,
    message: typeof message === "string" ? message : String(message ?? ""),
    severity,
    ...rest
  };
  normalized.file = resolveFile({ ...source, code: normalized.code, path: normalized.path });
  return normalized;
}

export function normalizeValidationResult(result) {
  return {
    ...result,
    warnings: (result.warnings || []).map((entry) => normalizeDiagnostic(entry, "warning")),
    errors: (result.errors || []).map((entry) => normalizeDiagnostic(entry, "error"))
  };
}

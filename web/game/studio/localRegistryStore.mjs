import { readLocalJsonSnapshot, writeLocalJsonAtomically, withLocalStudioStateLock } from "./localJsonStore.mjs";

export { withLocalStudioStateLock };

export async function readLocalRegistrySnapshot(targetPath) {
  const snapshot = await readLocalJsonSnapshot(targetPath, { version: 1, assets: [] });
  const registry = snapshot.value;
  if (!registry || typeof registry !== "object" || !Array.isArray(registry.assets)) {
    throw new Error("سجل أصول Studio المحلي غير صالح؛ لم يتم تغييره.");
  }
  return { registry, sha: snapshot.sha };
}

export async function writeLocalRegistryAtomically(targetPath, registry, expectedSha, options = {}) {
  if (expectedSha === undefined) throw new TypeError("Expected registry content hash is required.");
  if (!registry || typeof registry !== "object" || !Array.isArray(registry.assets)) {
    throw new TypeError("Refusing to write an invalid Studio asset registry.");
  }
  return writeLocalJsonAtomically(targetPath, registry, expectedSha, {
    ...options,
    conflictMessage: options.conflictMessage || "سجل Studio قيد التعديل من عملية أخرى. أعد تحميل المكتبة ثم حاول مجدداً."
  });
}

const DATABASE = "farm-vs-monsters-studio";
const STORE = "drafts";
const KEY = "battle-hud";
function openDatabase() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("المتصفح لا يدعم التخزين المحلي الدائم."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("تعذر فتح التخزين المحلي."));
  });
}
function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("تعذر الوصول إلى المسودة المحلية."));
  });
}
export async function loadBattleHudDraft() {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readonly");
    const value = await requestResult(tx.objectStore(STORE).get(KEY));
    return value?.payload || null;
  } finally { db.close(); }
}
export async function saveBattleHudDraft(payload) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ id: KEY, payload: { ...payload, savedAt: new Date().toISOString() } });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("تعذر حفظ المسودة المحلية."));
      tx.onabort = () => reject(tx.error || new Error("أُلغي حفظ المسودة المحلية."));
    });
  } finally { db.close(); }
}
export async function clearBattleHudDraft() {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(KEY);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("تعذر حذف المسودة المحلية بعد المزامنة."));
      tx.onabort = () => reject(tx.error || new Error("أُلغي تحديث المسودة المحلية."));
    });
  } finally { db.close(); }
}

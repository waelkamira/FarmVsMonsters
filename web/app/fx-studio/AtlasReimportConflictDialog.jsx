"use client";

import { useEffect, useRef } from "react";

const FIELD_LABELS = {
  atlasAnimations: "الحركات وتسلسلات الإطارات",
  atlasCombat: "إعدادات القتال"
};

function displayMessage(value, fallback = "") {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value instanceof Error && typeof value.message === "string") return value.message;
  if (value && typeof value === "object" && typeof value.message === "string") return value.message;
  return fallback;
}

function describeConflict(conflict) {
  const field = FIELD_LABELS[conflict.field] || conflict.field;
  if (conflict.reason === "new-json-omits-existing-combat") {
    return field + ": ملف JSON الجديد لا يحتوي إعدادات القتال الحالية.";
  }
  if (conflict.reason === "user-edited") {
    return field + ": توجد تعديلات يدوية محفوظة في Studio.";
  }
  return field + ": يوجد تعارض مع بيانات Studio الحالية.";
}

export default function AtlasReimportConflictDialog({ conflict, disabled = false, onResolve, onCancel }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!conflict || !dialog || dialog.open) return undefined;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [conflict]);

  if (!conflict) return null;
  const conflicts = Array.isArray(conflict.conflicts) ? conflict.conflicts : [];

  return <dialog ref={dialogRef} className="fx-atlas-conflict-dialog"
    aria-labelledby="fx-atlas-conflict-title" aria-describedby="fx-atlas-conflict-description"
    onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <h3 id="fx-atlas-conflict-title">تعارض في إعادة استيراد Atlas</h3>
      <p id="fx-atlas-conflict-description">{displayMessage(conflict.message, "توجد تعديلات محفوظة قد تتعارض مع بيانات JSON الجديدة.")}</p>
      <ul>{conflicts.map((item, index) => <li key={item.field + ":" + item.reason + ":" + index}>{describeConflict(item)}</li>)}</ul>
      <p className="fx-warning">سيُنشأ إصدار جديد قبل تطبيق بيانات الاستيراد.</p>
      <div className="fx-atlas-conflict-actions">
        <button type="button" disabled={disabled} onClick={() => onResolve("keep")}>الإبقاء على تعديلات Studio</button>
        <button type="button" disabled={disabled} onClick={() => onResolve("apply")}>تطبيق بيانات JSON الجديدة</button>
        <button type="button" disabled={disabled} onClick={onCancel}>ليس الآن</button>
      </div>
  </dialog>;
}

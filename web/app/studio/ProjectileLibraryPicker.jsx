"use client";

import { useId, useState } from "react";
import StudioAssetThumbnail from "../components/StudioAssetThumbnail.jsx";

export default function ProjectileLibraryPicker({ items = [], value = "", onChange, placeholder }) {
  const [open, setOpen] = useState(false);
  const listboxId = useId();
  const selected = items.find((item) => item.id === value) || null;

  function choose(item) {
    onChange?.(item?.id || "");
    setOpen(false);
  }

  return (
    <div
      className="studio-projectile-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <button
        type="button"
        className="studio-projectile-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => setOpen((current) => !current)}
      >
        {selected ? (
          <>
            <span className="studio-projectile-picker-thumb">
              <StudioAssetThumbnail asset={selected} src={selected.previewUrl || selected.path || ""} alt={selected.name || selected.id} />
            </span>
            <span className="studio-projectile-picker-selected">
              <strong>{selected.name || selected.id}</strong>
              <small>{selected.id}</small>
            </span>
          </>
        ) : (
          <span className="studio-projectile-picker-placeholder">{placeholder}</span>
        )}
        <span className="studio-projectile-picker-chevron" aria-hidden="true">⌄</span>
      </button>

      {open && (
        <div id={listboxId} className="studio-projectile-picker-list" role="listbox" aria-label="القذائف المحفوظة">
          <button type="button" className="studio-projectile-picker-clear" role="option" aria-selected={!value} onClick={() => choose(null)}>
            <span className="studio-projectile-picker-empty-thumb" aria-hidden="true">＋</span>
            <span>— استخدم القذيفة الحالية أو ارفع ملفاً جديداً —</span>
          </button>
          {items.map((item) => (
            <button
              type="button"
              role="option"
              aria-selected={item.id === value}
              className={"studio-projectile-picker-option" + (item.id === value ? " is-selected" : "")}
              key={item.id}
              onClick={() => choose(item)}
            >
              <span className="studio-projectile-picker-thumb">
                <StudioAssetThumbnail asset={item} src={item.previewUrl || item.path || ""} alt={item.name || item.id} />
              </span>
              <span className="studio-projectile-picker-option-label">
                <strong>{item.name || item.id}</strong>
                <small>{item.id}</small>
              </span>
              {item.id === value && <span className="studio-projectile-picker-check" aria-hidden="true">✓</span>}
            </button>
          ))}
          {items.length === 0 && <p className="studio-projectile-picker-empty">لا توجد قذائف محفوظة من هذه الفئة.</p>}
        </div>
      )}
    </div>
  );
}

import React from "react";
import { createPortal } from "react-dom";
import { LuX } from "react-icons/lu";
import { statusLabel } from "./playbookApi";

/* ---------------- small shared modal ---------------- */
export const Modal = ({ title, onClose, children, footer, wide, busy }) =>
  createPortal(
    <div
      className="pb-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className={`pb-modal${wide ? " pb-modal--wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="pb-modal-head">
          <h2>{title}</h2>
          <button type="button" className="pb-icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <LuX />
          </button>
        </div>
        <div className="pb-modal-body">{children}</div>
        {footer && <div className="pb-modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body
  );

export const StatusPill = ({ status }) => (
  <span className={`pb-pill pb-pill--${status || "none"}`}>{statusLabel(status)}</span>
);


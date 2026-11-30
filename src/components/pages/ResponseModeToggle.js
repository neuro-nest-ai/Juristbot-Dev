import React, { useState, useCallback } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBolt, faBrain } from "@fortawesome/free-solid-svg-icons";

// Backend values for the `response_mode` form field
export const RESPONSE_MODES = {
  quick: { label: "Quick", icon: faBolt, hint: "Fast, short answers" },
  thinking: { label: "Thinking", icon: faBrain, hint: "Deeper, reasoned answers" },
};

const STORAGE_KEY = "response_mode";
const DEFAULT_MODE = "quick";

const readStoredMode = () => {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v && RESPONSE_MODES[v] ? v : DEFAULT_MODE;
  } catch (_) {
    return DEFAULT_MODE;
  }
};

/* Shared between Scenario + History pages, so the choice carries across chats.
   Default is always "quick" when nothing is saved. */
export const useResponseMode = () => {
  const [mode, setModeState] = useState(readStoredMode);
  // persist:false → only this screen changes (e.g. syncing to a history chat's
  // saved mode), the user's default for new chats stays as it was.
  const setMode = useCallback((next, { persist = true } = {}) => {
    const value = RESPONSE_MODES[next] ? next : DEFAULT_MODE;
    setModeState(value);
    if (!persist) return;
    try { localStorage.setItem(STORAGE_KEY, value); } catch (_) { /* no-op */ }
  }, []);
  return [mode, setMode];
};

const ResponseModeToggle = ({ value, onChange, disabled = false }) => (
  <div className="rm-toggle-wrap">
    <div className="rm-toggle" role="radiogroup" aria-label="Response mode">
      {Object.entries(RESPONSE_MODES).map(([key, m]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          className={`rm-option${value === key ? " active" : ""}`}
          onClick={() => onChange(key)}
          disabled={disabled}
          title={m.hint}
        >
          <FontAwesomeIcon icon={m.icon} className="rm-icon" />
          <span className="rm-label">{m.label}</span>
        </button>
      ))}
    </div>
    <span className="rm-hint">{RESPONSE_MODES[value]?.hint}</span>
  </div>
);

export default ResponseModeToggle;
import axios from "axios";

/* ------------------------------------------------------------------
   Playbook builder API — Python service.
   Base: VITE_PYTHON_PATH + /playbook-builder  (same service as Legal terms)
   Paths marked (?) were not in the screenshots — check them in the
   Network tab and change only the string here if they differ.
   ------------------------------------------------------------------ */
const BASE = `${import.meta.env.VITE_PYTHON_PATH}/playbook-builder`;

const enc = encodeURIComponent;
const v = (type, n) => `/playbooks/${enc(type)}/versions/${n}`;

export const API = {
  list: "/playbooks",                                  // GET  -> { playbooks: [...] }
  create: "/playbooks",                                // POST { spec, note } -> version
  aiDraft: "/ai-draft",                                // POST { description, document_type, title, samples } -> version
  reference: "/reference",                             // GET  acts, kinds, deadline rules (?)
  playbook: (type) => `/playbooks/${enc(type)}`,       // GET  playbook + versions
  version: (type, n) => v(type, n),                    // GET  version   (?) path segment "versions"
  save: (type, n) => v(type, n),                       // PUT  { spec, note, expected_rev }      (?)
  checks: (type, n) => `${v(type, n)}/check`,          // POST { statutes: true }                (?)
  submit: (type, n) => `${v(type, n)}/submit`,         // POST { note, expected_rev }            (?)
  discard: (type, n) => v(type, n),                    // DELETE -> { discarded }  (confirmed)  tryIt: (type, n) => `${v(type, n)}/try`,             // POST { matter, mode, write_draft }     (?)
  comments: (type, n) => `${v(type, n)}/comments`,  
  tryIt: (type, n) => `${v(type, n)}/try`,      // POST { text, section }                 (?)
  resolve: (type, n, id) => `${v(type, n)}/comments/${enc(id)}`, // PATCH { resolved: true }  (confirmed)                (?)
  newDraft: (type, n) => `${v(type, n)}/copy`,         // POST { note } -> 201 new draft  (confirmed)
};
export const SAVE_METHOD = "put"; // (?) change to "patch" / "post" if the API expects it

// Same internal key + staff id the Legal terms page sends.
// WARNING: VITE_ variables are bundled into the browser JS; use a test key only.
const INTERNAL_KEY = import.meta.env.VITE_BILLING_INTERNAL_KEY;
const INTERNAL_KEY_HEADER = "X-Internal-Key";

let currentStaffId = null;
export const setStaffId = (id) => {
  currentStaffId = id ?? null;
};
const readStoredStaffId = () => {
  try {
    return localStorage.getItem("userId");
  } catch (e) {
    return null;
  }
};
export const getStaffId = () => currentStaffId ?? readStoredStaffId();

const staffHeaders = () => {
  const staffId = getStaffId();
  return {
    [INTERNAL_KEY_HEADER]: INTERNAL_KEY,
    ...(staffId ? { "X-Staff-Id": String(staffId) } : {}),
  };
};

export const api = (method, path, { params, data, timeout } = {}) =>
  axios({
    method,
    url: `${BASE}${path}`,
    params,
    data,
    timeout,
    headers: staffHeaders(),
  }).then((res) => res.data);

/* ---------------- shared helpers ---------------- */
export const formatIST = (value, withYear = false) => {
  if (!value) return "–";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

export const errorText = (err, fallback = "Something went wrong.") => {
  const d = err?.response?.data;
  if (typeof d === "string" && d.trim() && d.length < 300) return d;
  if (typeof d?.detail === "string") return d.detail;
  if (Array.isArray(d?.detail)) return d.detail.map((x) => x.msg || String(x)).join(", ");
  if (typeof d?.message === "string") return d.message;
  if (typeof d?.error === "string") return d.error;
  if (err?.code === "ECONNABORTED") return "The server took too long to answer.";
  if (!err?.response && err?.message) return err.message;
  return fallback;
};

export const isConflict = (err) => err?.response?.status === 409 || err?.response?.status === 412;

export const slugify = (text) =>
  String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);

export const uniqueKey = (base, taken) => {
  const root = base || "item";
  if (!taken.includes(root)) return root;
  let i = 2;
  while (taken.includes(`${root}_${i}`)) i += 1;
  return `${root}_${i}`;
};

/** "Landlord (lessor)" -> "landlord" */
export const sideKey = (label) => slugify(String(label || "").split("(")[0]);

/* option lists — the reference endpoint can override most of these */
export const CATEGORY_OPTIONS = [
  { value: "legal_notice", label: "Legal notice" },
  { value: "reply", label: "Reply to a notice" },
  { value: "application", label: "Application" },
  { value: "petition", label: "Petition" },
  { value: "complaint", label: "Complaint" },
  { value: "affidavit", label: "Affidavit" },
  { value: "agreement", label: "Agreement / contract" },
  { value: "other", label: "Other" },
];

export const FIELD_TYPES = [
  { value: "address", label: "Address" },
  { value: "text", label: "Words" },
  { value: "long_text", label: "Longer text" },
  { value: "date", label: "Date" },
  { value: "amount", label: "Amount of money" },
  { value: "number", label: "Number" },
  { value: "bool", label: "Yes / No" },
  { value: "enum", label: "One of a list" },
];

export const REQUIRED_OPTIONS = [
  { value: "critical", label: "Must have" },
  { value: "required", label: "Needed for final" },
  { value: "optional", label: "If available" },
];

export const SEVERITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High risk" },
];

export const COMMENT_SECTIONS = [
  { value: "the_whole_playbook", label: "The whole playbook" },
  { value: "fields", label: "Fields" },
  { value: "legal_rules", label: "Legal_rules" },
  { value: "structure", label: "Structure" },
  { value: "risk_rules", label: "Risk rules" },
  { value: "review_items", label: "Review items" },
  { value: "deadlines", label: "Deadlines" },
];

export const DEFAULT_ACTS = ["BNS", "BNSS", "BSA", "CPC", "Constitution", "CrPC", "Evidence Act", "IPC", "NI Act"];

/** Accepts ["a","b"], [{value,label}], [{id,name}], {a:"A"} and returns [{value,label}] */
export const toOptions = (input) => {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input
      .map((x) => {
        if (x == null) return null;
        if (typeof x !== "object") return { value: String(x), label: String(x) };
        const value = x.value ?? x.key ?? x.id ?? x.code ?? x.name;
        const label = x.label ?? x.title ?? x.name ?? x.short ?? value;
        return value == null ? null : { value: String(value), label: String(label) };
      })
      .filter(Boolean);
  }
  if (typeof input === "object") {
    return Object.entries(input).map(([value, label]) => ({
      value,
      label: typeof label === "object" ? label?.label ?? label?.name ?? value : String(label),
    }));
  }
  return [];
};

export const labelOf = (options, value) => options.find((o) => o.value === value)?.label ?? value ?? "–";

export const STATUS_LABELS = {
  draft: "Draft",
  in_review: "Waiting for approval",
  submitted: "Waiting for approval",
  pending_approval: "Waiting for approval",
  changes_requested: "Changes asked",
  returned: "Changes asked",
  approved: "Approved",
  live: "Live",
  superseded: "Old",
  retired: "Retired",
  discarded: "Discarded",
  rejected: "Rejected",
};
export const statusLabel = (s) => STATUS_LABELS[s] || (s ? s.replace(/_/g, " ") : "–");
export const EDITABLE_STATUSES = ["draft", "changes_requested", "returned"];

/* ------------------------------------------------------------------
   Sample files -> text  (pdf / docx / txt), extracted in the browser.
   The heavy libraries are loaded only when someone picks a file.
   ------------------------------------------------------------------ */
export const readSampleFile = async (file) => {
  const name = file.name || "sample";
  const ext = name.split(".").pop().toLowerCase();
  if (ext === "txt" || file.type === "text/plain") {
    return file.text();
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth/mammoth.browser.js");
    const lib = mammoth.default || mammoth;
    const { value } = await lib.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return value;
  }
  if (ext === "pdf") {
    const pdfjs = await import("pdfjs-dist/build/pdf.mjs");
    if (!pdfjs.GlobalWorkerOptions.workerPort) {
      // bundled by Vite as a normal .js worker (no .mjs MIME issue on nginx)
      const { default: PdfWorker } = await import("pdfjs-dist/build/pdf.worker.min.mjs?worker");
      pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
    }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i += 1) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((it) => it.str).join(" "));
    }
    return pages.join("\n\n");
  }
  throw new Error("Only .pdf, .docx and .txt files can be read.");
};

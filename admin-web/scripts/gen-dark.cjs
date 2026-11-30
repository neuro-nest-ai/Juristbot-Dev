const fs = require("fs");
const path = require("path");
const root = path.resolve(process.argv[2] || process.cwd());
const postcss = require(path.join(root, "node_modules/postcss"));

const files = [
  "src/component/style/SubscriptionPlans.css",
  "src/component/style/userlist.css",
  "src/component/pages/ConfirmationModal.css",
  "src/component/pages/setting.css",
  "src/component/pages/QuestionChat.css",
  "src/component/pages/MyReferrals.css",
  "src/component/pages/adminChat.css",
  "src/component/login/login.css",
  "src/component/login/otpverify.css",
  "src/component/forgetpassword/forget.css",
];

const NAMED = { white: "#ffffff", black: "#000000" };

function parseColor(str) {
  str = str.trim().toLowerCase();
  if (NAMED[str]) str = NAMED[str];
  let m = str.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }
  m = str.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
    return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
  }
  return null;
}
const lum = (c) => (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
const sat = (c) => (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / 255;
const colorsIn = (v) => (v.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/g) || []).map(parseColor).filter(Boolean);

function prefix(sel) {
  sel = sel.trim();
  if (/^(html|:root)\b/.test(sel)) return null;
  if (/^body\b/.test(sel)) return `[data-theme="dark"] ${sel}`;
  return `[data-theme="dark"] ${sel}`;
}

let out = [
  "/* AUTO-GENERATED: dark-mode overrides for the legacy page stylesheets.",
  "   Light mode is untouched. Regenerate if those CSS files change a lot. */",
  "",
];
let count = 0;

for (const rel of files) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const ast = postcss.parse(fs.readFileSync(file, "utf8"));
  const chunk = [];
  ast.walkRules((rule) => {
    if (rule.parent && rule.parent.type === "atrule" && /keyframes/.test(rule.parent.name)) return;
    const decls = {};
    rule.walkDecls((d) => (decls[d.prop.toLowerCase()] = d.value));
    const fixes = [];

    // --- backgrounds
    const bgVal = decls["background-color"] || decls["background"];
    let bgIsColored = false;
    if (bgVal && !/var\(/.test(bgVal)) {
      const cs = colorsIn(bgVal);
      if (cs.length) {
        const light = cs.every((c) => lum(c) > 0.86 || c.a < 0.15);
        if (light) {
          const veryWhite = cs.every((c) => lum(c) > 0.97 && sat(c) < 0.05);
          fixes.push(`background-color: var(${veryWhite ? "--surface" : "--surface-3"}) !important`);
          if (/gradient|url\(/.test(bgVal)) fixes.push("background-image: none !important");
        } else if (cs.some((c) => lum(c) > 0.25 && c.a > 0.5)) {
          bgIsColored = true; // amber / red buttons etc. keep their own text colour
        }
      }
    }

    // --- text colour
    const col = decls["color"];
    if (col && !/var\(/.test(col) && !bgIsColored) {
      const c = colorsIn(col)[0];
      if (c && c.a > 0.3 && sat(c) < 0.25) {
        const L = lum(c);
        if (L < 0.3) fixes.push("color: var(--text) !important");
        else if (L < 0.62) fixes.push("color: var(--text-2) !important");
      }
    }

    // --- borders
    for (const prop of ["border", "border-color", "border-top", "border-bottom", "border-left", "border-right"]) {
      const v = decls[prop];
      if (v && !/var\(/.test(v) && colorsIn(v).some((c) => sat(c) < 0.2)) {
        const side = prop === "border" || prop === "border-color" ? "" : prop.replace("border", "");
        fixes.push(`border${side}-color: var(--line) !important`);
      }
    }

    // --- box shadows read as glow on dark; soften them
    if (decls["box-shadow"] && /rgba?\(/.test(decls["box-shadow"]) && fixes.length) {
      fixes.push("box-shadow: var(--shadow-1) !important");
    }

    if (!fixes.length) return;
    const sels = rule.selectors.map(prefix).filter(Boolean);
    if (!sels.length) return;
    chunk.push(`${sels.join(",\n")} {\n  ${[...new Set(fixes)].join(";\n  ")};\n}`);
    count++;
  });
  if (chunk.length) out.push(`/* ---- ${rel} ---- */`, ...chunk, "");
}

fs.writeFileSync(path.join(root, "src/styles/legacy-dark.css"), out.join("\n"));
console.log("rules written:", count);

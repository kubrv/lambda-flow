import fs from "node:fs";

const path = "src/styles/global.css";
let css = fs.readFileSync(path, "utf8");

const markerN = "*,\n*::before";
const markerR = "*,\r\n*::before";
const idx =
  css.indexOf(markerR) >= 0 ? css.indexOf(markerR) : css.indexOf(markerN);
if (idx < 0) {
  console.error("marker not found");
  process.exit(1);
}
const rest = css.slice(idx);

const tokens = `/* Design tokens — light default, dark via data-theme */
:root,
html[data-theme="light"] {
  --bg: #f5f6f8;
  --surface: #ffffff;
  --surface-2: #eef1f4;
  --surface-3: #e4e8ed;
  --text: #18212b;
  --muted: #5a6876;
  --accent: #1b5f8a;
  --accent-2: #154c6e;
  --accent-soft: rgba(27, 95, 138, 0.1);
  --accent-soft-2: rgba(27, 95, 138, 0.16);
  --border: rgba(24, 33, 43, 0.12);
  --border-strong: rgba(24, 33, 43, 0.2);
  --danger: #b42318;
  --danger-soft: rgba(180, 35, 24, 0.1);
  --ok: #067647;
  --ok-soft: rgba(6, 118, 71, 0.1);
  --on-accent: #ffffff;
  --shadow: 0 1px 2px rgba(24, 33, 43, 0.05), 0 8px 24px rgba(24, 33, 43, 0.06);
  --shadow-lg: 0 12px 32px rgba(24, 33, 43, 0.1);
  --header-bg: rgba(245, 246, 248, 0.92);
  --past-bg: #e7ebf0;
  --past-text: #7a8794;
  --radius: 8px;
  --radius-lg: 12px;
  --font-ui: "Source Sans 3", "Segoe UI", sans-serif;
  --font-display: "Source Sans 3", "Segoe UI", sans-serif;
  /* aliases legados */
  --ink: var(--bg);
  --ink-2: var(--surface);
  --ink-3: var(--surface-2);
  --cyan: var(--accent);
  --cyan-2: var(--accent-2);
  --line: var(--border);
  --glow: transparent;
  --panel-bg: var(--surface);
  --panel-border: var(--border);
  --body-bg: var(--bg);
}

html[data-theme="dark"] {
  --bg: #121820;
  --surface: #1a222c;
  --surface-2: #222c38;
  --surface-3: #2a3644;
  --text: #e8eef2;
  --muted: #8fa3b0;
  --accent: #4aa3c8;
  --accent-2: #3a8aab;
  --accent-soft: rgba(74, 163, 200, 0.14);
  --accent-soft-2: rgba(74, 163, 200, 0.22);
  --border: rgba(255, 255, 255, 0.1);
  --border-strong: rgba(255, 255, 255, 0.18);
  --danger: #e57373;
  --danger-soft: rgba(229, 115, 115, 0.14);
  --ok: #6bcf9a;
  --ok-soft: rgba(107, 207, 154, 0.14);
  --on-accent: #0b141c;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 8px 24px rgba(0, 0, 0, 0.28);
  --shadow-lg: 0 16px 40px rgba(0, 0, 0, 0.45);
  --header-bg: rgba(18, 24, 32, 0.92);
  --past-bg: rgba(0, 0, 0, 0.35);
  --past-text: rgba(200, 220, 230, 0.45);
  --radius: 8px;
  --radius-lg: 12px;
  --font-ui: "Source Sans 3", "Segoe UI", sans-serif;
  --font-display: "Source Sans 3", "Segoe UI", sans-serif;
  --ink: var(--bg);
  --ink-2: var(--surface);
  --ink-3: var(--surface-2);
  --cyan: var(--accent);
  --cyan-2: var(--accent-2);
  --line: var(--border);
  --glow: transparent;
  --panel-bg: var(--surface);
  --panel-border: var(--border);
  --body-bg: var(--bg);
}

`;

css = tokens + rest;

const reps = [
  [
    /rgba\(\s*3,\s*16,\s*24,\s*0\.(?:96|9|85|8|75|72|7|65|6|55|5|45|4|35|3|25|2|15|1)\s*\)/g,
    "var(--surface-2)",
  ],
  [
    /rgba\(\s*6,\s*24,\s*34,\s*0\.(?:9|85|8|75|7|65|6|55|5|45|4|35)\s*\)/g,
    "var(--surface-2)",
  ],
  [
    /rgba\(\s*10,\s*36,\s*48,\s*0\.(?:9|85|8|75|7|65|6|55|5|45|4)\s*\)/g,
    "var(--surface-2)",
  ],
  [
    /rgba\(\s*56,\s*232,\s*255,\s*0\.(?:55|5|45|4|35|3|28|25|22|2|18|16|14|12|1|08|07|06|04)\s*\)/g,
    "var(--accent-soft)",
  ],
  [/#38e8ff/gi, "var(--accent)"],
  [/#00c2d8/gi, "var(--accent-2)"],
  [/#e8fbff/gi, "var(--text)"],
  [/#7fb4c2/gi, "var(--muted)"],
  [/background:\s*#031018;/g, "background: var(--surface);"],
  [/color:\s*#031018;/g, "color: var(--on-accent);"],
  [
    /linear-gradient\(\s*135deg,\s*var\(--cyan\),\s*var\(--cyan-2\)\s*\)/g,
    "var(--accent)",
  ],
  [
    /linear-gradient\(\s*165deg,\s*#0a2430\s*0%,\s*#061820\s*100%\s*\)/g,
    "var(--surface)",
  ],
];

for (const [re, to] of reps) css = css.replace(re, to);

fs.writeFileSync(path, css);
console.log("ok", css.length);

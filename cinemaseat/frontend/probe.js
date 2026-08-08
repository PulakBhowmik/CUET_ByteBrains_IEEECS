// Probe Vite dev server — saves results to probe.log to avoid PowerShell hangs
const targets = [
  "/",
  "/src/main.jsx",
  "/src/App.jsx",
  "/src/App.css",
  "/src/index.css",
  "/src/api.js",
];
const lines = [];
for (const t of targets) {
  try {
    const r = await fetch("http://127.0.0.1:5173" + t);
    const body = await r.text();
    lines.push(`${r.status}  ${t}  ${body.length}b`);
  } catch (e) {
    lines.push(`ERR  ${t}  ${e.message}`);
  }
}
const fs = await import("node:fs");
fs.writeFileSync("probe.log", lines.join("\n") + "\n");
console.log(lines.join("\n"));
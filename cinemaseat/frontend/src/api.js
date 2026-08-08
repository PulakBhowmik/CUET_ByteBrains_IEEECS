// PART 76 — single API base URL
// In dev, Vite proxies /api → http://localhost:8090 (see vite.config.js),
// so the browser uses a same-origin path and avoids CORS.
// In prod (PART 79), nginx on :8090 serves the SPA + API on the same origin,
// so /api also hits nginx directly. The ":8080 held by MTAgentService" note
// still applies to the upstream nginx port, not to anything the browser sees.
export const API = "/api";

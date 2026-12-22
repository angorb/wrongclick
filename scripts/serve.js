// Serves the demo page and the browser test fixtures, with a mock feedback endpoint.
//
// It also answers proxy requests ("GET http://erp.test/... HTTP/1.1"). The tests use it as
// their browser's proxy, so any made-up *.test host name reaches this server. That gives us
// several origins and plain HTTP on a non-localhost name without editing a hosts file.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const PORT = Number(process.env.PORT ?? 4321);

const PUBLIC_FOLDERS = ["/dist/", "/demo/", "/test/fixtures/"];
const MAX_REPORTS = 20;

/** The latest reports, newest first. The demo page shows them. */
const reports = [];

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
};

/** Pages in an old encoding have it in their name (L9). */
const OLD_ENCODING = ".windows-1252.html";

const STRICT_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "frame-src http://*.test",
].join("; ");

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const path = normalize(decodeURIComponent(url.pathname));

  if (path === "/health") {
    response.end("ok");
    return;
  }
  if (path === "/") {
    response.writeHead(302, { Location: "/demo/index.html" }).end();
    return;
  }
  if (path.startsWith("/api/")) {
    await answerApi(path, request, response);
    return;
  }
  if (!PUBLIC_FOLDERS.some((folder) => path.startsWith(folder))) {
    response.writeHead(404).end("Not found");
    return;
  }

  try {
    const body = await readFile(join(ROOT, path));
    response.writeHead(200, {
      "Content-Type": path.endsWith(OLD_ENCODING)
        ? "text/html; charset=windows-1252"
        : (CONTENT_TYPES[extname(path)] ?? "application/octet-stream"),
      "Content-Security-Policy": STRICT_CSP,
      "Cache-Control": "no-store",
      // Without this, Chrome ignores document.domain, which some old applications rely on (L7).
      "Origin-Agent-Cluster": "?0",
    });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Serving on http://localhost:${PORT}`));

/** The mock endpoint, and variants that fail in every way a real one can. */
async function answerApi(path, request, response) {
  if (path === "/api/reports") {
    response.writeHead(200, { "Content-Type": CONTENT_TYPES[".json"] });
    response.end(JSON.stringify(reports));
    return;
  }

  let body = "";
  for await (const chunk of request) body += chunk;

  switch (path) {
    case "/api/feedback":
      try {
        reports.unshift(JSON.parse(body));
      } catch {
        response.writeHead(400).end("Not JSON");
        return;
      }
      reports.length = Math.min(reports.length, MAX_REPORTS);
      response.writeHead(204).end();
      return;
    case "/api/error":
      response.writeHead(500).end("Something broke");
      return;
    case "/api/redirect":
      // What an expired session looks like. /health stands in for a login page that returns 200.
      response.writeHead(302, { Location: "/health" }).end();
      return;
    case "/api/slow":
      setTimeout(() => response.writeHead(204).end(), 60_000).unref();
      return;
    default:
      response.writeHead(404).end("Not found");
  }
}

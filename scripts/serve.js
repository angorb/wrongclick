// Serves the repository to the browser tests.
//
// It also answers proxy requests ("GET http://erp.test/... HTTP/1.1"). The tests use it as
// their browser's proxy, so any made-up *.test host name reaches this server. That gives us
// several origins and plain HTTP on a non-localhost name without editing a hosts file.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const PORT = Number(process.env.PORT ?? 4321);

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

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
  if (!path.startsWith("/dist/") && !path.startsWith("/test/fixtures/")) {
    response.writeHead(404).end("Not found");
    return;
  }

  try {
    const body = await readFile(join(ROOT, path));
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[extname(path)] ?? "application/octet-stream",
      "Content-Security-Policy": STRICT_CSP,
      "Cache-Control": "no-store",
    });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Serving on http://localhost:${PORT}`));

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApiRequest } from "../cloudflare/api";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const port = Number(process.env.PORT || 8888);

// Bun carga .env automáticamente. En local no disparamos builds de producción.
const runtimeEnv: Record<string, unknown> = { ...process.env };
delete runtimeEnv.CLOUDFLARE_DEPLOY_HOOK;
runtimeEnv.ALLOWED_ORIGIN = `http://localhost:${port}`;
runtimeEnv.CONTEXT = "dev";

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json"
};

function fileResponse(file: string): Response | null {
  if (!file.startsWith(dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return null;
  }
  const ext = path.extname(file).toLowerCase();
  return new Response(Bun.file(file), {
    headers: {
      "Content-Type": types[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    }
  });
}

Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApiRequest({
          request,
          env: runtimeEnv,
          waitUntil: () => {}
        });
      } catch (error) {
        console.error("API error", error);
        return Response.json(
          { ok: false, error: { code: "LOCAL", message: "Error local" } },
          { status: 500 }
        );
      }
    }

    if (url.pathname === "/admin" || url.pathname === "/admin/" || url.pathname.startsWith("/admin/")) {
      const direct = fileResponse(path.join(dist, url.pathname));
      if (direct) return direct;
      const index = fileResponse(path.join(dist, "admin", "index.html"));
      if (index) return index;
    }

    const candidate = path.normalize(
      path.join(dist, url.pathname === "/" ? "index.html" : url.pathname)
    );
    const file = fileResponse(candidate);
    if (file) return file;
    const notFound = fileResponse(path.join(dist, "404.html"));
    return notFound || new Response("No encontrado", { status: 404 });
  }
});

console.log(`Servidor local (tienda + API) en http://localhost:${port}`);

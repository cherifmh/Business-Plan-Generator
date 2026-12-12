import { publicFiles } from "./render.mjs";

const application = new Set(["/app", "/a-propos", "/guide"]);
const mimeTypes = { ".html": "text/html", ".xml": "application/xml", ".txt": "text/plain" };

export function publicSite() {
  let files;
  function middleware(server, preview = false) {
    server.middlewares.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      const request = new URL(req.url, "http://localhost");
      const normalized = request.pathname.replace(/\/+$/, "") || "/";
      if (application.has(normalized)) {
        if (normalized !== request.pathname) {
          res.writeHead(308, { Location: normalized + request.search });
          return res.end();
        }
        res.setHeader("X-Robots-Tag", "noindex, follow");
        req.url = "/app.html" + request.search;
        return next();
      }
      const file = normalized === "/" ? "index.html" :
        /\.(xml|txt|html)$/.test(normalized) ? normalized.slice(1) : normalized.slice(1) + ".html";
      const output = files.get(file);
      if (!output && (normalized.includes(".") || normalized.startsWith("/@") || normalized.startsWith("/src/"))) return next();
      if (output && normalized !== request.pathname) {
        res.writeHead(308, { Location: normalized + request.search });
        return res.end();
      }
      if (output && file !== "404.html" && preview) {
        req.url = "/" + file + request.search;
        return next();
      }
      const extension = output ? file.slice(file.lastIndexOf(".")) : ".html";
      res.writeHead(output && file !== "404.html" ? 200 : 404, { "Content-Type": mimeTypes[extension] + "; charset=utf-8" });
      res.end(req.method === "HEAD" ? undefined : output ?? files.get("404.html"));
    });
  }
  return {
    name: "bpg-public-site",
    configResolved() {
      files = publicFiles(process.env, "/seo/credit.ts");
    },
    configureServer: middleware,
    configurePreviewServer(server) {
      middleware(server, true);
    },
    generateBundle(_options, bundle) {
      const credit = Object.values(bundle).find((file) => file.type === "chunk" && file.isEntry && file.name === "credit");
      if (!credit) this.error("Entrée du simulateur de crédit introuvable");
      for (const [fileName, source] of publicFiles(process.env, "/" + credit.fileName)) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}

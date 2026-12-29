import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build, defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** Runs the same server code as Vercel (api/index.ts) inside `npm run dev`. */
function localApi(): Plugin {
  return {
    name: "local-api",
    configureServer(server) {
      Object.assign(process.env, loadEnv("development", process.cwd(), ["DATABASE_URL", "SMTP_", "MAIL_", "SITE_URL", "ADMIN_", "LOCAL_DB"]));
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const { handle } = await server.ssrLoadModule("/server/app.ts");
          const r: Response = await handle(
            new Request(`http://${req.headers.host}${req.url}`, {
              method: req.method,
              headers: Object.entries(req.headers).filter(([, v]) => typeof v === "string") as [string, string][],
              body: req.method === "GET" || !chunks.length ? undefined : new Uint8Array(Buffer.concat(chunks)),
            }),
          );
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await r.arrayBuffer()));
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

/**
 * Puts the words of the privacy and terms pages into their own HTML files when the site is built. Google's checker
 * doesn't always run the site's scripts, and without them it would see an empty page. In a browser the app takes over as usual.
 */
function legalPages(): Plugin {
  let out = "";
  return {
    name: "legal-pages",
    apply: "build",
    configResolved(c) { out = resolve(c.root, c.build.outDir); },
    async closeBundle() {
      const tmp = mkdtempSync(join(tmpdir(), "legal-"));
      try {
        await build({ configFile: false, plugins: [react()], logLevel: "error", publicDir: false, ssr: { noExternal: true },
          build: { ssr: "src/legalHtml.tsx", outDir: tmp, emptyOutDir: true, rollupOptions: { output: { entryFileNames: "legal.mjs" } } } });
        const { legalHtml } = await import(pathToFileURL(join(tmp, "legal.mjs")).href);
        const shell = readFileSync(join(out, "index.html"), "utf8");
        for (const [path, page] of Object.entries(legalHtml() as Record<string, { title: string; body: string }>)) {
          const html = shell.replace(/<title>.*?<\/title>/, () => `<title>${page.title}</title>`).replace('<div id="root"></div>', () => `<div id="root">${page.body}</div>`);
          if (!html.includes(page.body)) throw new Error("index.html has no empty root to fill");
          mkdirSync(join(out, path), { recursive: true });
          writeFileSync(join(out, path, "index.html"), html);
        }
      } finally { rmSync(tmp, { recursive: true, force: true }); }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({ plugins: [react(), localApi(), legalPages()], server: { watch: { ignored: ["**/.data/**"] } } });

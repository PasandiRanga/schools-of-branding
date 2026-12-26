import { defineConfig, loadEnv, type Plugin } from "vite";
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

// https://vite.dev/config/
export default defineConfig({ plugins: [react(), localApi()], server: { watch: { ignored: ["**/.data/**"] } } });

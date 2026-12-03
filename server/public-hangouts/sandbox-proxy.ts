import type { Express } from "express";
import { createProxyMiddleware } from "http-proxy-middleware";

/** A separate realm: requests never pass through legacy sessions, auth or storage. */
export function registerSandboxProxy(app: Express) {
  if (process.env.NODE_ENV === "production") return;
  app.use("/__v3-sandbox", createProxyMiddleware({
    target: "http://127.0.0.1:3001",
    changeOrigin: false,
    xfwd: true,
    // Express removes the mount prefix before handing requests to the proxy.
    pathRewrite: path => path,
    on: { error: (_err, _req, res) => {
      if ("writeHead" in res && !res.headersSent) {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: "The isolated Public Hangouts sandbox is not running." }));
      }
    } },
  }));
}

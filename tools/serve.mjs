#!/usr/bin/env node
/**
 * Coil — dev/validation static server. Serves dist/ (or another dir) over
 * HTTP, optionally mounted under a sub-path prefix to prove the build works
 * at any base path. Not part of the game build.
 *
 * Usage: node tools/serve.mjs [dir] [port] [prefix]
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, resolve, extname, normalize } from "node:path";

const dir = resolve(process.argv[2] ?? "dist");
const port = Number(process.argv[3] ?? 8734);
const prefix = process.argv[4] ?? "/";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".mid": "audio/midi",
  ".json": "application/json",
  ".webm": "video/webm",
};

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    if (prefix !== "/") {
      if (!path.startsWith(prefix)) {
        res.writeHead(404).end("outside prefix");
        return;
      }
      path = path.slice(prefix.length) || "/";
    }
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(dir, path));
    if (!file.startsWith(dir)) {
      res.writeHead(403).end("forbidden");
      return;
    }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(port, () => {
  console.log(`serving ${dir} at http://127.0.0.1:${port}${prefix}`);
});

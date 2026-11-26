// Serves the browser files. Only these top-level folders are public; everything else is 404.
import { readFile } from "node:fs/promises";
import { join, normalize, extname, sep } from "node:path";

const PUBLIC_DIRS = ["client", "framework", "shared"];

const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
};

export function createStaticHandler(rootDir) {
    return async function serveStatic(req, res) {
        if (req.method !== "GET" && req.method !== "HEAD") {
            res.writeHead(405).end();
            return;
        }

        let pathname;
        try {
            pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
        } catch {
            res.writeHead(400).end();
            return;
        }
        if (pathname === "/") {
            pathname = "/client/index.html";
        }

        // normalize, then refuse anything that escapes a public folder
        const relative = normalize(pathname).replace(/^[/\\]+/, "");
        const top = relative.split(/[/\\]/)[0];
        if (!PUBLIC_DIRS.includes(top) || relative.split(sep).includes("..")) {
            res.writeHead(404).end("Not found");
            return;
        }

        try {
            const body = await readFile(join(rootDir, relative));
            res.writeHead(200, {
                "Content-Type": TYPES[extname(relative)] || "application/octet-stream",
                "Cache-Control": "no-cache",
            });
            res.end(req.method === "HEAD" ? undefined : body);
        } catch {
            res.writeHead(404).end("Not found");
        }
    };
}

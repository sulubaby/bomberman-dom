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
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".ttf": "font/ttf",
    ".txt": "text/plain; charset=utf-8",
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
            const type = TYPES[extname(relative)] || "application/octet-stream";
            // byte ranges, so <audio> can stream and loop the music files
            const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
            if (range && (range[1] || range[2])) {
                let start = range[1] ? Number(range[1]) : body.length - Number(range[2]);
                let end = range[1] && range[2] ? Number(range[2]) : body.length - 1;
                start = Math.max(0, start);
                end = Math.min(end, body.length - 1);
                if (start > end) {
                    res.writeHead(416, { "Content-Range": `bytes */${body.length}` }).end();
                    return;
                }
                res.writeHead(206, {
                    "Content-Type": type,
                    "Content-Range": `bytes ${start}-${end}/${body.length}`,
                    "Content-Length": end - start + 1,
                    "Accept-Ranges": "bytes",
                    "Cache-Control": "no-cache",
                });
                res.end(req.method === "HEAD" ? undefined : body.subarray(start, end + 1));
                return;
            }
            res.writeHead(200, { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-cache" });
            res.end(req.method === "HEAD" ? undefined : body);
        } catch {
            res.writeHead(404).end("Not found");
        }
    };
}

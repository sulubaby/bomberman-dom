// A small WebSocket server (RFC 6455) on top of Node's http module.
// No dependencies: the handshake is one SHA-1 hash, and the rest is reading/writing frames.
//
// Supports what the game needs: text messages (JSON), fragmented messages, ping/pong and close.
// Binary messages are rejected (close code 1003).

import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_MESSAGE_BYTES = 64 * 1024;

const OP_CONTINUATION = 0x0;
const OP_TEXT = 0x1;
const OP_BINARY = 0x2;
const OP_CLOSE = 0x8;
const OP_PING = 0x9;
const OP_PONG = 0xa;

function acceptKey(key) {
    return createHash("sha1").update(key + GUID).digest("base64");
}

function frame(opcode, payload) {
    const len = payload.length;
    let header;
    if (len < 126) {
        header = Buffer.alloc(2);
        header[1] = len;
    } else if (len < 65536) {
        header = Buffer.alloc(4);
        header[1] = 126;
        header.writeUInt16BE(len, 2);
    } else {
        header = Buffer.alloc(10);
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
    }
    header[0] = 0x80 | opcode; // FIN + opcode; server frames are never masked
    return Buffer.concat([header, payload]);
}

export class WebSocketConnection extends EventEmitter {
    constructor(socket) {
        super();
        this.socket = socket;
        this.open = true;
        this.buffer = Buffer.alloc(0);
        this.fragments = [];
        this.fragmentBytes = 0;
        this.alive = true; // set back to true by any frame from the client (heartbeat)

        socket.setNoDelay(true); // small game messages must not wait for Nagle
        socket.on("data", (chunk) => this.onData(chunk));
        socket.on("close", () => this.finish());
        socket.on("error", () => this.finish());
    }

    send(text) {
        if (!this.open) {
            return;
        }
        this.socket.write(frame(OP_TEXT, Buffer.from(text, "utf8")));
    }

    ping() {
        if (this.open) {
            this.socket.write(frame(OP_PING, Buffer.alloc(0)));
        }
    }

    // drop the connection without a closing handshake (dead or misbehaving peer)
    terminate() {
        this.socket.destroy();
        this.finish();
    }

    close(code = 1000, reason = "") {
        if (!this.open) {
            return;
        }
        const body = Buffer.alloc(2 + Buffer.byteLength(reason));
        body.writeUInt16BE(code, 0);
        body.write(reason, 2);
        this.socket.write(frame(OP_CLOSE, body));
        this.socket.end();
        // if the peer never finishes the closing handshake, cut the TCP connection anyway
        setTimeout(() => this.socket.destroy(), 2000).unref();
        this.finish();
    }

    finish() {
        if (!this.open) {
            return;
        }
        this.open = false;
        this.emit("close");
    }

    onData(chunk) {
        this.alive = true;
        this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;

        // a chunk can hold several frames, or only part of one
        while (this.open) {
            const parsed = this.readFrame();
            if (!parsed) {
                return;
            }
            this.handleFrame(parsed);
        }
    }

    readFrame() {
        const buf = this.buffer;
        if (buf.length < 2) {
            return null;
        }

        const fin = (buf[0] & 0x80) !== 0;
        const opcode = buf[0] & 0x0f;
        const masked = (buf[1] & 0x80) !== 0;
        let len = buf[1] & 0x7f;
        let offset = 2;

        if (len === 126) {
            if (buf.length < 4) return null;
            len = buf.readUInt16BE(2);
            offset = 4;
        } else if (len === 127) {
            if (buf.length < 10) return null;
            const big = buf.readBigUInt64BE(2);
            if (big > BigInt(MAX_MESSAGE_BYTES)) {
                this.close(1009, "message too big");
                return null;
            }
            len = Number(big);
            offset = 10;
        }

        if (len > MAX_MESSAGE_BYTES) {
            this.close(1009, "message too big");
            return null;
        }
        if (!masked) {
            // RFC 6455: every client frame must be masked
            this.close(1002, "unmasked frame");
            return null;
        }
        if (buf.length < offset + 4 + len) {
            return null;
        }

        const mask = buf.subarray(offset, offset + 4);
        const payload = Buffer.from(buf.subarray(offset + 4, offset + 4 + len));
        for (let i = 0; i < payload.length; i++) {
            payload[i] ^= mask[i & 3];
        }

        this.buffer = buf.subarray(offset + 4 + len);
        return { fin, opcode, payload };
    }

    handleFrame({ fin, opcode, payload }) {
        switch (opcode) {
            case OP_TEXT:
            case OP_CONTINUATION: {
                if (opcode === OP_TEXT) {
                    this.fragments = [];
                    this.fragmentBytes = 0;
                }
                this.fragments.push(payload);
                this.fragmentBytes += payload.length;
                if (this.fragmentBytes > MAX_MESSAGE_BYTES) {
                    this.close(1009, "message too big");
                    return;
                }
                if (fin) {
                    const text = Buffer.concat(this.fragments).toString("utf8");
                    this.fragments = [];
                    this.fragmentBytes = 0;
                    this.emit("message", text);
                }
                return;
            }
            case OP_BINARY:
                this.close(1003, "text only");
                return;
            case OP_PING:
                this.socket.write(frame(OP_PONG, payload));
                return;
            case OP_PONG:
                return;
            case OP_CLOSE:
                this.close(1000);
                return;
            default:
                this.close(1002, "unknown opcode");
        }
    }
}

// Attach to an http.Server. Calls onConnection(ws, request) for every upgraded socket on `path`.
//
// Heartbeat: every `heartbeatMs` the server pings each client. A client that sent nothing at all
// (not even the automatic pong) since the previous ping is considered dead and is dropped, which
// fires its "close" event so the lobby/game can remove the player.
export function attachWebSocket(server, path, onConnection, { heartbeatMs = 15_000 } = {}) {
    const connections = new Set();

    const timer = setInterval(() => {
        for (const ws of connections) {
            if (!ws.open) {
                continue;
            }
            if (!ws.alive) {
                ws.terminate();
                continue;
            }
            ws.alive = false;
            ws.ping();
        }
    }, heartbeatMs);
    timer.unref();
    server.on("close", () => clearInterval(timer));

    server.on("upgrade", (req, socket, head) => {
        socket.on("error", () => socket.destroy()); // a client that vanishes must not crash the server
        const pathname = req.url.split("?")[0]; // not new URL(): it throws on addresses like "//"
        const key = req.headers["sec-websocket-key"];

        if (pathname !== path
            || (req.headers.upgrade || "").toLowerCase() !== "websocket"
            || !key) {
            socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
            return;
        }

        socket.write(
            "HTTP/1.1 101 Switching Protocols\r\n"
            + "Upgrade: websocket\r\n"
            + "Connection: Upgrade\r\n"
            + `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`
        );

        const ws = new WebSocketConnection(socket);
        connections.add(ws);
        socket.on("close", () => connections.delete(ws)); // keep until the TCP socket is really gone
        onConnection(ws, req);
        if (head && head.length) {
            // bytes the client sent right after the handshake, in the same TCP packet
            ws.onData(head);
        }
    });

    return {
        // drop every open WebSocket (used when shutting the server down)
        closeAll() {
            for (const ws of connections) ws.terminate();
        },
    };
}

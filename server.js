const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");
const http = require("http");
const https = require("https");
const express = require("express");
const path = require("path");
const { Readable } = require("stream");
const { server: wisp } = require("@mercuryworkshop/wisp-js/server");

const app = express();
const PORT = process.env.PORT || 8080;

// CORS headers for cross-origin static frontends (Surge / Netlify / Cloudflare Pages)
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const AI_FALLBACK_MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b",
  "poolside/laguna-xs-2.1",
  "nvidia/nemotron-3.5-super-vl-120b-a12b",
  "nvidia/nemotron-3.5-lightning-30b-a3b",
];

// Secure NVIDIA NIM OpenAI-compatible relay (/ai/v1/*) with automatic fallback on DEGRADED/410/404 models
app.use("/ai/v1", express.raw({ type: "*/*", limit: "10mb" }), async (req, res) => {
  try {
    const clientAuth = req.headers.authorization;
    const serverKey = process.env.NVIDIA_API_KEY;
    const authHeader =
      clientAuth && clientAuth.trim() && clientAuth.trim() !== "Bearer"
        ? clientAuth
        : serverKey
          ? `Bearer ${serverKey}`
          : null;

    if (!authHeader) {
      return res.status(500).json({ error: { message: "NVIDIA_API_KEY is not configured on the server." } });
    }

    const targetUrl = `https://integrate.api.nvidia.com/v1${req.url}`;
    const headers = {
      Authorization: authHeader,
      Accept: req.headers.accept || "application/json",
    };
    if (req.headers["content-type"]) {
      headers["Content-Type"] = req.headers["content-type"];
    }

    const isChatCompletions =
      req.method === "POST" && /^\/chat\/completions(\?|$)/.test(req.url);

    let parsedBody = null;
    if (isChatCompletions && req.body && req.body.length > 0) {
      try {
        parsedBody = JSON.parse(req.body.toString("utf8"));
      } catch {}
    }

    const tryModels = parsedBody?.model
      ? [parsedBody.model, ...AI_FALLBACK_MODELS.filter((m) => m !== parsedBody.model)]
      : [null];

    let upstream = null;
    let lastErrorText = null;

    for (let i = 0; i < tryModels.length; i++) {
      const m = tryModels[i];
      const fetchOpts = { method: req.method, headers };
      if (parsedBody && m) {
        fetchOpts.body = JSON.stringify({ ...parsedBody, model: m });
      } else if (req.method !== "GET" && req.method !== "HEAD" && req.body && req.body.length > 0) {
        fetchOpts.body = req.body;
      }

      upstream = await fetch(targetUrl, fetchOpts);
      if (upstream.ok || !parsedBody || i === tryModels.length - 1) {
        break;
      }

      if ([400, 404, 410, 500, 502, 503].includes(upstream.status)) {
        lastErrorText = await upstream.text().catch(() => "");
        if (
          upstream.status === 404 ||
          upstream.status === 410 ||
          upstream.status >= 500 ||
          /DEGRADED|not found|cannot be invoked/i.test(lastErrorText)
        ) {
          console.log(`[ai-relay] Model ${m} failed (${upstream.status}), falling back...`);
          continue;
        }
        // Non-degraded 400 (e.g. bad payload): return as-is
        res.status(upstream.status);
        const ct = upstream.headers.get("content-type");
        if (ct) res.setHeader("Content-Type", ct);
        return res.send(lastErrorText);
      }
      break;
    }

    res.status(upstream.status);
    const ct = upstream.headers.get("content-type");
    if (ct) res.setHeader("Content-Type", ct);

    if (upstream.body) {
      Readable.fromWeb(upstream.body).pipe(res);
    } else {
      res.end();
    }
  } catch (err) {
    console.error("AI proxy error:", err);
    if (!res.headersSent) {
      res.status(502).json({ error: { message: "AI relay error: " + err.message } });
    }
  }
});

function httpRequestIPv4(targetUrl, method, headers, bodyBuf, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const mod = u.protocol === "https:" ? https : http;
    const reqHeaders = { ...headers };
    if (bodyBuf && bodyBuf.length > 0) {
      reqHeaders["Content-Length"] = String(bodyBuf.length);
    }
    const r = mod.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === "https:" ? 443 : 80),
        path: u.pathname + u.search,
        method,
        headers: reqHeaders,
        family: 4,
        timeout: 15000,
      },
      (res) => {
        if (
          redirectsLeft > 0 &&
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).href;
          const nextMethod = res.statusCode === 303 ? "GET" : method;
          const nextBody = res.statusCode === 303 ? null : bodyBuf;
          httpRequestIPv4(nextUrl, nextMethod, headers, nextBody, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode || 502,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      }
    );
    r.on("timeout", () => {
      r.destroy(new Error("Upstream timeout"));
    });
    r.on("error", reject);
    if (bodyBuf && bodyBuf.length > 0) r.write(bodyBuf);
    r.end();
  });
}

// Geometry Dash online levels / songs relay (/gd-proxy?url=...)
app.all("/gd-proxy", express.raw({ type: "*/*", limit: "25mb" }), async (req, res) => {
  const t0 = Date.now();
  try {
    const rawTarget = req.query.url;
    if (!rawTarget || typeof rawTarget !== "string" || !/^https?:\/\//i.test(rawTarget)) {
      return res.status(400).send("Missing or invalid url parameter");
    }

    const parsed = new URL(rawTarget);
    const isBoomlings = /(^|\.)boomlings\.com$/i.test(parsed.hostname);
    const headers = {};
    if (isBoomlings && req.method === "POST") {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    } else if (req.headers["content-type"]) {
      headers["Content-Type"] = req.headers["content-type"];
    }
    if (req.headers.range) {
      headers["Range"] = req.headers.range;
    }
    headers["User-Agent"] = isBoomlings
      ? ""
      : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36";

    let bodyBuf = null;
    if (req.method !== "GET" && req.method !== "HEAD" && req.body && req.body.length > 0) {
      bodyBuf = isBoomlings
        ? Buffer.from(req.body.toString("utf8").replace(/\0+$/g, ""), "utf8")
        : req.body;
    }

    const upstream = await httpRequestIPv4(rawTarget, req.method, headers, bodyBuf);
    const buf = upstream.body;
    const safeBodyPreview =
      isBoomlings && bodyBuf
        ? bodyBuf.toString("utf8").replace(/(gjp2?|password)=[^&]*/gi, "$1=***").slice(0, 260)
        : "";
    console.log(
      `[gd-proxy] ${req.method} ${rawTarget} body=${bodyBuf ? bodyBuf.length : 0} -> ${upstream.status} (${buf.length}B, ${Date.now() - t0}ms)` +
      (buf.length <= 64 ? ` resp=${JSON.stringify(buf.toString("utf8"))} reqBody=${JSON.stringify(safeBodyPreview)}` : "")
    );

    res.status(upstream.status);
    if (upstream.headers["content-type"]) res.setHeader("Content-Type", upstream.headers["content-type"]);
    if (upstream.headers["content-range"]) res.setHeader("Content-Range", upstream.headers["content-range"]);
    if (upstream.headers["accept-ranges"]) res.setHeader("Accept-Ranges", upstream.headers["accept-ranges"]);
    res.setHeader("Content-Length", buf.length);
    res.send(buf);
  } catch (err) {
    console.error(`[gd-proxy] ERR (${Date.now() - t0}ms):`, err.message);
    if (!res.headersSent) {
      res.status(502).send("GD proxy error: " + err.message);
    }
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "study-desk-wisp-ai", aiConfigured: Boolean(process.env.NVIDIA_API_KEY) });
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`StudyDesk Wisp + AI server running at http://0.0.0.0:${PORT}`);
});

server.on("upgrade", (req, socket, head) => {
  wisp.routeRequest(req, socket, head);
});

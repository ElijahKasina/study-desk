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

// Secure NVIDIA NIM OpenAI-compatible relay (/ai/v1/*)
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

    const fetchOpts = {
      method: req.method,
      headers,
    };
    if (req.method !== "GET" && req.method !== "HEAD" && req.body && req.body.length > 0) {
      fetchOpts.body = req.body;
    }

    const upstream = await fetch(targetUrl, fetchOpts);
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

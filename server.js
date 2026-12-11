const express = require("express");
const path = require("path");
const { server: wisp } = require("@mercuryworkshop/wisp-js/server");

const app = express();
const PORT = process.env.PORT || 3000;

// Cross-origin headers & clean static serving
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  next();
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "scramjet-wisp" });
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`Scramjet + Wisp server running at http://0.0.0.0:${PORT}`);
  console.log(`Wisp endpoint: ws://localhost:${PORT}/wisp/`);
});

server.on("upgrade", (req, socket, head) => {
  if (req.url && req.url.startsWith("/wisp")) {
    wisp.routeRequest(req, socket, head);
  } else {
    socket.destroy();
  }
});

# Deploy to Render (Frontend + Wisp Backend)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/the123maiac/study-desk)

Deploying to Render runs both the static frontend (`public/`) and your own private Wisp WebSocket backend (`server.js`) at `wss://<your-service>.onrender.com/wisp/`.

## Manual Settings

- **Runtime:** Node
- **Build Command:** `npm install && npm run build`
- **Start Command:** `node server.js`
- **Health Check Path:** `/health`

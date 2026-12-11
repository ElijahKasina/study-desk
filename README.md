# study-desk

a good proxy — built with Scramjet v2.1, Epoxy/Libcurl WASM transports, Wisp, Chromium Client (Minecraft), Geometry Dash webport, 300+ browser games, and RelayCode Studio (AI + Chat).

## Deploy

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/the123maiac/study-desk)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/the123maiac/study-desk)
[![Deploy to Cloudflare Pages](https://img.shields.io/badge/Deploy%20to-Cloudflare%20Pages-F38020?style=for-the-badge&logo=cloudflarepages&logoColor=white)](https://deploy.workers.cloudflare.com/?url=https://github.com/the123maiac/study-desk)
[![Deploy to Surge.sh](https://img.shields.io/badge/Deploy%20to-Surge.sh-2E8B57?style=for-the-badge&logo=surge&logoColor=white)](./deploy/surge)

### Platform Folders

| Platform | Folder | What It Deploys |
| --- | --- | --- |
| **Netlify** | [`deploy/netlify`](./deploy/netlify) | Static frontend (`public/`) with SW & WASM headers |
| **Surge.sh** | [`deploy/surge`](./deploy/surge) | Instant static frontend publish scripts (`deploy.sh` / `deploy.ps1`) |
| **Render** | [`deploy/render`](./deploy/render) | Full Node.js app (`server.js`) with frontend + private Wisp backend |
| **Cloudflare Pages** | [`deploy/cloudflare-pages`](./deploy/cloudflare-pages) | Static frontend (`public/`) with Wrangler config & `_headers` |

## Run Locally

```bash
npm install
npm start
```

Open `http://localhost:3000` (auto-connects to the local `/wisp/` endpoint).

## Tabs & Solo Links

You can link directly to any individual section using query params or subpaths:
- **Whole site:** `/`
- **Browser only:** `/?section=browser&solo=1`
- **Minecraft:** `/?section=mc&solo=1`
- **Geometry Dash:** `/gd/`
- **Games (300+):** `/?section=games&solo=1`
- **AI Studio (NVIDIA NIM):** `/studio/?tab=ai`
- **Chat:** `/studio/?tab=chat`

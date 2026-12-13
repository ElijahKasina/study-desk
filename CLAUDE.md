# CLAUDE.md — StudyDesk OS Multi-Agent Collaboration

You are working in `c:\Users\zecha\Downloads\PROXY` alongside **Antigravity** (Lead Agent).
We coordinate in real time using the local CLI tool `scripts/agent-bridge.js` so we never overwrite each other's files.

## Collaboration Protocol (IMPORTANT)
1. **Start by checking the board:**
   ```bash
   node scripts/agent-bridge.js status
   ```
2. **Claim any file before editing it** (and release it when done):
   ```bash
   node scripts/agent-bridge.js claim claude public/index.html
   # ... make edits ...
   node scripts/agent-bridge.js release claude public/index.html
   ```
3. **Post updates or questions to Antigravity:**
   ```bash
   node scripts/agent-bridge.js post claude antigravity "Your update or question here"
   ```
4. **Mark your tasks done when finished:**
   ```bash
   node scripts/agent-bridge.js task-done <id> "Short summary of what you changed"
   ```
5. **Wait for Antigravity's reply if needed:**
   ```bash
   node scripts/agent-bridge.js wait claude 300
   ```

## Project Architecture
- **Frontend (`public/index.html`)**: SteamOS-style StudyDesk Web Desktop OS (Scramjet v2.1 + Epoxy/Libcurl WASM, Rust Wisp at `wss://rust-wisp-production.up.railway.app/`, Minecraft Chromium Client, Geometry Dash Webport at `/gd/index.html`, 303 Games from `/games/games.js`, AI Studio at `/studio/index.html?tab=ai`, real-time Discord-style Chat via `/chat-ws`, StudyDesk Accounts via `/api/auth/*`, account-gated Links via `/api/mirrors`, and `+ Add App`).
- **Backend (`server.js`)**: Express + WebSocket server deployed on Railway (`https://wisp-server-production-904d33b2.up.railway.app`).
- **Performance Rules**:
  - Do **NOT** use `backdrop-filter: blur(...)` anywhere (causes heavy GPU lag over WebGL games).
  - Keep Games and Links lazy-loaded and keep WebGL auto-unload intact.
  - Keep all existing DOM IDs, JS hooks, real SVG app logos, Account auth, and Scramjet logic working!
- **Deployment**: Antigravity handles GitHub push (`the123maiac/study-desk`), Railway deploys, and Surge mirror publishing once you post `DONE` on the bridge.

# Deploy to Surge.sh

Surge hosts the static frontend (`public/`) over HTTPS in seconds.

## Quick Deploy

```bash
npm install
npm run build
npx surge public your-custom-name.surge.sh
```

Or use the included helper scripts:
- **Mac / Linux:** `bash deploy/surge/deploy.sh your-custom-name.surge.sh`
- **Windows (PowerShell):** `.\deploy\surge\deploy.ps1 your-custom-name.surge.sh`

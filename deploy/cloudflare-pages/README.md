# Deploy to Cloudflare Pages

[![Deploy to Cloudflare Pages](https://img.shields.io/badge/Deploy%20to-Cloudflare%20Pages-F38020?style=for-the-badge&logo=cloudflarepages&logoColor=white)](https://deploy.workers.cloudflare.com/?url=https://github.com/the123maiac/study-desk)

## Dashboard Settings

- **Framework preset:** None
- **Build command:** `npm run build`
- **Build output directory:** `public`

## CLI Deploy (Wrangler)

```bash
npm install
npm run build
npx wrangler pages deploy public --project-name=study-desk
```

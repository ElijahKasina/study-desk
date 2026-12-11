# Deploy to Netlify

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/the123maiac/study-desk)

## Manual / CLI Deploy

```bash
npm install
npm run build
npx netlify-cli deploy --prod --dir=public
```

- **Build command:** `npm run build`
- **Publish directory:** `public`
- Uses the included `netlify.toml` for Service Worker and `.wasm` headers.

#!/usr/bin/env bash
set -e
DOMAIN="${1:-your-study-desk.surge.sh}"
npm install
npm run build
npx surge public "$DOMAIN"

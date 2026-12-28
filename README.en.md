<div align="center">
  <img src="source/web/images/logo-readme.png" alt="Gbcserver Cloudflare logo" width="160">
  <h1>Gbcserver Cloudflare</h1>
  <p>Zero-server, no-credit-card Minecraft player portal, admin console, and plugin backend on Cloudflare Workers Free.</p>
  <p>
    <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/zhenxun321/gbcserver-cloudflare">
      <img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare">
    </a>
  </p>
  <p>
    <a href="README.md">简体中文</a> |
    <a href="https://github.com/zhenxun321/gbcserver-go">Self-Hosted Go Edition (gbcserver-go)</a> |
    <a href="https://github.com/zhenxun321/gbcserver-go/releases">Download GBCPlugin</a> |
    <a href="https://github.com/zhenxun321/gbcserver-plugins">Single-JAR Plugin Edition</a>
  </p>
</div>

**Gbcserver Cloudflare** implements the Gbcserver backend using **TypeScript + Hono + singleton SQLite Durable Object + Workers Static Assets**, built for Minecraft server owners who want to run a player web portal and plugin backend without renting a VPS or managing reverse proxies and TLS certificates.

## Highlights

- **Zero VPS / No Public IP Required**: Any Minecraft server with outbound HTTPS can connect via `GBCPlugin` for whitelist sync, coupon redemption, item catalog sync, and multi-server heartbeats.
- **No Credit Card Needed**: Stores both structured data and media blobs in Cloudflare Workers Free **SQLite Durable Objects** with edge caching by default (optional Cloudflare R2 upgrade supported via `MEDIA_BUCKET`).
- **Full Frontend & Plugin Compatibility**: Serves `source/web/` via Workers Static Assets (unlimited free static requests) and stays protocol-compatible with `GBCPlugin` (9 platform builds covering Bukkit/Spigot/Paper/Purpur/Leaves/Folia `1.8.8–26.4.1`, Sponge `API 7/8/14`, Fabric `1.20.1/1.21.1`, Forge `1.20.1`, NeoForge `1.21.1`) and cross-edition backup ZIPs (`gbcserver-go` v1.1.5+).
- **Free-Tier Friendly**: Sessions, rate limits, verification codes, node heartbeats, and hot leaderboard/shop read caches stay in Durable Object memory to minimize daily SQLite writes.

## Deployment

### Option 1: One-Click Deploy

Click **Deploy to Cloudflare** above, or open:
`https://deploy.workers.cloudflare.com/?url=https://github.com/zhenxun321/gbcserver-cloudflare`

### Option 2: GitHub Fork + Cloudflare Workers Builds (Recommended)

1. Fork `zhenxun321/gbcserver-cloudflare`.
2. In [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Import a repository**, select your fork on the `main` branch.
3. Keep the build command empty and the deploy command as `npx wrangler deploy`, then click **Save and Deploy**.

### Option 3: Local Wrangler CLI

Requires Node.js 20+:

```bash
git clone https://github.com/zhenxun321/gbcserver-cloudflare.git
cd gbcserver-cloudflare
npm install
npx wrangler login
npx wrangler deploy
```

## Connecting `GBCPlugin`

1. Download the matching `GBCPlugin` JAR for your server platform from [gbcserver-go Releases](https://github.com/zhenxun321/gbcserver-go/releases).
2. Open `/admin/` on your Worker domain, create or select a server entry, and generate a `scope=all` plugin token under **Plugin Access**.
3. Configure `plugins/GBCPlugin/config.yml`:

```yaml
api-url: "https://mc.yourdomain.com/plugin-api"
plugin-token: "PASTE_YOUR_PLUGIN_TOKEN"
request-timeout-seconds: 3
```

## Local Development & Verification

```bash
npm install
npm run typecheck
npm test
node scripts/check-i18n.cjs
node scripts/check-contracts.cjs
npm run dev
```

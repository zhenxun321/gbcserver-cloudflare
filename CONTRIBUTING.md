# 开发与协作规范（Contributing Guide）

本规范适用于 `gbcserver-cloudflare` 独立开源仓库的长期维护与协作。所有提交与版本发布均需遵守以下架构约束、安全红线与文档同步门禁，避免代码与文档产生漂移。

## 1. 仓库结构与单一真源

- **Cloudflare Workers 服务端源码**：位于 `cloudflare/src/`（TypeScript + Hono + 单例 SQLite Durable Object `GbcStoreDO`），测试位于 `cloudflare/test/`（基于 `@cloudflare/vitest-plugin` 在真实 `workerd` 运行时执行）。
- **版本号真源**：`package.json` 中的 `version`（如 `1.2.1-cf.1`），并同步更新 `wrangler.jsonc` 中的 `vars.APP_VERSION`。
- **静态前端唯一真源**：`source/web/`（由 `wrangler.jsonc` 的 Workers Static Assets 直接托管，不维护第二份网页副本）。
  - 新增受保护的管理端脚本/样式时，须同步加入 `wrangler.jsonc` 的 `assets.run_worker_first` 与 `cloudflare/src/index.ts` 的受保护资源拦截清单。
- **共享协议契约**：`contracts/protocol_vectors.json` 保存与 `gbcserver-go`（Go 主版本）及 `GBCPlugin` / `GBCServerPlugin`（Java 插件/模组端）共享的协议与业务不变量测试向量，由 `scripts/check-contracts.cjs` 与 `cloudflare/test/contracts_vectors.test.ts` 自动校验。
- **用户文档与接口契约**：
  - `README.md` / `README.en.md`
  - `openapi.yaml`
  - `contracts/README.md` / `contracts/protocol_vectors.json`

## 2. 长期架构与安全红线

1. **零服务器、免绑卡定位**：默认使用 Cloudflare Workers Free 自带的 SQLite Durable Object 存储业务数据与媒体 BLOB（上限 200 MB），不强制要求开通 R2；仅在绑定 `MEDIA_BUCKET` 时自动切换为 R2 存储。
2. **认证与网络边界**：
   - 管理员会话（`X-Admin-Session`）与玩家会话（`X-Web-Session`）严格隔离；管理端静态资源仅允许通过已认证的 `adminPath`（默认 `/admin/`）访问，直接访问 `/admin.html` 等受保护路径须返回 `404`。
   - 管理员 TOTP 时间步在 Durable Object SQLite 中原子消费以防重放；TOTP 二维码必须在本地生成，不得向第三方外发密钥。
   - 除 `GET /healthz`、`GET /api/admin/minecraft-items` 与静态资源外，Web/Admin API 默认采用 POST-only 与请求头 Session。
   - 插件公网入口（默认 `/plugin-api/*`）认证采用每服独立 Bearer Token（推荐 `scope=all`）并绑定 `serverID`，支持 CIDR 白名单与认证失败限流。
   - 白名单预登录坚持 fail-closed；兑换码重试必须复用同一个 `requestId` 实现幂等，跨 `serverID` 禁止核销。
   - 后台更新触发（GitHub 上游同步与 Cloudflare Deploy Hook）必须严格校验仓库 slug、分支名与官方 Deploy Hook HTTPS 域名，防止 SSRF。
3. **前端、I18N 与媒体约束**：
   - 第三方前端依赖须随包本地化并保留许可证文件，避免运行时拉取不可控外链。
   - **I18N 全覆盖红线（强制门禁）**：
     - 凡新增或修改 `source/web/` 下任意 HTML 页面或前端 JS 的用户可见中文文案（含文本节点、`placeholder`/`title`/`aria-label`/`alt`、弹窗/通知/状态模板），必须在同一轮变更中同步补齐 `source/web/i18n-player.js` 或 `source/web/i18n-admin.js` 的英文词条，并执行 `node scripts/check-i18n.cjs` 确保输出 `Total missing i18n strings: 0`。
     - 网页 i18n 仅翻译完整固定文案，不得对动态玩家名、商品名、服务器名执行子串替换；禁止在 `${...}` 动态插值中拼接未翻译的中文短语。
     - `i18n-admin.js` 中精确词条与具名确认模板必须放在通用兜底模板之前，避免截断成中英混杂文案。
   - **头像与媒体约束**：单玩家仅保留 1 个头像文件并覆盖清理旧头像与边缘缓存；前端 Canvas 压缩至 `<= 256px`（WebP/JPEG），服务端校验大小上限（头像 `<= 256 KB`、商品图 `<= 512 KB`）。
   - **跨端备份互通**：导出/导入的完整备份 ZIP 须保持与 `gbcserver-go` v1.1.5+ 的 `data.json` 跨端格式双向兼容。
4. **多端协作与同步规范**：
   - 本仓库默认主分支为 `main`，负责 Cloudflare Workers 独立版本的维护与发布；通用功能与前端/契约改动优先在 `gbcserver-go` `main` 验证完成后，经确认再同步至本仓库并完成 Workers 兼容适配。
5. **打包与提交禁止项**：
   - 严禁提交运行数据、凭据或密钥（`.dev.vars`、`config.json`、`*.db`、`*.sqlite`、`server.key`、`server.pem`、`avatars/`、`source/web/items/`）。
   - 严禁提交本地构建缓存与临时产物（`node_modules/`、`.wrangler/`、`dist/`、`coverage/`、`HANDOFF.md`、`文档/`）。
6. **CI 门禁**：
   - `.github/workflows/ci.yml` 对每次 PR / 推送自动执行 `npm run typecheck`、`npm test`、前端 JS 语法检查、`node scripts/check-i18n.cjs` 与 `node scripts/check-contracts.cjs`。

## 3. 本地开发与验证

修改 TypeScript 源码、前端脚本、契约向量或配置后，提交前请完成以下检查：

```sh
# 1. 安装依赖、TypeScript 类型检查与 Cloudflare Workers 全量集成测试
npm ci
npm run typecheck
npm test

# 2. 前端脚本语法检查、I18N 与共享协议契约门禁
node --check source/web/player.js
node --check source/web/admin-legacy.js
node --check source/web/admin-config.js
node --check source/web/admin-tokens.js
node --check source/web/status-page.js
node --check source/web/theme.js
node --check source/web/i18n.js
node --check source/web/i18n-player.js
node --check source/web/i18n-admin.js
node --check source/web/interaction-effects.js
node scripts/check-i18n.cjs
node scripts/check-contracts.cjs
```

## 4. 文档时效性同步门禁（发版前必查）

- [ ] `npm run typecheck && npm test` 全部通过。
- [ ] `node scripts/check-i18n.cjs` 通过（`Total missing i18n strings: 0`），中英文切换无漏翻或中英混杂。
- [ ] `node scripts/check-contracts.cjs` 与 `cloudflare/test/contracts_vectors.test.ts` 全部通过，共享协议契约零漂移。
- [ ] `package.json` 的 `version` 与 `wrangler.jsonc` 的 `vars.APP_VERSION` 已同步更新。
- [ ] `openapi.yaml`、`README.md` 与 `README.en.md` 与当前路由、配置项及部署方式一致，链接准确无死链。

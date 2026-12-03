# 十夜导航系统

轻量级导航站：Cloudflare Pages（静态页 + Functions）+ D1 数据库。

## 结构

- `public/index.html` — 前台导航页
- `public/admin.html` — 管理后台（登录后可改分类、链接、站点设置、背景图）
- `functions/api/` — Pages Functions 接口：`auth.js`（登录签发 token）、`links.js`（分类/链接）、`config.js`（站点配置）
- `schema.sql` — D1 建表 + 默认数据
- `wrangler.toml` — Pages 配置，D1 绑定名 `DB`
- `server.ts` — 本地开发服务器（用 JSON 文件模拟 D1，行为与线上对齐）

## 部署

1. 在 Cloudflare 创建 D1 数据库，执行 `schema.sql` 初始化。
2. Pages 项目绑定该 D1（绑定名必须为 `DB`，见 `wrangler.toml`）。
3. 推送到 GitHub 主分支即自动部署。
4. 默认管理员账号 `admin` / `admin123`，**首次登录后请立即在后台修改密码**。

## 本地开发

```bash
npm install
npm run dev   # http://localhost:3000 ，数据存 dev_db.json
```

## 安全说明

- 登录后签发的 session token 存在数据库中（7 天过期），所有写接口都会校验，伪造 token 无法通过。
- 链接只允许 http/https，页面渲染对标题、分类名做了 HTML 转义。
- 背景图支持外链 URL 或直接上传（上传会压缩后以 data URL 存入数据库，不依赖图床）。

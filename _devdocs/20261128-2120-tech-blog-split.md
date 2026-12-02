# Sails's Tech. Blog 与技术/个人双站拆分

请求时间: 2026-11-28 21:20 HKT

## 目标

- 新建技术博客 `sails.oxygenai.top`，编辑器 `sails-gg.oxygenai.top`。
- 原「飞流星墅」个人简介 + 文学/艺术博客迁到 `sails.primaai.top`，编辑器 `sails-gg.primaai.top`。
- 技术博客参考 cubk.cn 的结构（主页/文章/归档/标签/作品/关于，窄阅读栏）与 PrprprWarp 中 OpenAI Platform 的深色控制台质感。

## 架构

- 单进程 + 单 SQLite，按域名分流：`primaai.top → personal`，`oxygenai.top → tech`。
- `posts.channel` / `collections.channel` 新增字段（默认 `personal`，旧数据自动归入个人站）。
- 公共 API、标签、合集、RSS、sitemap 全部按请求 Host 的频道过滤；管理 API 按管理域名决定写入频道。
- 前端按 hostname 选择站点外壳：tech 使用新的 `src/tech/*`，personal 保持原 `PageFrame` 站点与音乐功能。

## 设计

- Tech：深色默认 + 浅色切换，左侧固定导航（品牌/文章/归档/标签/作品/关于/GitHub/RSS/主题），顶栏搜索（`/` 聚焦），内容 1160px，正文阅读栏 760px + 右侧目录。
- 文章页：阅读进度条、目录高亮、代码复制（复用 MarkdownView）、上一篇/下一篇、标签跳转、编辑器入口。
- 首页：定位文案 + 数据统计 + 最新文章 + 研究系列 + 常用仓库。
- 响应式：≤900px 抽屉导航，单列列表，目录隐藏，触控目标 ≥34px（导航 40px）。

## ToDo

- [x] DB channel 字段、旧库迁移、行映射
- [x] 帖子/合集/标签/RSS/sitemap 的频道过滤
- [x] 管理端按域名写入与列出对应频道
- [x] Tech 站点外壳与 7 个页面（主页/文章/归档/标签/标签详情/作品/关于/文章详情）
- [x] 个人站保持原样（primaai 域名下）
- [x] 服务端频道隔离测试
- [x] CI 通过（commit `ee3c479f`，run 46155138724：check / lint / test:server / test:lyrics / build）
- [x] LAX 构建并暂存 release（`/srv/sails-site/staging/20261128T143738Z`，未切换 `current`）
- [x] 舞台预览（IAB + `tech.localhost`）：首页/关于页渲染、桌面 1440 布局、窄屏布局、主按钮与导航显隐修正
- [x] primaai DNS + 证书 + nginx vhost
- [x] 全量切换与线上回归

## 完成记录（2026-11-30）

- DNS：通过 Cloudflare 登录态的内部 `/api/v4` 创建
  `sails.primaai.top`、`sails-gg.primaai.top` A → `82.158.91.77`（Proxied）；
  新令牌 `SailsSite DNS (primaai.top)`（Zone.DNS Write，仅 primaai.top）已写入
  `AGENTS-secrets.md` 的「CloudFlare API Token — primaai.top DNS」小节。
- 证书：LAX `certbot --webroot` 为两域名签发 `sails.primaai.top` 单证书，两 vhost 共用。
- 服务器：`ADMIN_HOSTS` 补上 `sails-gg.primaai.top`（原 env 只有 oxygenai），
  备份在 `/root/sails-site-deploy-backups/<stamp>-env/sails-site.env`。
- 发布：LAX 内构建 release `20261130T140513Z`，服务端代码同步并校验 sha256 一致，
  `current` 已切换，服务 `active`，`healthz` 200；旧 release `20261128T125221Z` 已清理。
- 线上回归：四个域名均 200 且 title 正确；`/blog`、`/music` 在 primaai，
  `/articles`、`/about` 在 oxygenai；tech API total=0，personal API total=3（channel=personal）；
  两个管理域名 `/api/v1/admin/session` 均 200。
- LAX 临时 staging（8799/8800）与 `/srv/sails-site/staging` 已清理，根分区剩约 13G。

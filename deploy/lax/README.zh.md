# LAX 部署说明

## 目录

- `/srv/sails-site/app`: Node API 和仅生产依赖。
- `/srv/sails-site/releases/<timestamp>/dist`: 前端静态文件。
- `/srv/sails-site/current`: 指向上一次或当前前端发布的软链接。
- `/srv/sails-site/data`: SQLite、WAL 与上传图片。
- `/srv/sails-site/shared/musicbox`: 只保存一份音乐媒体。

## 首次部署

1. 创建 `sails-site` 系统用户和上述目录。
2. 使用 Node.js 22.12+，在 `/srv/sails-site/app` 安装 `server/package-lock.json` 的生产依赖。
3. 将 `server/`、`package.json`、`package-lock.json` 放入 `/srv/sails-site/app`。
4. 生成密码哈希和随机 `IP_HASH_SECRET`，写入权限 `600` 的 `/etc/sails-site.env`。
5. 安装 systemd 与 Nginx 配置，先启动 HTTP ACME 配置。
6. DNS 生效后签发同时覆盖两个域名的 Let's Encrypt 证书。
7. 切换最终 Nginx 配置，执行 `nginx -t` 后再 reload。

## 发布

1. 本地执行 `npm run check && npm run lint && npm run test:server && npm run build`。
2. 上传 `dist` 到新的 `/srv/sails-site/releases/<timestamp>/dist`。
3. 原子切换 `/srv/sails-site/current`。
4. 在发布目录的 `dist/assets/musicbox` 中为共享 MP3 建立软链接，避免每个版本重复占空间。
5. `systemctl restart sails-site`，再检测 `/healthz`、公开文章和两个域名的 TLS。
6. 只保留当前和上一版静态发布，删除更旧目录。

## 翻译与 Wiki 定时任务

技术站文章会在中文标题、简介或正文 hash 变化后，由
`sails-translate.service` 重新生成英语和韩语译文。同一任务还会读取中文维基
标题表，用 OpenCC 做繁简匹配，再通过禁用词库过滤自动链接候选。

1. 在 `/etc/sails-site.env` 配置 `TRANSLATE_BASE_URL`、`TRANSLATE_API_KEY`
   和 `TRANSLATE_MODEL`。
2. 将 `sails-translate.service` 与 `sails-translate.timer` 安装到
   `/etc/systemd/system/`。
3. 执行 `systemctl daemon-reload`、`systemctl enable --now sails-translate.timer`。
4. 可用 `systemctl start sails-translate.service` 立即执行一次，并用
   `journalctl -u sails-translate.service -n 50 --no-pager` 检查结果。
5. 标题表缓存在 `/srv/sails-site/data/zhwiki-all-titles.gz`，默认七天刷新一次；
   可用 `WIKI_TITLE_DUMP_PATH`、`WIKI_TITLE_DUMP_URL` 与
   `WIKI_TITLE_CACHE_HOURS` 调整。
6. 词表规则更新后可执行
   `sudo -u sails-site node /srv/sails-site/app/server/wiki-sync.mjs --force`
   重新扫描全部技术文章。

## GitHub 评论登录

GitHub OAuth App 使用回调
`https://sails.oxygenai.top/api/v1/auth/github/callback`。将
`GITHUB_CLIENT_ID` 与 `GITHUB_CLIENT_SECRET` 写入
`/etc/sails-site.env` 后重启 `sails-site.service`。凭据不得写入仓库。

上传媒体支持 WebP 图片、MP4/WebM/MOV 视频，以及
MP3/M4A/AAC/WAV/OGG/FLAC 音频。音频先验证文件签名与可解析时长，再由
Node 提供带 HTTP Range 的同源播放；生产依赖必须包含 `music-metadata` 与
`sharp`。

## 备份

- 数据库使用 SQLite 在线备份或 `sqlite3 data/site.db ".backup ..."`。
- 上传目录与数据库一起打包。
- 修改 Nginx 前先归档 `/etc/nginx/sites-available`、`sites-enabled` 和 `snippets`。

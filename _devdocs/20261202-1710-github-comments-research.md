# GitHub 登录博客评论区 — 调研与方案

请求时间: 2026-12-02 17:10 HKT
状态: 仅调研与方案（未改代码）

## 1. 目标

在文章下方提供评论：访客用 GitHub 登录后发言，支持 Markdown、回复、编辑/删除自己的评论；
站长在 `sails-gg.*` 后台审核与删除；评论数据留在本站。

## 2. 两条路线

| 路线 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| A. giscus | GitHub Discussions + giscus App + iframe 嵌入 | 零后端、审核在 GitHub、防垃圾成熟 | 必须 public 仓库并开启 Discussions；iframe 样式受限；评论不进本站 DB/搜索；需改 CSP（`frame-src`/`script-src` 加 giscus.app） |
| B. 自建 GitHub OAuth（推荐） | OAuth App + PKCE，评论存 SQLite，后台审核 | 完全可控、无 iframe、和双频道/后台打通、评论可站内搜索 | 需要 OAuth App 凭据、反垃圾与审核 UI |

当前 CSP 实测（`sails-security-headers.conf`）：
`default-src 'self'`、无 `frame-src` → giscus iframe 会被浏览器拦截；`img-src https:` 已允许 GitHub 头像。
自建方案不需要改 CSP。

## 3. GitHub OAuth 实测

- 官方文档确认支持 **PKCE（S256，`code_challenge`/`code_verifier`）**，应启用。
- LAX 出网实测：`api.github.com/rate_limit` 200（0.17s）、`github.com/login/oauth/authorize` 302（0.20s）。
- 建议 scope 仅 `read:user`（拿 id/login/name/avatar/created_at），不申请 `user:email`。
- access token 只在回调时使用一次拉取资料，**不落库**。
- 一个 OAuth App 只能配置一个 callback URL → 技术站与个人站各建一个 App（或 v1 只做技术站）。

## 4. 数据模型（SQLite）

```sql
comment_users(id TEXT PK, github_id INTEGER UNIQUE, login TEXT, name TEXT,
              avatar_url TEXT, github_created_at TEXT, created_at TEXT, last_seen_at TEXT,
              status TEXT DEFAULT 'active');           -- active | banned

comments(id TEXT PK, post_id TEXT, channel TEXT, parent_id TEXT NULL,
         user_id TEXT, body_markdown TEXT, body_html TEXT,
         status TEXT DEFAULT 'pending',                -- pending | visible | hidden | deleted
         created_at TEXT, updated_at TEXT, version INTEGER DEFAULT 1);

oauth_states(state TEXT PK, code_verifier TEXT, return_to TEXT, created_at INTEGER, expires_at INTEGER);
comment_sessions(token_hash TEXT PK, user_id TEXT, created_at INTEGER, expires_at INTEGER, last_seen INTEGER);
```

索引：`comments(post_id, status, created_at)`、`comment_sessions(expires_at)`。

## 5. API

公开：
- `GET /api/v1/auth/github/start?returnTo=/articles/xxx` → 302 GitHub（带 state + PKCE）
- `GET /api/v1/auth/github/callback?code&state` → 校验 state/verifier，换 token，拉 `/user`，
  建/更新 `comment_users`，签发评论会话 Cookie（HttpOnly/Secure/SameSite=Lax），302 回 returnTo
- `GET /api/v1/auth/session` → 当前评论者（未登录 200 `{user:null}`）
- `POST /api/v1/auth/logout`
- `GET /api/v1/comments?post=<slug>&cursor=` → 只返回 visible，按时间/楼层分页
- `POST /api/v1/comments`（需会话 + CSRF/Origin 校验）
- `PATCH /api/v1/comments/:id`、`DELETE /api/v1/comments/:id`（作者本人）

管理（`sails-gg.*`，按频道）：
- `GET /api/v1/admin/comments?status=pending|visible|hidden`
- `POST /api/v1/admin/comments/:id/(approve|hide|delete)`
- `POST /api/v1/admin/comment-users/:id/(ban|unban)`

## 6. 前端

- 文章页正文下方新增 `<ArticleComments postSlug>`：
  - 未登录：GitHub 登录按钮 + 说明（不显示评论区表单）
  - 已登录：头像 + Markdown 编辑器（预览、字数 1–5000）、提交
  - 列表：头像、昵称、@login、相对时间、Markdown 正文（复用净化渲染）、回复（单层）、编辑/删除自己的
  - 空态、加载态、错误态、被隐藏评论不显示
- 样式沿用 tech 设计 token；移动端触控 ≥44px，评论正文 `word-break` 防溢出。

## 7. 反垃圾与安全

- 评论会话：随机 token 仅存 hash；30 天；HttpOnly + Secure + SameSite=Lax
- 写接口：Origin/Referer 同源校验 + CSRF token（复用 `security.js` 的 `randomToken/constantTimeEqual`）
- 速率：IP 10 条/10 分钟；用户 5 条/10 分钟、50 条/天；超限 429
- 内容：禁止原始 HTML；Markdown 经 `sanitize-html` 白名单；单条外链 ≤3
- 新用户（GitHub 账号 <30 天或首次评论）默认 `pending`，审核后可见
- 管理员可封禁用户；封禁即隐藏其待审评论
- OAuth state 10 分钟过期、一次性消费；防 CSRF 与重放

## 8. 运维

- 在 GitHub 建 OAuth Apps（`StarsailsClover`）：
  - `Sails Tech Comments` → callback `https://sails.oxygenai.top/api/v1/auth/github/callback`
  - 可选 `Sails Personal Comments` → `https://sails.primaai.top/api/v1/auth/github/callback`
- `client_id` / `client_secret` 写入 `/etc/sails-site.env`，值只落在
  `AGENTS-secrets.md` 的新小节（Client Secret 必须保密）
- 无需改 nginx/CSP；GitHub 头像域名已被 `img-src https:` 覆盖

## 9. 验收

- 未登录可读评论、不能发；登录后发帖 → 首次进入待审 → 后台通过后公开
- 作者可编辑/删除自己的评论；他人不可
- 代码块/链接/长文在桌面与 390px 下不溢出
- 速率限制与 CSRF 生效；封禁用户无法评论
- OAuth state 伪造/重放返回 400

## 10. 里程碑

1. **M1**：GitHub OAuth（PKCE）+ 评论表 + 发表/列表 + 首评待审 + 技术站文章页
2. **M2**：回复、编辑/删除、后台评论工作区（审核/隐藏/封禁）、速率限制
3. **M3**（可选）：邮件/QQ 通知新评论、评论数徽标、个人站复用

## 11. 待确认

- 只做技术站，还是技术站 + 个人站同时开（决定建 1 个还是 2 个 OAuth App）？
- 首次评论是否默认待审（推荐是），还是直接可见 + 事后审核？
- 是否需要邮件/QQ 通知新评论？

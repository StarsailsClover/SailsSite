# 右下角小播放器按播放状态显隐

请求时间: 2026-11-28 20:50 HKT

## 目标

- 右下角悬浮小播放器只在访客于音乐页手动发起播放后出现。
- 收起后暂停播放，再次手动播放时重新出现；站内 SPA 跳转保持不消失。

## 实现

- `MusicProvider` 新增 `miniPlayerVisible`，在 `<audio onPlay>` 里置为 true（唯一真实播放信号），并暴露 `hideMiniPlayer()`。
- `hideMiniPlayer()` 同时暂停音频并隐藏，避免“音乐在放但没有任何控制”的状态。
- `FloatingMusicPlayer` 在 `!miniPlayerVisible` 时直接返回 null；新增右上角“收起播放器”按钮（桌面悬停显示，移动端常显 36px）。
- 刷新页面会重置为隐藏状态（音频本身已停止），不做 localStorage 持久化。

## 验收

- 类型检查、ESLint、生产构建通过（resctl 准入，构建 4.57s）。
- 线上回归 `C:\Users\Sails\.qa-playwright\verify-mini-player-gate.mjs`：
  - 首次访问 `/music/strawberrysoda`：`miniPlayer=0`、`audio.paused=true`
  - 点击单曲后：`visible=true`、`playing=true`（Strawberry Soda）
  - SPA 跳转到 `/blog`：播放器仍在且继续播放
  - 收起：`miniPlayer=0`、`paused=true`
  - 回到音乐页再次播放：播放器重新出现
  - 页面错误 0
- 移动端（iPhone UA 390×844）：首次 0 个播放器；播放后收起按钮 44×44，无横向溢出，收起生效，错误 0。

## 发布

- LAX release `/srv/sails-site/releases/20261128T125221Z`
- 部署路径变更：LAX 已关闭密码登录（`allowed types: ['publickey']`），改用 WSL 的 `/root/.ssh/lax_qq_tunnel` 密钥执行 `_devdocs` 同款流程（脚本 `C:\Users\Sails\.qa-playwright\wsl-deploy-sails.sh`）。

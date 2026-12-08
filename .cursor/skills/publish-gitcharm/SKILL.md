---
name: publish-gitcharm
description: >-
  发布 GitCharm Plus。用户说「发布」「发版」「发布插件」「发布到市场」时，先 diff 上一版到当前的改动，再升版本、更新 README 与 CHANGELOG、提交并推送到 main。tag、GitHub Release 和市场只由 .github/workflows/release-vsix.yml 创建。仅在本仓库使用。
---

# 发布 GitCharm Plus

只在本仓库（`gitcharm-plus`，发布者 `nifan950624`，远程 `nifan950624/GitCharm`）执行。其他项目说「发布」时不要套用这份步骤。面向用户的名字是 GitCharm Plus。命令和设置 id 仍是 `gitcharm.*`。

「发布」就是授权完成本流程，包括提交和推送到 `main`。不要再询问要不要提交或推送。`升级`、`改 CHANGELOG`、`提交`单独出现时，只做被点名的那一步。

按顺序做。任一步失败就停，不要推送。不要在本地建 tag，不要 `git push --tags`，不要本地执行 `vsce publish` 或 `ovsx publish`，不要读取或复用访问 token。

## 1. 取出上一版

```bash
git fetch origin main --tags
git rev-parse --abbrev-ref HEAD
git show HEAD:package.json
git ls-remote origin 'refs/tags/v*'
git status --short
```

当前分支必须是 `main`。不是 `main` 时停下来说明，不要合并，也不要把别的分支推到 `main`。

上一版 = `HEAD:package.json` 的 `version`。工作区里的版本已经更高时，上一版仍然取 HEAD，不要把工作区版本当成上一版。

## 2. Diff 这一版改了什么

基线优先用 tag `v<上一版>`。没有这个 tag 时，用 `package.json` 里第一次出现该版本号的提交：

```bash
git diff v<上一版> -- . ':!out' ':!dist' ':!*.vsix' ':!node_modules'
git diff v<上一版> --stat
```

没有 tag 时把 `v<上一版>` 换成那次提交。未提交的改动用 `git diff HEAD` 和未跟踪文件补上。

先根据这份 diff 列出「上一版 → 即将发布的版本」的行为差异，再写文件。条目写用户能感知的变化，不写文件名清单。没有源码或文档行为变化、只有版本号本身时，不要发布。

## 3. 决定新版本

用户给了版本号就用那个版本。否则在 `package.json` 当前版本上加补丁号。

工作区版本已经高于 HEAD，且 `CHANGELOG.md` 顶部已经是 `## v<该版本>` 时，不要再加一号，沿用工作区版本。

稳定版的 minor 必须是偶数（当前是 `0.10.x`）。奇数 minor（例如 `0.11.x`）留给 `prerelease` 分支上的 `.github/workflows/prerelease-vsix.yml`。这份技能不要把奇数 minor 推到 `main`：`release-vsix.yml` 会直接跳过发布。

发布前用和 `release-vsix.yml` 相同的判定看远程 tag：

```bash
git ls-remote origin "refs/tags/v<新版本>"
```

已有这个 tag 时再加一个补丁号。`main` 上的推送只发布一个还不存在的 `v<package.json version>`。

## 4. 写版本和说明

版本写在这两处，数值相同：

- `package.json` 的 `version`
- `package-lock.json` 顶部的 `version`，以及 `packages[""].version`。只改这两处，不要改 lockfile 里的包名

`CHANGELOG.md` 新版本放在最上面，沿用现有标题，不要改成别的格式。有对应类型才写该节：

```markdown
## vX.Y.Z

### ✨ New Features
- 来自第 2 步 diff 的新能力

### 🐛 Bug Fixes
- 来自第 2 步 diff 的修复

### 🔧 Other
- 来自第 2 步 diff 的其他用户可见变化
```

已发布的旧段落保持原样。若顶部有 `## Unreleased`，把其中条目并入新版本后删掉这一节。

行为有变化时，同步 `README.md` 和 `README.en.md` 里对应小节。命令或设置变了就改 `REFERENCE.md`。`package.json` 的 `contributes` 文案变了，就改 `package.nls.json` 和每一个 `package.nls.<lang>.json`。`vscode.l10n.t` 或 `@vscode/l10n` 的字符串变了，运行 `npm run l10n:export`，并更新 `l10n/bundle.l10n.<lang>.json`。不要手改 `l10n/bundle.l10n.json`。

不要改 `displayName`、publisher、扩展 ID `gitcharm-plus`、命令前缀 `gitcharm.*`。

## 5. 提交前核对

`src/` 或界面文案有改动时运行 `npm run typecheck`、`npm run typecheck:webview`、`npm run lint`。改过 `l10n.t` 时再运行 `npm run l10n:check`。Release 使用 Node 24，依次执行 `npm ci`、`npm run typecheck`、`npm run typecheck:webview`、`npm run l10n:check`、`npm run package`。类型检查或翻译检查失败就停。

核对：

- 新版本高于上一版，且 minor 为偶数
- `package.json` 与 lockfile 两处版本一致，并等于 `CHANGELOG.md` 第一段的 `vX.Y.Z`
- `CHANGELOG.md` 第一段就是这份 diff 的说明
- 这次提交包含 `package.json`。版本不升高时，`main` 上已有的 tag 会让 `release-vsix.yml` 跳过发布
- 不提交 `out/`、`dist/`、`*.vsix`、`node_modules/`、密钥或 token

## 6. 提交并推送 main

按 Conventional Commits 写提交说明，放进 HEREDOC。不要改 git config，不要 `--no-verify`，不要 `--force`。

GitHub Release 的正文来自提交说明，不是 `CHANGELOG.md`。工作流会丢掉主题为 `chore: bump version` 的提交。有用户可见改动时，这次提交的主题用 `feat` 或 `fix`，让 Release 正文能看见它。

```bash
git push origin HEAD
```

推送的是 `main` 上的新提交。tag 由工作流创建，不在这一步创建。

## 7. 推送之后由 release-vsix.yml 完成

对照 `.github/workflows/release-vsix.yml` 向用户说明将发生的事，不要自己重做：

1. 触发条件是推送到 `main`，或推送 `v*` tag，或手动运行该工作流。普通发布不走 `workflow_dispatch`，也不要另推 tag。
2. `prepare` 在 `main` 推送上读取 `package.json`。minor 为奇数则跳过。远程已有 `v<版本>` 也跳过，并提示先升版本。
3. `release` 在需要发布时运行：Node 24、`npm ci`、宿主与 webview 类型检查、`npm run l10n:check`、打包 `dist/gitcharm-<版本>.vsix`。
4. 尚无该 tag 时，工作流在这次提交上创建 `v<版本>` 并推送。这就是自动打 tag。
5. Release 说明按 Conventional Commits 从上一稳定 tag 汇总，标题是 `GitCharm v<版本>`，并附上 vsix。
6. Secret `VSCE_PAT` 存在时，`npx vsce publish --packagePath` 发到 VS Code Marketplace。Secret `OVSX_PAT` 存在时发到 Open VSX。token 缺失时 GitHub Release 仍然发布。
7. 同一 `release-vsix` 并发组不会互相取消。后一次推送会等前一次。

同一轮推送还会跑 `.github/workflows/ci.yml`（类型检查、lint、核对 `l10n/bundle.l10n.json` 是否由 `npm run l10n:export` 生成、`npm run l10n:check`）。市场上架只由 Release VSIX 完成。

完成后告知：上一版、新版本、diff 归纳出的变更、提交哈希，以及 `https://marketplace.visualstudio.com/items?itemName=nifan950624.gitcharm-plus`。Actions 仍在跑时直接给出页面，不要空等。

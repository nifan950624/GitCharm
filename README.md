<p align="center">
  <img src="media/icons/gitcharm-plus.png" alt="GitCharm Plus" width="160">
</p>

<h1 align="center">GitCharm Plus</h1>

<p align="center">
  <strong>中文</strong> |
  <a href="https://github.com/nifan950624/GitCharm/blob/main/README.en.md">English</a>
</p>

<p align="center">
  <strong>给 VS Code 的 JetBrains 风格 Git。</strong><br>
  提交工具窗口、变更列表、Shelf，以及带提交图的日志——<br>
  和 IntelliJ IDEA、WebStorm、PyCharm、PhpStorm 里用的是同一套位置。
</p>

<p align="center">
  <img alt="VS Code" src="https://img.shields.io/badge/VS%20Code-1.93%2B-007ACC">
  <img alt="JetBrains 风格" src="https://img.shields.io/badge/style-JetBrains-1C1E24">
  <img alt="License" src="https://img.shields.io/badge/License-GPL--3.0-red">
</p>

GitCharm Plus 把 JetBrains IDE 里的 Git 工作流放到 VS Code：一个提交工具窗口用来提交，一个 Git 工具窗口用来看历史。它是独立项目，与 JetBrains 没有关联，也未获其认可。IntelliJ IDEA、WebStorm、PyCharm、PhpStorm 和 JetBrains 是 JetBrains s.r.o. 的商标。

| 在 JetBrains IDE 里 | 在 GitCharm Plus 里 |
|:--|:--|
| 提交工具窗口（`Alt+0`） | 活动栏里的 **GitCharm Plus**：本地更改、提交说明、提交、提交并推送 |
| 变更列表 | 变更列表视图：具名列表，文件可以拖过去 |
| Shelf | Shelf 页：补丁搁置在仓库外面，可以部分还原 |
| Git 工具窗口 / 日志（`Alt+9`） | 底部面板里的 **GitCharm Plus 日志**：提交图、分支和标签 |
| 注解（Annotate） | Git 注解：行内 blame 和行尾虚影文字，并链到日志 |
| 交互式变基 | 交互式变基编辑器：pick、reword、edit、squash、fixup、drop，可拖动排序 |

## 界面

活动栏里的 **GitCharm Plus** 用来提交，底部的 **GitCharm Plus 日志** 用来看历史。每张图只放一块界面。

### 日志

分支和标签在左，提交在右。筛选条保持展开。当前分支标出领先和落后。

<p align="center">
  <img src="media/screenshots/plus-log.png" alt="日志：左侧是分支和标签，右侧是提交，筛选条保持展开" width="920">
</p>

### 分支菜单

在左侧右键一条分支：签出、从它新建分支、看它和工作树的差异、比较目录、合并、变基、拉取、推送、重命名，或复制分支名。

<p align="center">
  <img src="media/screenshots/plus-branch-menu.png" alt="分支右键菜单" width="360">
</p>

### 提交菜单

在右侧右键一条提交：复制修订号、打开完整详情、比较对象、新建分支、管理标签、签出、创建补丁、拣选、把当前分支重置到此处，或从这里开始交互式变基。

<p align="center">
  <img src="media/screenshots/plus-commit-menu.png" alt="提交右键菜单" width="380">
</p>

### 比较目录或文件

差异页左右各是一侧：上面是引用，下面是路径。点中的文件或文件夹留在工作树这一侧，另一侧选择分支和路径。**显示差异** 在编辑器里打开。

<p align="center">
  <img src="media/screenshots/plus-diff.png" alt="差异页：左侧 main，右侧工作树，下面是有差异的文件" width="460">
</p>

编辑器里右键，打开 **GitCharm Plus**。资源管理器里是同一个子菜单：显示历史记录、比较目录或文件、打开合并编辑器、打开 Git 注解。

<p align="center">
  <img src="media/screenshots/plus-editor-menu.png" alt="编辑器右键菜单里的 GitCharm Plus 子菜单" width="680">
</p>

## 这是一个 fork

GitCharm Plus 从 [RioNoir/GitCharm](https://github.com/RioNoir/GitCharm) fork 而来，仓库单独维护，也单独发布。市场上的 `RioNoir.gitcharm` 和 `liugui.git-charm` 是另外两个也叫 GitCharm 的扩展。本扩展的标识是 **GitCharm Plus**（`nifan950624.gitcharm-plus`）。

设置项和命令 ID 仍以 `gitcharm.` 开头，已有配置可以继续用。

## 相对上游已做的优化

在上游功能之上，这个 fork 已经改过这些地方：

- **工蜂。** 现有的拉取请求和议题面板可以直接看工蜂的合并请求和议题，显示工蜂头像，并从源分支检出合并请求。删除的文件显示真实路径。新建合并请求时，标题默认用最新一条提交说明。
- **日志。** 分支列表和提交列表分开搜索，筛选条保持可见。分支对比用紧凑的彩色标签。提交图可以关掉。文件和文件夹历史会跟着重命名过滤路径。从注解跳进日志时停在那条提交上。打开差异时复用同一个编辑器标签。
- **提交与搁置。** 提交框可以关掉 Git hooks。搁置改动用 Shelf，不再提供 Stash 页。修订提交可以沿用上一次的说明。上次提交里的文件单独列在当前更改下面，整块更淡，不和这次要勾选的文件混在一起。支持按 VS Code `files.exclude` / `search.exclude` 规则拆分 **次要更改** 分区（默认不勾选），所有视图的分组与分区标题统一提供悬停全部撤回和右键操作。
- **变基与推送。** 在没有暴露 rebase API 的编辑器（例如 Cursor）里也能变基。索引里已有暂存文件时也可以开始变基。远端钩子拒绝推送时，提示里是远端给出的原因。保存文件时不再为了计算领先/落后而走一遍整段历史。
- **界面。** 分组标题旁不再放图标。差异操作收进文件工具栏的同一行，不再浮在视图切换上面。日志的筛选条保持展开，搜索框改成和其他输入框一样的直角。分支对比改用主题里的蓝和紫，避免两侧同色、分不清在比哪一边。注解上的跳转只留文字。资源管理器里的 **比较目录或文件…** 在 **GitCharm Plus** 子菜单中，和显示历史记录放在一起。
- **去掉的部分。** 内置 AI（生成提交说明、解释差异、处理冲突、写拉取请求标题）和给编程助手用的 MCP 服务已经移除。冲突仍用 VS Code 的三方合并编辑器。

## ✨ 功能

### 📝 提交工具窗口

- 更改可以按树或平铺列出，并在行内预览差异。可以只提交勾选的文件，一次覆盖多个仓库。
- 单个文件可以打开、回滚、删除、加入 `.gitignore`，或与分支、标签、提交比较。
- **提交**、**提交并推送**、**修订**。没有可提交内容时，按钮变成 **发布分支** 或 **同步更改**。本地和远端分叉时，会询问拉取、变基，或使用 `--force-with-lease` 强制推送。
- 首次安装时选择一种视图：

  | 模式 | 说明 |
  |:--|:--|
  | **简化** | 按仓库分组显示已暂存和未暂存的更改（默认） |
  | **变更列表** | PhpStorm 风格的具名变更列表，文件可以在列表之间拖动 |
  | **VS Code** | 原生风格的已暂存更改 / 更改，在列表里暂存和取消暂存 |

- 页签包括 **同步**（待推送和待拉取的提交，带角标）、**Shelf**、**工作树**、**拉取请求** 和 **议题**。每个页签都可以隐藏或调整顺序。

### 📜 Git 工具窗口

- 提交图，旁边是分支和标签。按文本、作者、分支、日期和仓库过滤时，会搜索整段历史。
- 提交详情里按文件看差异，可以从单个文件 **拣选所选更改**。
- **比较分支**（⇄）只显示一边有、另一边没有的提交。默认比较的是当前分支相对于 `main` 多出来的提交。
- **合并查看更改**：选中多条提交（可以跨仓库），一起看它们改了什么。选中两条时，**快照** 用来对比这两条。
- 图的最上方有一行实时的 **未提交的更改**。
- 侧栏里可以对分支检出、合并、变基、重命名、删除、推送、拉取，也可以一次在所有仓库里建分支。标签可以从提交的右键菜单创建、合并、推送和删除。
- 作者头像来自已连接的代码托管。不会把邮箱发给第三方。
- 日志可以单独卸到编辑器标签或新窗口，也可以和提交面板一起卸出，并设置默认打开位置。

### 🔁 交互式变基

编辑器按 IntelliJ 的方式排列：**pick**、**reword**、**edit**、**squash**、**fixup**、**drop**（也可以用 P/R/E/S/F/D）。用拖动或 Alt+上/下调整顺序，变基开始前就写好新说明。这样 git 只会在 **Edit** 和冲突时停下来。

可以从日志里的某条提交、侧栏里的分支，或命令 **GitCharm Plus: Interactive Rebase…** 开始。已经推送过的提交会事先标出。未提交的更改会先搁置，变基结束后再恢复。配置 `git config --global sequence.editor "code --wait"` 后，终端里的 `git rebase -i` 也会打开这个编辑器。

### 🔀 拉取请求与 🐞 议题

支持 **GitHub、GitLab、Bitbucket Cloud、Gitea/Forgejo、Azure DevOps 和 Azure DevOps Server 2020+**（含自建实例），从远程地址自动识别。可以用 VS Code 的 GitHub 或 Microsoft 账号登录，也可以用个人访问令牌。

- 不离开 VS Code 即可浏览、过滤和搜索拉取请求与议题：打开的、我的、分配给我的、请我评审的、提到我的。
- 用 Markdown 编辑器创建拉取请求（支持 `@` 提及和表格），并实时预览差异。
- 详情里有活动时间线、评论、评审人、标签、CI 检查、带差异的更改文件、提交，以及 **合并**（可选策略）和 **检出**。
- 从议题可以 **创建分支**（名称来自 `gitcharm.issues.branchNameTemplate`），或在提交说明里插入 `#42`、`Fixes #42`。
- 在 Azure DevOps 上，议题页列出任意流程模板的工作项。

### 🗂️ 多仓库工作区

- 自动发现嵌套仓库和子模块，深度和忽略目录可以配置。
- 所有仓库共用一套提交、同步和分支操作。
- 每个仓库在提交面板和日志页签里有自己的颜色；日志面板默认选中第一个仓库，可按顶部页签快速切换单个仓库。
- 不需要的仓库可以隐藏，按工作区记住。

### 🧰 其他

- **Shelf**：以补丁形式把搁置保存在仓库外面，可以部分还原。
- **工作树**：在单独的页签里创建、打开、锁定、移除和清理。
- **状态栏 Git 菜单**：一次对所有仓库 fetch、pull、push、sync，并按仓库管理分支、标签和远程。
- **Git 配置档案**：按工作区切换提交用的身份（`user.name` / `user.email`）。
- **Git 注解**：行内 blame 列和行尾虚影文字，并链到日志。
- **冲突**：冲突文件会置顶到高亮的 **Merge Conflicts** 分区，支持用 VS Code 的三方合并编辑器解决并标记已解决。
- **比较目录或文件**：在资源管理器或编辑器里右键文件或文件夹，打开 **GitCharm Plus**，选择 **比较目录或文件…**。点中的路径留在工作区这一侧，另一侧选择分支和路径。
- **受保护分支**：向这些分支提交或推送前会先询问，强制推送会被拒绝。
- **失去远程的分支**：本地分支的远程被删掉时会通知。

### ⚙️ 设置页

从 **GitCharm Plus: Settings** 配置。页面按 VS Code 自己的设置编辑器来排，带搜索、用户/工作区范围，以及每个分类的实时预览，其中包括连接代码托管账号的 **云集成**。

## 📦 安装

从 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=nifan950624.gitcharm-plus) 安装 **GitCharm Plus**，或在扩展视图里搜索 **GitCharm Plus**。工作区里有 Git 仓库时会自动激活。

**要求：** VS Code `1.93` 或更高版本，以及 Git。

### 从源码安装

需要 Node.js `18` 或更高版本：

```bash
npm install
npm run build
npm run package
code --install-extension gitcharm-plus-<version>.vsix
```

参与 GitCharm Plus 本身的开发，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 🚀 开始使用

1. 在活动栏打开 **GitCharm Plus** 做提交，在底部面板打开 **GitCharm Plus 日志** 看历史。
2. 点状态栏上的分支打开 Git 菜单，点旁边的档案切换身份。
3. 运行 **GitCharm Plus: Settings**，连接 GitHub、GitLab、Bitbucket、Gitea 或 Azure DevOps 账号。

## ⌨️ 命令与快捷键

| 快捷键 | macOS | 命令 |
|:--|:--|:--|
| `Ctrl+Alt+L` | `Cmd+Alt+L` | `GitCharm Plus: Focus Log Panel` |
| `Ctrl+Alt+K` | `Cmd+Alt+K` | `GitCharm Plus: Commit` |

常用命令：

| 命令 | 说明 |
|:--|:--|
| `GitCharm Plus: Branch Menu` | 打开 Git 菜单。 |
| `GitCharm Plus: Fetch All Remotes` | 对所有仓库的全部远程执行 fetch。 |
| `GitCharm Plus: Pull All (Update Project)` | 拉取所有仓库，可选合并或变基。 |
| `GitCharm Plus: Push All` / `Sync All (Pull + Push)` | 推送所有仓库，或先拉取再推送。 |
| `GitCharm Plus: Interactive Rebase...` | 对当前分支做交互式变基。 |
| `GitCharm Plus: Show File History` | 显示当前文件的 Git 历史。 |
| `GitCharm Plus: Compare Directory or File…` | 资源管理器或编辑器中右键，在 **GitCharm Plus** 菜单里选择。点中的文件或文件夹留在工作区，另一侧选择分支和路径。 |
| `GitCharm Plus: Toggle Git Annotations` | 在当前编辑器里显示或隐藏行内 blame。 |
| `GitCharm Plus: Undock` | 把日志面板移到编辑器标签或新窗口。 |
| `GitCharm Plus: Switch Git Profile` | 切换工作区使用的 Git 身份。 |
| `GitCharm Plus: Settings` | 打开 GitCharm Plus 设置页。 |
| `GitCharm Plus: Show Output Log` | 打开 GitCharm Plus 输出日志，报告问题时用得上。 |

全部命令都在命令面板的 **GitCharm Plus** 分类下。完整列表见 [命令一览](REFERENCE.md#commands)。

## ⚙️ 设置

在 **GitCharm Plus: Settings** 里改最方便。下面是常用项，完整列表见 [设置一览](REFERENCE.md#settings)。

| 设置 | 默认值 | 说明 |
|:--|:--|:--|
| `gitcharm.changesViewMode` | `simplified` | 更改的显示方式：`simplified`、`changelists` 或 `vscode`。 |
| `gitcharm.defaultCommitAction` | `commit` | 提交按钮的主操作：`commit`、`commitAndPush` 或 `commitPushAndOpenPullRequest`。 |
| `gitcharm.pullMode` | `ask` | 拉取方式：`ask`、`merge`、`rebase` 或 `ffOnly`。 |
| `gitcharm.fetchOnStartup` | `true` | 启动时 fetch 所有远程。 |
| `gitcharm.autoFetchInterval` | `0` | VS Code 处于焦点时每隔多少分钟 fetch（`0` 为关闭）。 |
| `gitcharm.protectedBranches` | `[]` | 受保护的分支，例如 `main` 或 `release/*`。 |
| `gitcharm.branchNameModels` | `[]` | 新建分支时建议的前缀，例如 `feature/`、`bugfix/`。 |
| `gitcharm.commitSignoff` | `false` | 每条提交都加上 Signed-off-by。 |
| `gitcharm.graphMaxCommits` | `1000` | 日志图加载的提交数（100–10000）。 |
| `gitcharm.gitLogDefaultLocation` | `panel` | 日志的打开位置：`panel`、`editorTab` 或 `newWindow`。 |
| `gitcharm.repositoryScanMaxDepth` | `1` | 在工作区里查找嵌套仓库的深度。 |
| `gitcharm.repositoryScanIncludedFolders` | `[]` | 始终列出其中仓库的文件夹，即使被 gitignore，例如 `packages`。 |
| `gitcharm.submoduleMaxDepth` | `5` | 嵌套子模块的显示深度（`0` 为不显示）。 |
| `gitcharm.projectColors` | `{}` | 多仓库视图里每个仓库的颜色。 |
| `gitcharm.commitPanel.tabOrder` | 全部页签 | 提交面板页签的顺序，也可以隐藏其中的页签。 |
| `gitcharm.issues.branchNameTemplate` | `{number}-{title}` | 从议题创建分支时建议的名称。 |
| `gitcharm.issues.commitReferenceTemplate` | `#{number}` | 引用议题时插入的文字，例如 `Fixes #{number}`。 |
| `gitcharm.pullRequests.defaultMergeStrategy` | `merge` | 预先选中的合并策略：`merge`、`squash`、`rebase` 或 `fastForward`。 |
| `gitcharm.pullRequests.deleteBranchAfterMerge` | `ask` | 合并拉取请求之后：`ask`、`localAndRemote`、`remote`、`local` 或 `never`。 |
| `gitcharm.avatars.gravatar.enabled` | `false` | 头像回退到 Gravatar。会把作者邮箱的哈希发给 gravatar.com。 |

示例：

```json
{
  "gitcharm.defaultCommitAction": "commitAndPush",
  "gitcharm.protectedBranches": ["main", "release/*"],
  "gitcharm.branchNameModels": ["feature/", "bugfix/"],
  "gitcharm.projectColors": {
    "api": "#ff6b6b",
    "web": "#4ec9b0"
  }
}
```

## 🌐 语言

GitCharm Plus 跟随 VS Code 的显示语言：English、Deutsch、Español、Français、Italiano、简体中文、繁體中文。
欢迎补充翻译，见 [本地化](CONTRIBUTING.md#localization)。

## 🤝 参与贡献

欢迎贡献。搭建环境、开发流程，以及如何报告缺陷或提出功能，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 🙏 致谢

GitCharm Plus 使用了 [simple-git](https://github.com/steveukx/git-js)、[React](https://react.dev/)、[Zustand](https://github.com/pmndrs/zustand)、[TanStack Virtual](https://github.com/TanStack/virtual)、[Prism.js](https://prismjs.com/)、[Codicons](https://github.com/microsoft/vscode-codicons) 和 [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme)。这个 fork 从 [RioNoir/GitCharm](https://github.com/RioNoir/GitCharm) 开始。

## 📄 许可证

以 GNU 通用公共许可证 v3.0 发布。

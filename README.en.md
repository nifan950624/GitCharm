<p align="center">
  <img src="media/icons/gitcharm-plus.png" alt="GitCharm Plus" width="160">
</p>

<h1 align="center">GitCharm Plus</h1>

<p align="center">
  <a href="https://github.com/nifan950624/GitCharm/blob/main/README.md">中文</a> |
  <strong>English</strong>
</p>

<p align="center">
  <strong>JetBrains-style Git for VS Code.</strong><br>
  A Commit tool window, changelists, Shelf, and a Log with a commit graph —<br>
  the same places you use in IntelliJ IDEA, WebStorm, PyCharm, and PhpStorm.
</p>

<p align="center">
  <img alt="VS Code" src="https://img.shields.io/badge/VS%20Code-1.93%2B-007ACC">
  <img alt="JetBrains style" src="https://img.shields.io/badge/style-JetBrains-1C1E24">
  <img alt="License" src="https://img.shields.io/badge/License-GPL--3.0-red">
</p>

GitCharm Plus brings the Git workflow from JetBrains IDEs into VS Code: a Commit tool window for committing, and a Git tool window for history. It is an independent project, not affiliated with or endorsed by JetBrains. IntelliJ IDEA, WebStorm, PyCharm, PhpStorm, and JetBrains are trademarks of JetBrains s.r.o.

| In a JetBrains IDE | In GitCharm Plus |
|:--|:--|
| Commit tool window (`Alt+0`) | **GitCharm Plus** in the activity bar: local changes, a commit message, Commit, and Commit and Push |
| Changelists | Changelist view: named lists, and files you can drag between them |
| Shelf | Shelf page: patches kept outside the repository, restorable in part |
| Git tool window / Log (`Alt+9`) | **GitCharm Plus Log** in the bottom panel: commit graph, branches, and tags |
| Annotate | Git annotations: inline blame and end-of-line ghost text, linked to the log |
| Interactive rebase | Interactive rebase editor: pick, reword, edit, squash, fixup, drop, and drag to reorder |

## The interface

**GitCharm Plus** in the activity bar is for committing. **GitCharm Plus Log** at the bottom is for history. Each screenshot shows one piece of the interface. The UI in the pictures is Simplified Chinese.

### Log

Branches and tags are on the left, commits on the right. The filter bar stays open. The current branch shows how far it is ahead and behind.

<p align="center">
  <img src="media/screenshots/plus-log.png" alt="Log: branches and tags on the left, commits on the right, filter bar left open" width="920">
</p>

### Branch menu

Right-click a branch on the left to check it out, create a branch from it, show its diff with the working tree, compare directories, merge, rebase, pull, push, rename it, or copy its name.

<p align="center">
  <img src="media/screenshots/plus-branch-menu.png" alt="Branch context menu" width="360">
</p>

### Commit menu

Right-click a commit on the right to copy the revision, open the full detail, compare it, create a branch, manage tags, check it out, create a patch, cherry-pick it, reset the current branch to it, or start an interactive rebase from it.

<p align="center">
  <img src="media/screenshots/plus-commit-menu.png" alt="Commit context menu" width="380">
</p>

### Compare a directory or file

Each side of the Diff page is a ref plus a path. The file or folder you clicked stays on the working tree; the other side is a branch and a path. **Show Diff** opens the result in the editor.

<p align="center">
  <img src="media/screenshots/plus-diff.png" alt="Diff page: main on the left, the working tree on the right, changed files below" width="460">
</p>

In the editor, right-click and open **GitCharm Plus**. The Explorer uses the same submenu: Show History, Compare Directory or File, Open Merge Editor, and Open Git Annotations.

<p align="center">
  <img src="media/screenshots/plus-editor-menu.png" alt="GitCharm Plus submenu on the editor context menu" width="680">
</p>

## This is a fork

GitCharm Plus is a fork of [RioNoir/GitCharm](https://github.com/RioNoir/GitCharm), maintained and published on its own. `RioNoir.gitcharm` and `liugui.git-charm` are two other extensions that are also named GitCharm. This extension is **GitCharm Plus** (`nifan950624.gitcharm-plus`).

Setting and command IDs still start with `gitcharm.`, so existing configuration keeps working.

## What this fork already changed

On top of the upstream features, this fork has already changed the following:

- **Gongfeng.** The existing pull request and issue panels show Gongfeng merge requests and issues, including avatars, and can check out a merge request from its source branch. Deleted files show their real path. A new merge request title defaults to the latest commit subject.
- **Log.** The branch list and the commit list are searched separately, and the filter bar stays visible. Branch compare uses compact colored chips. The commit graph can be hidden. File and folder history follows renames when filtering the path. Jumping from an annotation lands on that commit. Opening a diff reuses the same editor tab.
- **Commit and shelve.** The commit box can skip Git hooks. Setting changes aside uses Shelf; there is no Stash page. Amend can reuse the previous message. Files already in that commit are listed under **Previous commit**, below the current changes, and the whole block is faded so they are not mixed into the files you check. Changed files matching VS Code's `files.exclude` / `search.exclude` rules can be split into a separate **Secondary changes** section (unchecked by default), and group/partition headers across all views offer unified hover rollback and right-click actions.
- **Rebase and push.** Rebase works in editors that do not expose the rebase API, including Cursor. A rebase can start while the index already has staged files. When a remote hook rejects a push, the message is the reason the remote sent. Saving a file no longer walks the whole history just to compute ahead/behind.
- **Interface.** Section titles no longer carry an icon. Diff actions sit on one row in the file toolbar, instead of floating over the view toggles. The log filter bar stays open, and the search fields are square like the other inputs. Branch compare uses the theme's blue and purple, so the two sides are not the same color and it stays clear which side is which. The annotation jump is text only. In the Explorer, **Compare Directory or File…** is in the **GitCharm Plus** submenu, next to Show File History.
- **Removed.** The built-in AI features (commit messages, diff explanations, conflict help, and pull request titles) and the MCP server for coding assistants are gone. Conflicts still use VS Code's 3-way merge editor.

## ✨ Features

### 📝 Commit tool window

- Changes can be listed as a tree or a flat list, with an inline diff preview. You can commit only the checked files, across several repositories at once.
- A single file can be opened, reverted, deleted, added to `.gitignore`, or compared with a branch, tag, or commit.
- **Commit**, **Commit and Push**, and **Amend**. When there is nothing to commit, the button becomes **Publish Branch** or **Sync Changes**. When the local and remote branches have diverged, it asks whether to pull, rebase, or force-push with `--force-with-lease`.
- On first install, choose a view:

  | Mode | What it shows |
  |:--|:--|
  | **Simplified** | Staged and unstaged changes, grouped by repository (default) |
  | **Changelists** | PhpStorm-style named changelists, with files you can drag between lists |
  | **VS Code** | Native-style staged changes / changes, staged and unstaged in the list |

- Tabs include **Sync** (outgoing and incoming commits, with a badge), **Shelf**, **Worktrees**, **Pull Requests**, and **Issues**. Each tab can be hidden or reordered.

### 📜 Git tool window

- A commit graph, with branches and tags beside it. Filtering by text, author, branch, date, or repository searches the whole history.
- Commit details show per-file diffs, and you can **Cherry-pick selected changes** from a single file.
- **Compare branches** (⇄) shows commits that exist on one side and not the other. By default it compares what the current branch has beyond `main`.
- **Merge and view changes**: select several commits (across repositories) and see what they changed together. With two selected, **Snapshot** compares those two.
- A live **Uncommitted changes** row sits at the top of the graph.
- From the sidebar you can check out, merge, rebase, rename, delete, push, and pull a branch, or create a branch in every repository at once. Tags can be created, merged, pushed, and deleted from a commit's context menu.
- Author avatars come from the connected host. Email addresses are not sent to a third party.
- The log can be undocked on its own into an editor tab or a new window, or undocked together with the commit panel. You can set where it opens by default.

### 🔁 Interactive rebase

The editor is laid out the IntelliJ way: **pick**, **reword**, **edit**, **squash**, **fixup**, **drop** (or P/R/E/S/F/D). Reorder with drag or Alt+Up/Down, and write the new messages before the rebase starts. Git then stops only for **Edit** and for conflicts.

Start from a commit in the log, a branch in the sidebar, or **GitCharm Plus: Interactive Rebase…**. Commits that have already been pushed are marked first. Uncommitted changes are shelved and restored when the rebase finishes. After `git config --global sequence.editor "code --wait"`, `git rebase -i` in a terminal opens this editor too.

### 🔀 Pull requests and 🐞 issues

Supports **GitHub, GitLab, Bitbucket Cloud, Gitea/Forgejo, Azure DevOps, and Azure DevOps Server 2020+** (including self-hosted instances), detected from the remote URL. Sign in with the GitHub or Microsoft account already in VS Code, or with a personal access token.

- Browse, filter, and search pull requests and issues without leaving VS Code: open, mine, assigned to me, review requests, and mentions.
- Create a pull request in a Markdown editor (`@` mentions and tables) with a live diff preview.
- The detail view has an activity timeline, comments, reviewers, labels, CI checks, changed files with diffs, commits, plus **Merge** (optional strategy) and **Checkout**.
- From an issue you can **Create branch** (the name comes from `gitcharm.issues.branchNameTemplate`) or insert `#42` / `Fixes #42` into a commit message.
- On Azure DevOps, the issues page lists work items for any process template.

### 🗂️ Multi-repository workspaces

- Nested repositories and submodules are discovered automatically. Depth and ignored directories are configurable.
- Commit, sync, and branch actions apply to every repository.
- Each repository has its own color in the commit panel and log tabs. The Log Panel selects the first repository by default and switches between repositories from the top tab bar.
- Repositories you do not need can be hidden, remembered per workspace.

### 🧰 Also included

- **Shelf**: keep shelved changes as patches outside the repository, and restore them in part.
- **Worktrees**: create, open, lock, remove, and prune them on their own tab.
- **Status bar Git menu**: fetch, pull, push, and sync every repository at once, and manage branches, tags, and remotes per repository.
- **Git profiles**: switch the identity used for commits (`user.name` / `user.email`) per workspace.
- **Git annotations**: an inline blame column and end-of-line ghost text, linked to the log.
- **Conflicts**: conflicted files are pinned in a highlighted **Merge Conflicts** partition, resolved in VS Code's 3-way merge editor, and can be marked as resolved directly.
- **Compare a directory or file**: in the Explorer or the editor, right-click a file or folder, open **GitCharm Plus**, and choose **Compare Directory or File…**. The clicked path stays on the working tree; the other side is a branch and a path.
- **Protected branches**: committing or pushing to one asks first; a force push is refused.
- **Branches that lost their remote**: you are notified when a local branch's remote is deleted.

### ⚙️ Settings page

Configure it from **GitCharm Plus: Settings**. The page follows VS Code's own settings editor, with search, user/workspace scope, and a live preview for each category, including **Cloud integrations** for connecting a host account.

## 📦 Installation

Install **GitCharm Plus** from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=nifan950624.gitcharm-plus), or search for **GitCharm Plus** in the Extensions view. It activates when the workspace contains a Git repository.

**Requires:** VS Code `1.93` or newer, and Git.

### Install from source

Node.js `18` or newer:

```bash
npm install
npm run build
npm run package
code --install-extension gitcharm-plus-<version>.vsix
```

To work on GitCharm Plus itself, see [CONTRIBUTING.md](CONTRIBUTING.md).

## 🚀 Getting started

1. Open **GitCharm Plus** in the activity bar to commit, and **GitCharm Plus Log** in the bottom panel for history.
2. Click the branch in the status bar to open the Git menu, and the profile next to it to switch identity.
3. Run **GitCharm Plus: Settings** and connect a GitHub, GitLab, Bitbucket, Gitea, or Azure DevOps account.

## ⌨️ Commands and shortcuts

| Shortcut | macOS | Command |
|:--|:--|:--|
| `Ctrl+Alt+L` | `Cmd+Alt+L` | `GitCharm Plus: Focus Log Panel` |
| `Ctrl+Alt+K` | `Cmd+Alt+K` | `GitCharm Plus: Commit` |

Commands you will use often:

| Command | What it does |
|:--|:--|
| `GitCharm Plus: Branch Menu` | Open the Git menu. |
| `GitCharm Plus: Fetch All Remotes` | Fetch every remote of every repository. |
| `GitCharm Plus: Pull All (Update Project)` | Pull every repository, with merge or rebase. |
| `GitCharm Plus: Push All` / `Sync All (Pull + Push)` | Push every repository, or pull and then push. |
| `GitCharm Plus: Interactive Rebase...` | Interactively rebase the current branch. |
| `GitCharm Plus: Show File History` | Show the Git history of the current file. |
| `GitCharm Plus: Compare Directory or File…` | In the Explorer or the editor, right-click and choose it from the **GitCharm Plus** menu. The clicked file or folder stays on the working tree; the other side is a branch and a path. |
| `GitCharm Plus: Toggle Git Annotations` | Show or hide inline blame in the current editor. |
| `GitCharm Plus: Undock` | Move the log panel to an editor tab or a new window. |
| `GitCharm Plus: Switch Git Profile` | Switch the Git identity used by the workspace. |
| `GitCharm Plus: Settings` | Open the GitCharm Plus settings page. |
| `GitCharm Plus: Show Output Log` | Open the GitCharm Plus output log, useful when reporting a problem. |

Every command is under the **GitCharm Plus** category in the Command Palette. The full list is in the [command reference](REFERENCE.md#commands).

## ⚙️ Settings

The easiest place to change them is **GitCharm Plus: Settings**. Common ones are below; the full list is in the [settings reference](REFERENCE.md#settings).

| Setting | Default | Description |
|:--|:--|:--|
| `gitcharm.changesViewMode` | `simplified` | How changes are shown: `simplified`, `changelists`, or `vscode`. |
| `gitcharm.defaultCommitAction` | `commit` | The primary commit-button action: `commit`, `commitAndPush`, or `commitPushAndOpenPullRequest`. |
| `gitcharm.pullMode` | `ask` | How to pull: `ask`, `merge`, `rebase`, or `ffOnly`. |
| `gitcharm.fetchOnStartup` | `true` | Fetch every remote on startup. |
| `gitcharm.autoFetchInterval` | `0` | Minutes between fetches while VS Code is focused (`0` turns it off). |
| `gitcharm.protectedBranches` | `[]` | Protected branches, for example `main` or `release/*`. |
| `gitcharm.branchNameModels` | `[]` | Prefixes suggested when creating a branch, for example `feature/` or `bugfix/`. |
| `gitcharm.commitSignoff` | `false` | Add Signed-off-by to every commit. |
| `gitcharm.graphMaxCommits` | `1000` | How many commits the log graph loads (100–10000). |
| `gitcharm.gitLogDefaultLocation` | `panel` | Where the log opens: `panel`, `editorTab`, or `newWindow`. |
| `gitcharm.repositoryScanMaxDepth` | `1` | How deep to look for nested repositories in the workspace. |
| `gitcharm.repositoryScanIncludedFolders` | `[]` | Folders whose repositories are always listed, even when gitignored, for example `packages`. |
| `gitcharm.submoduleMaxDepth` | `5` | How deep nested submodules are shown (`0` hides them). |
| `gitcharm.projectColors` | `{}` | Each repository's color in multi-repository views. |
| `gitcharm.commitPanel.tabOrder` | all tabs | Order of the commit panel tabs, and which ones are hidden. |
| `gitcharm.issues.branchNameTemplate` | `{number}-{title}` | Suggested name when creating a branch from an issue. |
| `gitcharm.issues.commitReferenceTemplate` | `#{number}` | Text inserted when referencing an issue, for example `Fixes #{number}`. |
| `gitcharm.pullRequests.defaultMergeStrategy` | `merge` | The merge strategy selected in advance: `merge`, `squash`, `rebase`, or `fastForward`. |
| `gitcharm.pullRequests.deleteBranchAfterMerge` | `ask` | After merging a pull request: `ask`, `localAndRemote`, `remote`, `local`, or `never`. |
| `gitcharm.avatars.gravatar.enabled` | `false` | Fall back to Gravatar for avatars. This sends a hash of the author's email to gravatar.com. |

Example:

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

## 🌐 Languages

GitCharm Plus follows VS Code's display language: English, Deutsch, Español, Français, Italiano, 简体中文, 繁體中文.
Translations are welcome; see [Localization](CONTRIBUTING.md#localization).

## 🤝 Contributing

Contributions are welcome. Setup, the development workflow, and how to report a bug or request a feature are in [CONTRIBUTING.md](CONTRIBUTING.md).

## 🙏 Acknowledgements

GitCharm Plus uses [simple-git](https://github.com/steveukx/git-js), [React](https://react.dev/), [Zustand](https://github.com/pmndrs/zustand), [TanStack Virtual](https://github.com/TanStack/virtual), [Prism.js](https://prismjs.com/), [Codicons](https://github.com/microsoft/vscode-codicons), and [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme). This fork started from [RioNoir/GitCharm](https://github.com/RioNoir/GitCharm).

## 📄 License

Released under the GNU General Public License v3.0.

# Multica Workbench for Cindy

[中文](README.zh-CN.md)

A [Cindy](https://github.com/makecindy/cindy) plugin for working on a [Multica](https://github.com/multica-ai/multica) board: your issues, their discussions, agents and automations in a window of Cindy, and Cindy tasks started from an issue. It runs the `multica` program on your computer, macOS or Windows, official or self-hosted, and learns from its help what that one can do.

![An issue with its discussion and fields](docs/images/issue-en.png)

## What it does

- **Issues**: read, search the whole workspace (Cmd/Ctrl + F), filter, edit in place, comment with @mentions, sub-issues, dependencies, custom properties, agent runs with their logs.
- **Hand an issue to Cindy**: in the current folder, on a new branch or in an existing worktree, with the model and permission you chose once. The issue shows how the task is doing.
- **Inbox, projects, agents, automations, skills, docs, machines and the workspace**, as far as the program has them.
- **Every command** of the program with a form made from its help, for what has no page of its own.
- **[Extensions](docs/multica-extensions.md)**: a JSON file adds your team's own tools to an issue (macOS only so far).
- **In a chat**: `multica_read` and `multica_update`. The status, labels and the like of your own issues change at once. Comments, other people's issues and whatever reaches somebody else ask you first.
- **Together with [Cindy Office Buddies](https://github.com/Jratil/cindy-office-buddies)** (versions after 0.1.9): when its board is on as well, links and settings are the same in both.

More in [Using the workbench](docs/using.md). What it may do and what it keeps is in [SECURITY.md](SECURITY.md).

## Install

You need macOS or Windows, Cindy 0.1.168 or later and the `multica` program, signed in.

1. Best install it from Cindy's plugin marketplace: open **[Multica Workbench](https://share.cindy.app/s/7704wEJzNAB8RGSkjTJ_wAoABcv6tL-r?lang=en)** there, or search for it under **Plugins** in Cindy. Cindy brings new versions by itself then.
2. Open **Multica Workbench** in the left navigation, or its icon at the top right of the window, and press **Enable Multica**.

Without the marketplace: download `multica-workbench-<version>.cindy` from [Releases](../../releases) and open it with Cindy. New versions are up to you.

## Work on it

Node 22 or later, no dependencies.

```sh
npm run build     # writes the pages and scripts of plugin/ from src/
npm test
npm run preview   # writes dev/preview.html: the window on a made-up board, for any browser
```

Then install the folder `plugin/` with Cindy's plugin tools.

| Folder | What is in it |
| --- | --- |
| `src/multica` | The board's window (`panel`, `areas`, `extensions`) and the service behind it (`service`) |
| `src/app` | The plugin's own page and logic page around them |
| `plugin/node` | The program Cindy starts beside the plugin. It alone runs `multica`, on macOS in a sandbox. `system` has a file for each system |

- [Keeping up with Multica](docs/multica-updates.md): what to do when it has a new release.
- [Building it into another plugin](docs/embedding.md): how Cindy Office Buddies has the same window.

MIT licensed. Not an official project of Multica.

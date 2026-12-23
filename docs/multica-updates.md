# Keeping up with Multica

[中文](#跟上-multica-的更新)

The Multica window runs the `multica` program installed on the computer. The official one gets a release every few days, and self-hosted builds have some commands more and some fewer. The window never asks which one it is or which version it has. It reads the program's `--help`.

## What works by itself

- **Features** turn on when the help shows every command, argument and flag they need, and off when one is missing. The others keep working.
- **New commands** are on the command page after the next scan, with a form made from their help and a button that runs them. One that only reads and needs nothing also runs from its row in the list. Each belongs to the page of its group: `agent …` to agents, `squad …` to squads, an unknown group to the command page.
- **After an update** of the program, the command page opens on what changed until the owner has seen it: new commands and where they are used, options that came or went on the window's own pages, and what is gone.
- **What cannot work from the window** stays out: signing in, the daemon, commands that need a terminal or local files, and those that only work inside an agent's run.

A person has to look for what the help does not show, above all changed defaults and answers.

## When a release comes out

You need a Mac and Node. The program is not installed, and nobody signs in.

1. **Get the program.** Download the [official release](https://github.com/multica-ai/multica/releases) into a new, empty folder and check it before unpacking (`amd64` on an Intel Mac):

   ```sh
   cd "$(mktemp -d)" && pwd
   v=0.17.1; file=multica-cli-$v-darwin-arm64.tar.gz
   curl -fL --remote-name-all "https://github.com/multica-ai/multica/releases/download/v$v/{checksums.txt,$file}"
   grep "  $file$" checksums.txt | shasum -a 256 -c && tar -xzf "$file" multica
   ```

2. **Read the report.** In the repository, run `node scripts/cli-changes.mjs <that folder>`. It starts the program in the worker's sandbox, with `--help` and `--version` only. The first lines say whether anything breaks.

3. **Do what it lists at the end:**

   | The report says | What to do |
   | --- | --- |
   | A feature stops working | Open the file it names in `plugin/node/multica/features/`. Add the new command as another *way* of the row and let the operation run it. The old way stays, for older CLIs. |
   | No place yet | Add the command to one list in `plugin/node/multica/cli/places.cjs`: the page it belongs to, or the reason why it is not offered. |
   | Gone | Take it out of the same file. A deprecated command still runs, so there is time to replace it. |
   | It asks first, although it only reads | Add its last word to `readLeaves` in `plugin/node/multica/variants/official.cjs`. |
   | New flags of commands the window uses | Decide whether a feature should offer them. |

4. **Skim the commits** of the release, which the report links, for changed defaults and answers of those commands.

5. **Record the release.** Run the report again with `--write`. This renews `test/multica/worker/fixtures/official-cli.json`: names, arguments and types, one command per line, and none of the help's sentences.

6. **Run the tests:** `node --test "test/multica/**/*.test.js"`. They run the worker on the recorded program. A command without a place, a place for one that is gone and a feature the release breaks fail by name. On GitHub the workflow also downloads the recorded release for Windows, compares its help with the record and has the worker run it on a made-up board.

7. **Publish** soon if you repaired a feature. Otherwise it can wait for the next version. If you changed a feature, a place, `readLeaves` or what the scan says of a command (`plugin/node/multica/cli/scan.cjs`), raise `SCAN_VERSION` in `src/multica/service/store.js` first: a stored scan keeps what it was made with.

## Rules

- Record official releases only. Never write commands of a self-hosted build into the repository: the window learns them from its help.
- A build that spells a command differently gets a file in `plugin/node/multica/variants/`. One that serves a feature with other commands gets a way of the feature's row.
- To compare any two releases, record the older one into a file first: `node scripts/cli-facts.mjs <older folder> older.json`, then `node scripts/cli-changes.mjs <newer folder> --record older.json`.

---

# 跟上 Multica 的更新

Multica 窗口运行的是电脑上装好的 `multica` 程序。官方几天就发一版，自部署的版本命令有多有少。窗口从不问它是哪一家、哪个版本，只读它的 `--help`。

## 不用管的部分

- **功能**：帮助里有它要的全部命令、参数和选项就打开，缺一样就关掉，其他功能照常。
- **新命令**：下次扫描后就在命令行页里，表单按帮助生成，填好就能运行。只读又不用填什么的，还能在列表里直接运行。它归到同组命令所在的页面：`agent …` 归智能体，`squad …` 归小队，不认识的组归命令行页。
- **程序更新后**：命令行页先列出变化，直到主人看过：新命令和在哪里用、窗口各页用到的命令多了或少了哪些参数、哪些不能用了。
- **在窗口里用不了的**不会出现：登录、守护进程、要终端或本机文件的命令，以及只在智能体运行时有效的命令。

帮助里看不出来的要有人看，主要是默认值和返回内容变了。

## 官方发了新版

需要一台 Mac 和 Node。不用安装这个程序，也不用登录。

1. **拿到程序。** 把[官方发布包](https://github.com/multica-ai/multica/releases)下载到一个新建的空文件夹，核对以后再解压（Intel 的 Mac 用 `amd64`）：

   ```sh
   cd "$(mktemp -d)" && pwd
   v=0.17.1; file=multica-cli-$v-darwin-arm64.tar.gz
   curl -fL --remote-name-all "https://github.com/multica-ai/multica/releases/download/v$v/{checksums.txt,$file}"
   grep "  $file$" checksums.txt | shasum -a 256 -c && tar -xzf "$file" multica
   ```

2. **看报告。** 在仓库里运行 `node scripts/cli-changes.mjs <那个文件夹>`。程序在沙箱里启动，只用 `--help` 和 `--version`。开头几行就说明有没有东西会坏。

3. **按报告最后列的做：**

   | 报告里写的 | 要做的 |
   | --- | --- |
   | A feature stops working（功能用不了） | 打开它写出的 `plugin/node/multica/features/` 里的文件，把新命令加成这一行的另一种做法（way），让操作按它运行。旧做法留着，给旧版 CLI 用。 |
   | No place yet（还没有位置） | 在 `plugin/node/multica/cli/places.cjs` 里加进一个列表：它属于哪一页，或者为什么不提供。 |
   | Gone（没有了） | 从同一个文件里去掉。标了 deprecated 的还能运行，可以慢慢换。 |
   | Asks first（先确认），其实只读 | 把命令的最后一个词加进 `plugin/node/multica/variants/official.cjs` 的 `readLeaves`。 |
   | 窗口在用的命令多了选项 | 决定要不要用在功能里。 |

4. **翻一遍这一版的提交**（报告里有链接），看这些命令的默认值和返回内容有没有变。

5. **记录这一版。** 加上 `--write` 再运行一次报告，会更新 `test/multica/worker/fixtures/official-cli.json`：只有名字、参数和类型，一条命令一行，不含帮助里的句子。

6. **跑测试：** `node --test "test/multica/**/*.test.js"`。测试让进程侧按记录下来的程序跑一遍。命令没有位置、位置对应的命令没有了、功能被新版弄坏，都会报出名字。GitHub 上的流程还会下载同一版的 Windows 程序，核对帮助和记录是否一致，再让进程侧用它操作一个虚构的看板。

7. **发布。** 修过功能就尽快发，否则等下一版一起发。改过功能、位置、`readLeaves` 或扫描给命令记的内容（`plugin/node/multica/cli/scan.cjs`）的，先把 `src/multica/service/store.js` 里的 `SCAN_VERSION` 加一：存下的扫描结果用的还是当时的那一份。

## 规则

- 只记录官方版本。自部署版本的命令不要写进仓库，窗口会从它的帮助里读到。
- 同一个命令换了写法，在 `plugin/node/multica/variants/` 加一个文件；同一个功能换了别的命令，在那一行加一种做法。
- 想比较任意两版，先把旧的记到一个文件里：`node scripts/cli-facts.mjs <旧版文件夹> older.json`，再运行 `node scripts/cli-changes.mjs <新版文件夹> --record older.json`。

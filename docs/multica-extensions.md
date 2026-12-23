# Multica extensions

[中文](#multica-扩展)

An extension adds your team's own tools to the Multica window: what a query says about an issue, and buttons that run a command. It is one JSON file named `something.multica.json`. It holds no code. The plugin runs the commands it names, picks the fields it names and draws them itself.

Two kinds of commands can be used: those of the connected `multica` CLI, including the ones a self-hosted build adds, and other command line tools installed on the computer.

Complete sample: [examples/devtools.multica.json](examples/devtools.multica.json).

## Load it

In the Multica window, open **⋯ → Extensions**. Files in `~/.multica/extensions` are listed there. For any other place, choose the folder. The page shows every command, address and folder the file uses. Nothing runs until you enable it, and it is enabled for the current connection only.

The plugin keeps the version you approved. When the file changes, the page lists what is different and keeps using the approved version until you accept the new one. A folder under version control works well: pull, then accept.

## The file

| Field | Meaning |
| --- | --- |
| `multica` | Always `1`. |
| `key`, `name`, `version`, `author`, `about` | `key` (lowercase letters, digits, hyphens) identifies the extension. `author` and `about` are optional. |
| `programs` | Tools other than `multica`. |
| `values` | What to look for in an issue. |
| `settings` | Text the owner fills in once, such as a default repository. |
| `cards` | Queries shown on an issue. They run when the issue is opened. |
| `buttons` | Commands that run after a click and a confirmation. |

A field the plugin does not know is an error, so a typo never goes unnoticed.

### `programs`

```json
"programs": { "dev": { "command": "devtool", "hosts": ["gateway.example.test"], "folder": "~/.devtool", "help": "https://docs.example.test/devtool" } }
```

- `command` is a name, not a path. The plugin looks in `~/.multica/bin`, `~/.local/bin`, `/opt/homebrew/bin` and `/usr/local/bin`. It must be a native macOS program. Tools that need an interpreter such as Python or Node are not supported yet.
- `hosts` are the only addresses it can reach. Write `http://…` for one without encryption. Without `hosts` it has no network.
- `folder` is the one folder it can read and write, usually where it keeps its sign-in. It is a dot folder directly in the home folder. Folders with keys or other tools' sign-ins, such as `~/.ssh` and `~/.aws`, are refused.
- `help` is an address shown when the program is not installed.
- Each program is listed once.

All its traffic goes through a gate on this computer, so the tool has to respect the usual `HTTP_PROXY` and `HTTPS_PROXY` variables. When a command fails, the card names the addresses it was kept from. Remember the one a tool uses to renew its sign-in.

The tool signs in by itself, in a terminal, and keeps the sign-in in its folder. One kept in the macOS keychain cannot be used. An extension never holds a password or token.

### `values` and `settings`

```json
"values": { "req": { "label": "Requirement", "find": ["external:dev", "metadata:dev", "text:DEV-#"], "ask": "DEV-…" } }
```

`find` is tried in order:

| Source | Value |
| --- | --- |
| `external:<source>` | The issue's external reference from that source |
| `metadata:<name>` | The issue's metadata |
| `property:<name>` | A custom property |
| `text:<pattern>` | The first match in the title or description. `#` stands for digits |
| `branch` | The branch of the task linked to the issue |

With `ask`, a value nobody found can be typed on the issue. The plugin remembers it for that issue on this computer. Without `ask`, cards that need it are left out.

### `cards`

```json
{ "key": "mrs", "name": "Merge requests",
  "run": ["dev", "mr", "list", "--search", "{req}", ["--branch", "{branch}"], "--json"],
  "show": { "list": "items", "status": "{state}", "key": "!{iid}", "title": "{title}", "time": "{updated_at}", "link": "{web_url}" },
  "tones": { "done": { "merged": "Merged" }, "wait": ["opened"] },
  "rows": 2 }
```

- `run` lists the arguments one by one. There is no shell. The first word is a program of the file or `multica`. The second is the command itself and cannot be a placeholder.
- `{name}` is replaced by a value, a setting or one of `{issue.id}`, `{issue.key}`, `{issue.title}`, `{issue.url}`, `{issue.project}`. In an option it stands behind the `=` only. A nested list is left out when its value is missing.
- Write the whole command before the first placeholder, so that a value can never pick another one.
- The command has to print JSON. `show.list` says where the rows are: a path such as `data.items`, or `""` when the answer is the list. Without `list` the answer is one record.
- `status`, `key`, `title`, `note`, `time` and `link` take text with paths such as `{owner.name}` or `{sprints.0.name}`. `{due|date}` shows a time as a day. `time` is one path and is shown as an age. In `link`, `{web_url|https}` opens an `http://` address as `https://`, for a service that answers both; the full page opens `https://` links only.
- `tones` gives status words a colour: `run`, `wait`, `done`, `bad` or `off`. An object also replaces the word, and an empty text leaves only the dot.
- `rows` is how many rows show before **Show all**, 1 to 5.
- For `multica`, only commands that read are allowed here. Write arguments before options.

### `buttons`

```json
{ "key": "deploy", "name": "Deploy to test", "run": ["dev", "release", "create", "--branch", "{branch}", "--env", "{env}"],
  "ask": { "env": { "label": "Environment", "options": ["test1", "test2"] } }, "after": ["pipes"] }
```

`ask` lists what to fill in each time. `after` names cards to load again once the command has succeeded. The window shows the full command line and asks before it runs.

## Limits

- The file is at most 64 KB, with 4 programs, 8 cards and 8 buttons.
- A query may take 20 seconds and a button 60. Results of a query are reused for five minutes.
- macOS only. An extension's programs run in a sandbox, which Windows does not have.

---

# Multica 扩展

扩展把团队自己的工具加进 Multica 窗口：在任务上显示查询结果，用按钮运行命令。一个扩展就是一个名为 `某某.multica.json` 的 JSON 文件，里面没有代码。命令由插件运行，字段由插件取，界面也由插件画。

可以用两类命令：已连接的 `multica` CLI 的命令（包括自部署版本多出来的），以及电脑上装好的其他命令行工具。

完整示例：[examples/devtools.multica.json](examples/devtools.multica.json)。

## 加载

在 Multica 窗口里打开「⋯ → 扩展」。放在 `~/.multica/extensions` 的文件会直接列出来，放在别处就选那个文件夹。页面会列出这个文件要用的全部命令、地址和文件夹，点了启用才会运行，而且只对当前连接启用。

插件保存你确认过的版本。文件变了以后，页面列出差别，在你接受之前一直用旧版。放在团队的 Git 仓库里最方便：拉取以后点一下更新。

## 文件内容

| 字段 | 含义 |
| --- | --- |
| `multica` | 固定写 `1` |
| `key`、`name`、`version`、`author`、`about` | `key`（小写字母、数字、连字符）是扩展的唯一标识；`author` 和 `about` 可以不写 |
| `programs` | `multica` 以外要用的程序 |
| `values` | 从任务里找的值 |
| `settings` | 填一次就行的文字，例如默认仓库 |
| `cards` | 任务上的查询结果，打开任务时运行 |
| `buttons` | 点了并确认后才运行的命令 |

插件不认识的字段会报错，写错了能马上发现。

### `programs`

```json
"programs": { "dev": { "command": "devtool", "hosts": ["gateway.example.test"], "folder": "~/.devtool", "help": "https://docs.example.test/devtool" } }
```

- `command` 只写名字，不写路径。会在 `~/.multica/bin`、`~/.local/bin`、`/opt/homebrew/bin`、`/usr/local/bin` 里找。必须是 macOS 原生程序，要靠 Python、Node 等解释器运行的工具暂不支持。
- `hosts` 是它唯一能连的地址。没加密的写成 `http://…`。不写就不能联网。
- `folder` 是它唯一能读写的文件夹，一般是它存登录信息的地方，只能是个人文件夹下的一个点开头的文件夹。`~/.ssh`、`~/.aws` 这类存密钥或其他工具登录信息的不允许写。
- `help` 是没装这个程序时给出的说明地址。
- 同一个程序只写一次。

程序的全部网络请求都经过本机的一道关口，所以它要支持常见的 `HTTP_PROXY`、`HTTPS_PROXY` 环境变量。命令失败时，卡片会写出被拦下的地址。别漏了工具刷新登录时要连的那个地址。

登录由工具自己在终端里完成，登录信息要存在它自己的文件夹里，存在 macOS 钥匙串里的用不了。扩展里不放密码和令牌。

### `values` 和 `settings`

```json
"values": { "req": { "label": "Requirement", "find": ["external:dev", "metadata:dev", "text:DEV-#"], "ask": "DEV-…" } }
```

`find` 按顺序找：

| 来源 | 取到的值 |
| --- | --- |
| `external:<来源>` | 任务在这个来源的关联编号 |
| `metadata:<名称>` | 任务的元数据 |
| `property:<名称>` | 自定义属性 |
| `text:<样式>` | 标题或描述里第一个符合的文字，`#` 代表一串数字 |
| `branch` | 绑定会话所在的分支 |

写了 `ask` 的值，找不到时可以在任务上填，插件在本机记住这个任务的值。没写 `ask` 又找不到，用到它的卡片就不显示。

### `cards`

```json
{ "key": "mrs", "name": "Merge requests",
  "run": ["dev", "mr", "list", "--search", "{req}", ["--branch", "{branch}"], "--json"],
  "show": { "list": "items", "status": "{state}", "key": "!{iid}", "title": "{title}", "time": "{updated_at}", "link": "{web_url}" },
  "tones": { "done": { "merged": "Merged" }, "wait": ["opened"] },
  "rows": 2 }
```

- `run` 一个一个列出参数，不经过 shell。第一个是程序（文件里声明的，或 `multica`），第二个是命令本身，不能用占位符。
- `{名字}` 换成值、设置，或 `{issue.id}`、`{issue.key}`、`{issue.title}`、`{issue.url}`、`{issue.project}`。在选项里只能写在 `=` 后面。套一层数组的几项在缺值时整组省略。
- 把完整的命令写在第一个占位符前面，这样填进来的值不会变成另一条命令。
- 命令要输出 JSON。`show.list` 说明列表在哪：`data.items` 这样的路径，或者整个结果就是列表时写 `""`。不写 `list` 表示结果是一条记录。
- `status`、`key`、`title`、`note`、`time`、`link` 里用 `{owner.name}`、`{sprints.0.name}` 这样的路径取字段，`{due|date}` 把时间显示成日期。`time` 只能是一个路径，显示成多久以前。`link` 里写 `{web_url|https}`，会把 `http://` 地址改成 `https://` 打开，适合两种都支持的服务；整页视图只能打开 `https://` 链接。
- `tones` 给状态词上色：`run`、`wait`、`done`、`bad`、`off`。写成对象还能换成别的文字，空文字表示只显示圆点。
- `rows` 是直接显示几行（1–5），其余点「查看全部」。
- `multica` 的命令在卡片里只能用查询类的，位置参数写在选项前面。

### `buttons`

```json
{ "key": "deploy", "name": "Deploy to test", "run": ["dev", "release", "create", "--branch", "{branch}", "--env", "{env}"],
  "ask": { "env": { "label": "Environment", "options": ["test1", "test2"] } }, "after": ["pipes"] }
```

`ask` 是每次运行前要填的内容，`after` 是运行成功后要重新查的卡片。运行前会显示完整命令并确认。

## 限制

- 文件最大 64 KB，最多 4 个程序、8 张卡片、8 个按钮。
- 查询最长 20 秒，按钮最长 60 秒。同一个查询 5 分钟内不重复运行。
- 只支持 macOS。扩展的程序都在沙箱里运行，Windows 没有沙箱。

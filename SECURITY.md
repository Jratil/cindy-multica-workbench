# Security

[中文](#中文)

The plugin has no server and no account of its own. It runs the `multica` program you chose on this computer, with that program's own sign-in, and does nothing until you enable it.

A native confirmation of Cindy's comes before a program runs for the first time, before a connection is tested, before a task is unlinked and before new tasks may use full access. In the window, your click is the consent for one change to the board, for one link and for one new task: the page has shown its folder, branch, instruction, model and permission, and Cindy asks again only if uncommitted changes came up since. Commands run from the **Commands** page and buttons of extensions show the full command line first, unless the command only reads.

A change asked for in a chat is always confirmed natively when it is to somebody else's issue, makes a new issue, assigns or unassigns, mentions somebody, has somebody else follow, puts a person into a property, starts or stops an agent or deletes a comment. Your own issues are those assigned to you, created by you and not in another person's hands, or linked to a task on this computer. For the other changes to them the settings of the window say when Cindy asks: every time, only before words go out under your name (comments, titles, descriptions and text properties; this is the default), or never. The permission of the conversation applies besides.

## What it keeps

In its private folder on this computer: the chosen location, the file's fingerprint, the profile's name, service addresses, account and workspace identifiers, task links, the program's command names and summaries, approved extension files with their settings, the values typed for them on issues, the model and permission of new tasks, when a chat asks, and the secrets of the next section. It stores no token, no issue text and no comment.

## Your other plugins with this board

The links to conversations, the model and permission of new tasks and when a chat asks are the same in every plugin on this computer that has this board and where it is on. Besides this one that is [Cindy Office Buddies](https://github.com/Jratil/cindy-office-buddies). Cindy hands a copy from one plugin to the other, which takes it over and deletes it. A copy holds the links (local alias, name of the project, identifiers of the issue and the conversation, external numbers, branch), these choices and the identifiers of conversations that summaries leave out. It holds no connection, no location of a program, no sign-in, no issue text and no comment. Whether the board is on and which program may run stays each plugin's own.

A copy does not say who handed it over, and other plugins could hand one over as well. So each side gives the other a random secret, which Cindy hands to that plugin alone, and a copy without it is thrown away.

## Permissions

| In `plugin/ghost.json` | What it is for |
| --- | --- |
| `node` | The worker that runs `multica`, extension programs and the system's Git, on demand. Node has the rights of your user account, whether the board is enabled or not |
| `pick`, `confirm` | Choosing a folder, and the confirmations above |
| `fs` | The private folder above |
| `agent.tasks`, `agent.targets` | Starting a Cindy task you have checked, or sending to one you picked |
| `showTaskPreferences: false` | Cindy shows no model and permission of its own for these tasks. Both are chosen in the window, full access included |
| `agent.observe`, `history` | Which projects and tasks there are, how linked tasks are doing, and opening them. No conversation is read |
| `storage` | Handing the copies of the last section to your other plugin and taking those it hands over. Data of other plugins cannot be read |
| `multica_read`, `multica_update` | The two tools for chats, only while the board is enabled. The second one changes the board, with the confirmations above |
| `multica_page`, `workbench_page` | For the plugin's page in the sidebar only. Models never see them |

There is no `network`: neither page nor logic page can reach the internet. The logic page asks Cindy itself which models there are (`/agent-models`), for the name of the one you chose.

## How programs run

- **`multica`** gets explicit arguments, made of recognised help and fixed actions, without a shell in between. Help is read offline. The first search looks at a fixed set of folders without running anything. After your confirmation, each `config show` may read one profile. The page gets only checked HTTPS origins and the profile's name. Credential files are not parsed.
- **On macOS** the program runs in the system's sandbox: it reads one sign-in file, writes nothing, starts no other program and reaches only the tunnel below. Offline commands, `config show` among them, reach no network at all.
- **Windows has no sandbox.** `multica.exe` runs with the rights of your account there, as in a terminal, and the first confirmation says so. What is left is this: its fingerprint is checked before and after every command. It has to lie on a drive of this computer, not on the network or behind a link. It gets a handful of environment variables and proxy settings that lead to the tunnel below, or nowhere for offline commands. An answer that did not come through the tunnel does not count. Windows does not tell the plugin whether another account may write to the program's folder, so the fingerprint alone shows that the file is still the one you confirmed.
- **The network** is one short-lived, authenticated tunnel on this computer that lets through HTTPS to the expected address, without opening TLS.
- **Before every write** the signed-in account, the workspace and the membership are checked. A read may rely on a check less than a minute old while the profile's file is unchanged. Nothing runs when the connection does not match, the file's fingerprint has changed or, on macOS, the program cannot be isolated.
- **Extension programs** run on macOS only. They are named in a file you approve, with their command words, addresses and one dot folder. They run in the same kind of sandbox: no child processes, only the listed addresses, only that folder. Folders with keys or other tools' sign-ins are refused. To open that folder a program can also see the names, not the contents, of what lies directly in the home folder.
- **Git** is the system's own, on Windows the installed Git for Windows. It has no network, which the sandbox sees to on macOS and a setting of Git on Windows. It writes only to make the worktree you confirmed. On Windows it follows your settings for line endings, long paths, symbolic links and trusted folders, and a filter that the project's own Git configuration names runs as it would in a terminal.
- **Results** are shown as text. What a chat reads goes to the model of that chat. Opening an issue gives no instruction to a model.

This cannot prove that a tampered `multica`, an installation folder others can write to or a compromised server is safe. Choose only a program and a configuration you trust, and keep credentials out of titles, instructions and field values: the program receives them as arguments.

## Report a problem

Please use a private [security advisory](../../security/advisories/new) for anything that lets board text, an extension or another program go beyond the above.

---

# 中文

插件没有自己的服务器和账号。它在这台电脑上运行你选定的 `multica` 程序，登录由程序自己管理。启用之前什么都不做。

第一次运行程序、测试连接、解除会话绑定，以及让新会话使用完全访问之前，都先弹出 Cindy 的原生确认框。在窗口里，你的点击就是对这一项看板修改、这一次绑定或这一个新会话的确认：页面已经显示了新会话的目录、分支、指令、模型和权限，只有在那之后又出现了未提交改动时才会再问。「命令行」页里的命令和扩展的按钮，除了只读的，都先显示完整命令行再运行。

对话里要求的修改，以下几种每次都弹原生确认框：改别人的任务、新建任务、指派或移除负责人、提及别人、让别人关注、把人填进自定义属性、启动或取消智能体、删除评论。自己的任务是指分配给你的、你创建后没派给别人的，或者绑定了本机会话的。对它们的其余修改，按窗口「设置」里选的询问：每次都问；只在以你的名义发出文字之前问（评论、标题、描述和文本属性，这是默认）；或者都不问。那个对话本身的权限照样生效。

## 保存什么

保存在这台电脑的插件私有目录里：选定的位置、程序指纹、配置名、服务地址、账号和工作区标识、会话绑定、程序的命令名和简介、已确认的扩展文件和设置、你在任务上为扩展填的值、新会话用的模型和权限、对话里改任务时什么时候问你，以及下一节说的暗号。不保存令牌、任务正文和评论。

## 你的其他带这个看板的插件

绑定的会话、新会话的模型和权限、对话里改任务时什么时候问你，在这台电脑上所有带这个看板并且已经启用它的插件里都一样。除了这个插件，现在还有 [Cindy 伙伴办公室](https://github.com/Jratil/cindy-office-buddies)。由 Cindy 把一份副本从一个插件交给另一个，对方收下后就删掉副本。副本里有绑定（本地代号、项目名、任务和会话的标识、外部编号、分支名）、上面这几项选择，以及总结要跳过的会话标识；没有连接、程序位置、登录信息、任务正文和评论。看板要不要启用、允许运行哪个程序，仍由每个插件自己决定。

副本上不写是谁交来的，别的插件也可能交一份过来。所以两边各给对方一个随机暗号，由 Cindy 只交给那一个插件；没带暗号的副本一律丢掉。

## 权限

| `plugin/ghost.json` 里的声明 | 用途 |
| --- | --- |
| `node` | 按需启动的进程，运行 `multica`、扩展用到的程序和系统自带的 Git。Node 具有当前系统用户的权限，与看板是否启用无关 |
| `pick`、`confirm` | 选择文件夹，以及上面说的确认框 |
| `fs` | 上面的私有目录 |
| `agent.tasks`、`agent.targets` | 新建你核对过的 Cindy 会话，或发送给你选定的会话 |
| `showTaskPreferences: false` | Cindy 不再为这些会话另外显示模型和权限，两项都在窗口里选，包括完全访问 |
| `agent.observe`、`history` | 列出项目和会话，显示已绑定会话的状态并打开它们。不读取会话内容 |
| `storage` | 把上一节说的副本交给你的另一个插件，并收下它交来的。读不到其他插件的数据 |
| `multica_read`、`multica_update` | 供对话使用的两个工具，只在看板启用后可用，后一个会修改看板，按上面说的确认 |
| `multica_page`、`workbench_page` | 只供插件在侧栏里的页面使用，模型看不到 |

没有声明 `network`：页面和后台都不能访问互联网。后台只向 Cindy 查询有哪些模型（`/agent-models`），用来显示你选的那个的名字。

## 程序怎样运行

- **`multica`** 的参数逐项传递，由已识别的帮助和固定动作组成，中间不经过 shell。帮助离线读取。第一次查找只看固定的几个目录，不运行任何程序。经你确认后，每次 `config show` 只读一个配置。页面只拿到核验过的 HTTPS 地址和配置名。插件不解析凭据文件。
- **在 macOS 上**，程序在系统沙箱里运行：只能读一个登录文件，不能写入，不能启动别的程序，联网只能到下面说的隧道。包括 `config show` 在内的离线命令完全不能联网。
- **Windows 没有沙箱。** `multica.exe` 以你的账户权限运行，和在终端里一样，第一次确认时会写明。保留的限制是：每条命令前后都核对程序指纹；程序必须在本机磁盘上，不能在网络位置，也不能经过链接；只给它几个必要的环境变量，代理设置指向下面说的隧道，离线命令的代理哪里都到不了；没有经过隧道的结果一律不认。插件在 Windows 上看不出别的账户能不能改程序所在的文件夹，只能靠指纹确认文件还是你确认过的那一个。
- **联网**只经过一条短时、带认证的本机隧道，它只放行到预期地址的 HTTPS 连接，不解开 TLS。
- **每次写入前**都核对登录身份、工作区和成员关系。配置文件没有变化时，只读请求可以沿用一分钟内通过的核对。连接不匹配、程序指纹变化，或在 macOS 上无法隔离时停止。
- **扩展用到的程序**只在 macOS 上运行，由你确认过的文件写明，包括命令、地址和一个点开头的文件夹。它们在同类沙箱里运行：不能派生进程，只能连写明的地址，只能读写那一个文件夹。存放密钥或其他工具登录信息的文件夹一律拒绝。为了打开那个文件夹，程序还能看到个人文件夹下一层有哪些名字，看不到内容。
- **Git** 用系统自带的，在 Windows 上用已安装的 Git for Windows。它不能联网：在 macOS 上由沙箱限制，在 Windows 上由 Git 自己的设置限制。只有创建你确认过的工作树时才会写入。在 Windows 上，换行符、长路径、符号链接和受信任的文件夹按你的 Git 设置；项目自己的 Git 配置里写了过滤器的，会像在终端里一样运行。
- **结果**只当文字显示。对话读到的内容会发给这个对话所用的模型。打开任务不会给模型任何指令。

以上不能证明被改动过的 `multica`、别人能写入的安装目录或被攻破的服务器是安全的。请只选可信的程序和配置，不要在标题、指令和字段里写凭据，这些内容会作为参数传给程序。

## 报告问题

如果看板内容、扩展或其他程序能越过上面的限制，请通过私密的[安全公告](../../security/advisories/new)告诉我。

# Building it into another plugin

[中文](#放进别的插件)

Another Cindy plugin can have the board's window inside its own page. A plugin only runs scripts it was packed with, so it takes this repository at a fixed version while it is built. [Cindy Office Buddies](https://github.com/Jratil/cindy-office-buddies) does so.

`scripts/parts.mjs` is the contract. It names

- `PAGE_MODULES` and `PAGE_EXPORTS`: the modules of the window in the order to bundle them in, and the names to use from them. `waitLayer`, `NoticeStack` and `copyText` are among them, so that the page round the window can wait, tell and copy the same way;
- `LOGIC_MODULES` and `LOGIC_EXPORTS`: the same for the logic page;
- `STYLES`: the style sheets, in their order;
- `WORKER`: the folder of the program Cindy starts beside the plugin;
- `TOOLS`: the tools to declare in `ghost.json`, as `plugin/ghost.json` has them.

Bundle each list into a scope of its own that gives out only the listed names. What else is in there can change with any version.

## In the page

```js
const link = new MulticaLink(bridge);
const panel = new MulticaPanel({
  root, bar,                        // elements for the pages and for their controls
  lang: 'zh', reduced: false,       // 'zh' or 'en', and whether movements are off
  request: (op, payload) => link.request(op, payload),
  invalidateRead: () => link.request('state').catch(() => {}),
  changed: () => {},                // the linked tasks did: panel.state.bindings
  onPlace: () => drawList(panel.places(), panel.place),
  statusOf: (taskId) => null,       // 'running', 'awaiting', 'error', 'done', 'idle' or null
  openTask: async (taskId) => true,
});
panel.open();
```

- `bridge` is `{ viewId, request(type, payload, timeout) }` in a page that shares the plugin's origin. Its `request('mc-begin', { nonce })` has to end in `MulticaRouter.handle({ op: 'begin', viewId, nonce }, 'channel')`. In a page of the MCP Apps kind it is `{ viewId, app }` with the connected App.
- `panel.places()` lists the pages with name, icon (a path in a box of 16), group and numbers, `panel.goTo(key)` opens one. A line parts two groups, the group `PLACE_FOOT` stands at the foot. The list itself is yours to draw.
- `panel.update()` after `statusOf` has other answers, `panel.back()` for Escape (false when there is nothing to go back from), `panel.unsaved` before you close it, `panel.close()` and `link.close()` at the end.
- `panel.shown = false` while it is out of sight: it starts no reading then.
- Optional: `openWeb(url)` where the page cannot open a link itself, `projectGroup({ taskId, alias })` with `grouped(taskId)` when your plugin has a list of its own that linked tasks can go into.

The styles need these variables on `:root`: `--co-bg`, `--co-paper`, `--co-chip`, `--co-hover`, `--co-line`, `--co-text`, `--co-text-2`, `--co-text-3`, `--co-cta`, `--co-cta-fg`, `--co-focus`, `--co-wait`, `--co-error`, `--co-done`, `--co-run`, `--co-live`, `--co-shadow`, `--co-ease`, `--co-fast`, `--co-font`, and the class `theme-dark` on `<html>` in the dark. `src/app/page.css` has them all.

## In the logic page

```js
const service = new MulticaService({ host: cindy, plugin: { zh: '我的插件', en: 'My plugin' } });
const router = new MulticaRouter(service, (viewId) => isStillThere(viewId), undefined, (viewId) => tellOtherPages(viewId));
```

- The tool `MULTICA_TOOL` goes to `router.handle(args, 'app', callId)`, and `router.leave(viewId)` ends a page's visit.
- The chat tools `BOARD_READ` and `BOARD_WRITE` go to `runBoardTool(service, tool, args, callId, changed)`. `changed(revoked)` says that the board is another now, or with `true` that access to it was lost.
- `plugin` is how the service names your plugin in its questions; `summaries: true` when it sums up conversations and leaves linked tasks out of that.
- Optional: `protect(taskId, project)` for a task that was just linked, `invalidate()` when others are linked now, `projectLinks(data)` after the links were read or saved, `models()` for Cindy's list of models when it does not come from `/agent-models`.
- `share: { self, heard }` makes links and choices the same in all plugins with the board (`src/multica/service/common.js` lists them; `self` is the id of yours). Call `service.meet()` every few seconds while one of your pages is on show; `heard()` says that something came from another plugin, and the page calls `panel.renew()` then. It needs `storage` among the `hostTools`.
- `service.receivedTask(binding)`, `ownsProjectTask(id)`, `protectedTask(id)` and `pendingProject(folder)` answer what your plugin may have to know of a task.

`ghost.json` needs `node`, `fs`, `pick`, `confirm`, `agent.tasks`, `agent.targets`, `agent.observe` and `hostTools: ["history"]` (with `"storage"` for `share`), as in `plugin/ghost.json`, and `showTaskPreferences: false`: the window itself has the model and permission of new tasks. The data goes into `multica.json` and `multica-extensions.json` of your plugin's own folder: two plugins do not share a connection.

---

# 放进别的插件

别的 Cindy 插件可以把看板窗口放进自己的页面。插件只能运行打包时带上的脚本，所以要在构建时按固定版本取用这个仓库。[Cindy 伙伴办公室](https://github.com/Jratil/cindy-office-buddies)就是这样做的。

约定写在 `scripts/parts.mjs` 里：

- `PAGE_MODULES`、`PAGE_EXPORTS`：窗口的模块（按打包顺序）和可以使用的名字，其中的 `waitLayer`、`NoticeStack`、`copyText` 让外面的页面也用同样的等待、提示和复制；
- `LOGIC_MODULES`、`LOGIC_EXPORTS`：后台的模块和名字；
- `STYLES`：样式表，按顺序；
- `WORKER`：Cindy 在插件旁边启动的程序所在目录；
- `TOOLS`：要在 `ghost.json` 里声明的工具，写法照 `plugin/ghost.json`。

每组模块打包进各自的作用域，只交出列出的名字。其他内容任何版本都可能变。

用法见上面英文部分的代码，要点如下：

- 页面里建 `MulticaLink` 和 `MulticaPanel`，页面列表由你来画：`panel.places()` 给出名称、图标、分组和数字，`panel.goTo(key)` 打开。
- `statusOf` 有新结果时调 `panel.update()`；Esc 交给 `panel.back()`；关闭前看 `panel.unsaved`；看不见时设 `panel.shown = false`，它就不再读取。
- `:root` 要有上面列出的 `--co-*` 变量，深色时 `<html>` 带 `theme-dark`，全套写法见 `src/app/page.css`。
- 后台里建 `MulticaService` 和 `MulticaRouter`，把 `multica_page` 交给 `router.handle`，两个对话工具交给 `runBoardTool`。
- `share: { self, heard }` 让绑定和选择在所有带看板的插件里是同一份（名单在 `src/multica/service/common.js`，`self` 是你的插件 id）。有页面开着时每隔几秒调一次 `service.meet()`；`heard()` 表示收到了别的插件改的东西，页面这时调 `panel.renew()`。需要在 `hostTools` 里加 `storage`。
- 权限照 `plugin/ghost.json`，并声明 `showTaskPreferences: false`：新会话的模型和权限在窗口里选。数据存在你的插件自己的目录里，两个插件之间不共享连接。

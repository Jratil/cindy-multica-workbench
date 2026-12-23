// Saved views and quick actions: two areas without a page, which belong to the issues (../panel/panel.js). A view stands in
// the place of the whole workspace in the list, as `board.workspace.view`. The actions stand at the end of an issue's menu,
// and each shows the comment it writes before it writes it.

// The pages of the board that a view belongs to, in the order of the menu.
const SCOPES = { workspace: ['全部任务', 'All issues'], my: ['我的任务', 'My issues'], project: ['项目', 'Projects'] };
// What became of whom an action is for when no new run began, by the first word the program has for it, and why it was blocked.
const JOINS = ['会在正在做的那次里看到它', 'sees it in the run that is under way'];
const LATER = { coalesced: JOINS, steered: JOINS, deferred: ['晚点开始', 'starts later'], blocked: ['没有开始', 'did not start'] };
const WHY = { runtime_offline: ['机器不在线', 'the machine is offline'], runtime_unusable: ['机器上的程序不能用', 'its program cannot run on that machine'], invocation_not_allowed: ['你不能叫它做事', 'you may not ask it'],
  target_unavailable: ['它现在不能用', 'it cannot be used now'] };

export class IssueAreas {
  /** `kit`: the panel's own drawing helpers {button, actions, hint}. */
  constructor(panel, kit) { Object.assign(this, { panel, kit }); }

  get o() { return this.panel.areas.tools(); }
  // Both are kept with the areas. The views are read once a visit, and again when somebody refreshes the list (wanted() there).
  get views() { return this.panel.areas.state.views.data || []; }
  get rows() { return this.panel.areas.state.quick.data; }

  // ── Saved views ──

  /** The views among the scopes: one by its name, several behind a button with the name of the one on show. */
  scope() {
    const { panel, views, o } = this, on = panel.page === 'issues' && panel.viewed, many = views.length > 1, name = o.esc(on ? on.name : many ? o.t('视图', 'Views') : views[0]?.name);
    return views.length || on ? `<button type="button" data-mc="view" aria-pressed="${!!on}" title="${name}"${many ? ` aria-haspopup="true" aria-expanded="false"${on ? ` aria-label="${o.t('视图：', 'View: ') + name}"` : ''}` : ''}><span>${name}</span>${many ? o.icon('caret') : ''}</button>` : '';
  }

  pick(el) {
    const { panel, views, o } = this, now = panel.viewed, order = Object.keys(SCOPES), rank = (v) => order.indexOf(v.scope) + 1 || order.length + 1, all = [...views].sort((a, b) => rank(a) - rank(b));
    if (all.length < 2) return this.show(all[0] || now);
    const mixed = rank(all[0]) !== rank(all.at(-1));
    return panel.areas.choices(el, o.t('视图', 'Views'), all.map((v) => ({ name: v.name, on: v.id === now?.id, meta: v.project?.name, group: mixed ? o.w(SCOPES[v.scope] || v.scope) : '', take: () => this.show(v) })));
  }

  // One that was left for 我的 is found again as it was.
  show(view) {
    const { panel } = this, { board } = panel;
    if (board.workspace.view?.id !== view.id) panel.standIn(view);
    if (panel.viewed?.id !== view.id) panel.detail = null;
    board.search = true;
    Object.assign(panel, { page: 'issues', selected: null });
    panel.render('[data-mc="view"]');
    return board.workspace.rows || panel.words ? undefined : panel.read('list', true);
  }

  /** The issues of a view as the panel's list has them. When the service has let go of a view, all of them are named again. */
  async list({ id }, fresh) {
    const { panel } = this, ask = (more) => panel.request('areaRead', { connectionId: panel.active.id, area: 'views', ...more }), issues = { read: 'issues', id, ...(fresh && { fresh }) };
    let a = await ask(issues);
    if (a?.error === 'STALE' && (await ask({ read: 'list' }))?.ok) a = await ask(issues);
    return a?.ok ? { ...a, items: a.rows, cachedAt: a.at } : a;
  }

  // ── Quick actions ──

  // The actions as they were read last, or that they are being read or could not be. '' when there are none.
  offered() {
    const { panel, o, rows } = this, { t, esc } = o, { error } = panel.areas.state.quick;
    if (rows && !rows.length) return '';
    const list = rows ? rows.map((x, i) => `<button type="button" role="menuitem" class="mc-opt" data-mc="quick" data-i="${i}" title="${esc(x.note)}">${o.icon('play')}<span class="mc-opt-label">${esc(x.name)}</span>` +
      `${x.who ? `<span class="mc-opt-meta">${esc(o.name(x.who))}</span>` : ''}</button>`).join('') :
      `<p class="mc-menu-empty" role="status">${error ? t('没读出来，再打开一次试试', 'Not loaded. Open this again to retry') : t('正在读取…', 'Loading…')}</p>`;
    return `<div class="mc-menu-sep"></div><div class="mc-menu-group">${t('快捷操作', 'Quick actions')}</div>${list}`;
  }

  /** The menu of an issue is open: it ends with the actions, those known from before at once, and then with what there is now. */
  menu() {
    const { panel } = this, { pop, areas } = panel, { state } = areas, slot = pop.el.querySelector('.mc-quick-slot');
    if (!state.areas.data?.includes('quickActions')) return;
    const draw = () => {
      const { activeElement: at } = slot.ownerDocument, i = slot.contains(at) ? at.dataset.i : null;
      slot.innerHTML = this.offered();
      if (i !== null) (slot.querySelector(`[data-i="${i}"]`) || pop.el.querySelector('button')).focus({ preventScroll: true });
      panel.placePop();
    };
    state.quick.error = '';
    draw();
    areas.run('areaRead', { area: 'quickActions', read: 'list' }, (a) => {
      // Archived ones are only to be brought back, which is done where they are kept.
      Object.assign(state.quick, a.ok ? { data: a.rows.filter((x) => x.state === 'active') } : { error: a.error });
      if (panel.pop === pop) draw();
      // What the issue still lacks waited for this.
      panel.afterDetail();
    }, true);
  }

  // Before it writes: the comment as it will stand there, or its own words when the program cannot tell, and who goes to work.
  ask(x) {
    const { panel, o, kit: { button, actions, hint } } = this, { t, esc } = o, { trigger } = panel, issue = panel.detail.issue.id, who = x.who && o.name(x.who);
    const does = !who ? '' : x.missing ? t(`${who} 已经不在，没有人会开始。`, ` ${who} is gone, so nobody starts.`) : t(`${who} 看到就开始做。`, ` ${who} then starts to work.`);
    return panel.areas.runAt(trigger, 'areaRead', { area: 'quickActions', read: 'preview', id: x.id, sub: issue }, (a) => {
      panel.openPop('quick', trigger, `<div class="mc-menu mc-assign mc-quick" role="dialog" aria-label="${esc(x.name)}"><p class="mc-quick-h"><b>${esc(x.name)}</b>${x.who ? o.person(x.who) : ''}</p>` +
        `<div class="ar-below" tabindex="0">${panel.markdown(a.record?.text || (who ? `@${who}\n\n` : '') + x.prompt)}</div>${hint(t('这条评论会发到任务里。', 'This comment is posted on the issue.') + does)}` +
        actions(button('quick-no', t('取消', 'Cancel'), 'mc-small'), button('quick-run', t('发出', 'Post it'), 'mc-small mc-primary')) + '</div>', { action: x, issue });
      panel.find('[data-mc="quick-run"]').focus({ preventScroll: true });
    });
  }

  run() {
    const { panel, o } = this, { t } = o, { action, issue, anchor } = panel.pop, { row } = panel.detail, one = action.who ? o.name(action.who) : t('它', 'It');
    panel.closePop(true);
    return panel.areas.runAt(anchor, 'areaAct', { area: 'quickActions', act: 'run', id: action.id, sub: issue }, (a) => {
      if (!a.ok) return panel.areas.tell(a, () => panel.act('refresh-issue'));
      // Who did not start may have a reason in the program's words: blocked: runtime_offline.
      const [state, why] = (a.note || '').split(': '), reason = why ? t('：', ': ') + (o.w(WHY[why]) || why.replaceAll('_', ' ')) : '';
      const said = !state ? (action.who ? t(`已发出，${one} 开始做了。`, `Posted. ${one} has started.`) : t(`「${action.name}」已发出。`, `“${action.name}” was posted.`)) :
        t('评论已发出，', 'Posted. ') + (LATER[state] ? `${one} ${o.w(LATER[state])}${reason}${t('。', '.')}` : a.note);
      // The comment is there once the discussion was read again.
      return panel.openDetail(row, 'quiet', () => panel.message(said, state ? 'warn' : 'success', 'detail'));
    });
  }
}

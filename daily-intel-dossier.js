/* Daily dossier state stays in this browser; activity and quote facts stay in the published data files. */
(() => {
  const root = document.getElementById('daily-intel-dossier');
  if (!root || !window.DailyIntelDossier) return;
  const STORAGE_KEY = 'timeline-daily-intel-dossier-v1';
  let quoteData = { characters: [] };
  let quoteLoadStarted = false;
  let state = readState();
  const snapshotKey = STORAGE_KEY + ':snapshot';
  let snapshot;
  try { snapshot = JSON.parse(localStorage.getItem(snapshotKey)); } catch {}

  function readState() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return value && typeof value === 'object' ? { date: value.date || '', attempt: Number(value.attempt) || 0, favorites: Array.isArray(value.favorites) ? value.favorites.slice(0, 100) : [], history: Array.isArray(value.history) ? value.history.slice(0, 30) : [] } : { date: '', attempt: 0, favorites: [], history: [] };
    } catch { return { date: '', attempt: 0, favorites: [], history: [] }; }
  }
  function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {} }
  function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
  function formatAt(value, withDate = true) {
    const date = new Date(value); if (!Number.isFinite(date.getTime())) return '时间待补充';
    return new Intl.DateTimeFormat('zh-CN', { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai', ...(withDate ? { month: 'numeric', day: 'numeric' } : {}), hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  }
  function copyCodes(text, button) {
    const done = () => { const original = button.textContent; button.textContent = '已复制'; setTimeout(() => { button.textContent = original; }, 1400); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done)); else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) { const input = document.createElement('textarea'); input.value = text; input.setAttribute('readonly', ''); input.style.position = 'fixed'; input.style.opacity = '0'; document.body.append(input); input.select(); try { document.execCommand('copy') && done(); } finally { input.remove(); } }
  function quoteKey(character) { return `${character.gameId}:${character.id}`; }
  function remember(character, games) {
    if (!character) return;
    const entry = { key: quoteKey(character), name: character.name, game: games.get(character.gameId)?.name || character.gameId, quote: character.quote, sourceUrl: character.sourceUrl, at: new Date().toISOString() };
    state.history = [entry, ...state.history.filter(item => item.key !== entry.key)].slice(0, 30);
    saveState();
  }
  function actionButton(label, onClick, className = '') { const button = el('button', `intel-button ${className}`, label); button.type = 'button'; button.onclick = onClick; return button; }
  function render() {
    root.replaceChildren();
    if (typeof S === 'undefined' || !S.feed) { root.append(el('p', 'intel-empty', '正在读取每日情报档案…')); return; }
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
    const freshDate = DailyIntelDossier.dateKey(new Date(), timeZone);
    if (state.date !== freshDate) { state = { ...state, date: freshDate, attempt: 0 }; saveState(); }
    const scope = JSON.stringify([freshDate, timeZone, [...S.selected].sort()]);
    if (!snapshot || snapshot.scope !== scope) {
      const data = DailyIntelDossier.collect(S.feed, S.selected, {}, { timeZone });
      snapshot = {scope, data};
      try { localStorage.setItem(snapshotKey, JSON.stringify(snapshot)); } catch {}
    }
    const pool = DailyIntelDossier.verifiedCharacters(quoteData, S.selected);
    const dossier = {...snapshot.data, characterCount: pool.length,
      character: DailyIntelDossier.chooseCharacter(pool, scope, state.attempt)};
    const games = new Map(S.feed.games.map(game => [game.id, game]));
    const header = el('div', 'intel-heading');
    const copy = el('div', 'intel-heading-copy');
    copy.append(el('h2', '', '次元情报员 · 每日情报档案'), el('p', 'intel-subtitle', `${dossier.today} · 已选 ${S.selected.size} 款游戏 · 当日首次生成后保持一致`));
    header.append(copy); root.append(header);
    if (!S.selected.size) { root.append(el('p', 'intel-empty', '先在“选择游戏”中添加游戏，情报员才会为你建立专属档案。')); return; }

    const grid = el('div', 'intel-grid');
    const versions = el('section', 'intel-card intel-versions'); versions.append(el('h3', '', '版本更新情报'));
    if (dossier.versions.length) for (const game of dossier.versions.slice(0, 4)) { const item = el('div', 'intel-row'); item.append(el('strong', '', game.name), el('span', '', [game.version, game.versionName].filter(Boolean).join(' · ') || '版本信息待补充'), el('small', '', game.nextVersionAt ? `${game.nextVersionEstimated ? '预计更新' : '更新'}：${formatAt(game.nextVersionAt)}` : game.versionNoticeAt ? `公告：${formatAt(game.versionNoticeAt)}` : '时间待补充')); versions.append(item); } else versions.append(el('p', 'intel-empty', '所选游戏暂无可展示的版本资料。'));
    const activities = el('section', 'intel-card intel-activities'); activities.append(el('h3', '', '新活动发现'));
    if (dossier.activities.length) for (const event of dossier.activities.slice(0, 4)) { const item = el('div', 'intel-row'); item.append(el('strong', '', event.title), el('span', '', games.get(event.gameId)?.name || event.gameId), el('small', '', `开始：${formatAt(event.startAt)}`)); const open = actionButton('查看活动', () => window.openActivity?.(event)); item.append(open); activities.append(item); } else activities.append(el('p', 'intel-empty', '近 7 天内没有发现所选游戏的新活动。'));
    grid.append(versions, activities); root.append(grid);

    const codeSection = el('section', 'intel-card intel-codes'); codeSection.append(el('h3', '', '即将失效兑换码'));
    const labels = [['today', '今天失效'], ['threeDays', '未来 3 天'], ['sevenDays', '未来 7 天']]; let hasCodes = false;
    for (const [key, label] of labels) { const items = dossier.codes[key].filter(item => Date.parse(item.expiresAt) > Date.now()); if (!items.length) continue; hasCodes = true; const bucket = el('div', 'intel-code-bucket'); bucket.append(el('h4', '', label)); for (const item of items) { const row = el('div', 'intel-code-row'); const codes = item.codes.join('\n'); row.append(el('strong', '', item.game.name), el('code', '', item.codes.join(' · ')), el('small', '', `失效：${formatAt(item.expiresAt)}`), actionButton('复制兑换码', () => Date.parse(item.expiresAt) > Date.now() ? copyCodes(codes, row.querySelector('button')) : render())); bucket.append(row); } codeSection.append(bucket); }
    if (!hasCodes) codeSection.append(el('p', 'intel-empty', '未来 7 天内没有已记录且尚未失效的兑换码。'));
    root.append(codeSection);

    const character = dossier.character;
    const characterSection = el('section', 'intel-card intel-character'); characterSection.append(el('h3', '', '今日角色来电'));
    if (character) {
      const key = quoteKey(character), favorited = state.favorites.includes(key), body = el('blockquote', 'intel-quote', `“${character.quote}”`), meta = el('p', 'intel-character-meta', `${character.name} · ${games.get(character.gameId)?.name || character.gameId} · ${character.quoteType}`), source = el('a', 'intel-source', `来源：${character.sourceName} ↗`); source.href = character.sourceUrl; source.target = '_blank'; source.rel = 'noopener noreferrer';
      const actions = el('div', 'intel-actions'); actions.append(actionButton('换一位角色', () => { state.attempt++; saveState(); render(); }), actionButton(favorited ? '已收藏' : '收藏', () => { state.favorites = favorited ? state.favorites.filter(item => item !== key) : [...state.favorites, key]; saveState(); render(); }, favorited ? 'is-active' : ''), actionButton('查看历史', showHistory));
      actions.firstChild.disabled = pool.length < 2;
      remember(character, games); characterSection.append(body, meta, source, actions, historyDetails());
    } else {
      characterSection.append(el('p', 'intel-empty', dossier.characterCount ? '当前可验证角色资料与所选游戏不匹配。' : '所选游戏尚未录入带可核对来源的角色台词，因此不会显示或编造台词。'), historyDetails());
    }
    root.append(characterSection);
    const meta = el('p', 'intel-data-note', `数据生成：${dossier.generatedAt ? formatAt(dossier.generatedAt) : '未知'} · 来源更新时间：${dossier.sourceUpdatedAt ? formatAt(dossier.sourceUpdatedAt) : '未提供'} · 角色台词仅展示含来源链接的记录。`); root.append(meta);
  }
  function historyDetails() {
    const details = el('details', 'intel-history'); details.append(el('summary', '', '查看角色历史'));
    const list = el('div', 'intel-history-list');
    for (const item of state.history) { const row = el('article', 'intel-history-row'); row.append(el('strong', '', `${item.name} · ${item.game}`), el('p', '', `“${item.quote}”`)); if (DailyIntelDossier.safeSourceUrl(item.sourceUrl)) { const link = el('a', '', '核对来源 ↗'); link.href = item.sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer'; row.append(link); } list.append(row); }
    if (!state.history.length) list.append(el('p', 'intel-empty', '还没有可保存的角色档案。'));
    details.append(list); return details;
  }
  function showHistory() {
    const details = root.querySelector('.intel-history'); if (!details) return;
    details.open = true; details.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  async function loadQuotes() {
    if (quoteLoadStarted) return; quoteLoadStarted = true;
    try { const response = await fetch('/data/character-quotes.json', { cache: 'no-store' }); if (!response.ok) throw Error(String(response.status)); const body = await response.json(); if (!Array.isArray(body?.characters)) throw Error('invalid'); quoteData = body; } catch { quoteData = { characters: [] }; }
    render();
  }
  window.addEventListener('timeline-preferences-changed', render);
  window.addEventListener('timeline-feed-updated', () => { loadQuotes(); render(); });
  loadQuotes();
  render();
  setInterval(() => { if (state.date !== DailyIntelDossier.dateKey(new Date())) render(); }, 30000);
})();

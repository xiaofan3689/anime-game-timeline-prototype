(() => {
  const root = document.getElementById('daily-intel-dossier');
  if (!root || !window.DailyIntelDossier) return;
  const STORAGE_KEY = 'timeline-daily-intel-dossier-v1';
  let quoteData = { characters: [] };
  let quoteLoadStarted = false;
  let state = readState();

  function readState() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return value && typeof value === 'object' ? { date: value.date || '', attempt: Number(value.attempt) || 0, favorites: Array.isArray(value.favorites) ? value.favorites.slice(0, 100) : [], history: Array.isArray(value.history) ? value.history.slice(0, 30) : [] } : { date: '', attempt: 0, favorites: [], history: [] };
    } catch { return { date: '', attempt: 0, favorites: [], history: [] }; }
  }
  function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {} }
  function el(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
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
    if (typeof S === 'undefined' || !S.feed) { root.append(el('p', 'intel-empty', '正在读取角色来电…')); return; }
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
    const freshDate = DailyIntelDossier.dateKey(new Date(), timeZone);
    if (state.date !== freshDate) { state = { ...state, date: freshDate, attempt: 0 }; saveState(); }
    const scope = JSON.stringify([freshDate, timeZone, [...S.selected].sort()]);
    const pool = DailyIntelDossier.verifiedCharacters(quoteData, S.selected);
    const character = DailyIntelDossier.chooseCharacter(pool, scope, state.attempt);
    const games = new Map(S.feed.games.map(game => [game.id, game]));
    root.append(el('h2', '', '角色来电'), el('p', 'intel-subtitle', freshDate));
    const characterSection = el('div', 'intel-character');
    if (character) {
      const key = quoteKey(character), favorited = state.favorites.includes(key), body = el('blockquote', 'intel-quote', `“${character.quote}”`), meta = el('p', 'intel-character-meta', `${character.name} · ${games.get(character.gameId)?.name || character.gameId} · ${character.quoteType}`), source = el('a', 'intel-source', `来源：${character.sourceName} ↗`); source.href = character.sourceUrl; source.target = '_blank'; source.rel = 'noopener noreferrer';
      const actions = el('div', 'intel-actions'); actions.append(actionButton('换一位角色', () => { state.attempt++; saveState(); render(); }), actionButton(favorited ? '已收藏' : '收藏', () => { state.favorites = favorited ? state.favorites.filter(item => item !== key) : [...state.favorites, key]; saveState(); render(); }, favorited ? 'is-active' : ''), actionButton('查看历史', showHistory));
      actions.firstChild.disabled = pool.length < 2;
      remember(character, games); characterSection.append(body, meta, source, actions, historyDetails());
    } else {
      characterSection.append(el('p', 'intel-empty', S.selected.size ? '已选游戏暂缺角色台词。' : '选择你在玩的游戏，即可接听角色来电。'), historyDetails());
    }
    root.append(characterSection);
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

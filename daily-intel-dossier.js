(() => {
  const root = document.getElementById('daily-intel-dossier');
  if (!root || !window.DailyIntelDossier) return;
  const STORAGE_KEY = 'timeline-daily-intel-dossier-v1';
  const DRAW_QUOTA_KEY = 'timeline-character-draw-quota-v1';
  const DRAW_LIMIT = 3;
  const DRAW_TIME_ZONE = 'Asia/Shanghai';
  const drawDate = () => DailyIntelDossier.dateKey(new Date(), DRAW_TIME_ZONE);
  let localQuota = { date: '', used: 0 };
  let quoteData = { characters: [] };
  let quoteLoadStarted = false;
  let state = readState();

  function readState() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return value && typeof value === 'object' ? { draw: value.draw, date: value.date || '', attempt: Number(value.attempt) || 0, favorites: Array.isArray(value.favorites) ? value.favorites.slice(0, 100) : [], history: Array.isArray(value.history) ? value.history.slice(0, 30) : [] } : { date: '', attempt: 0, favorites: [], history: [] };
    } catch { return { date: '', attempt: 0, favorites: [], history: [] }; }
  }
  function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {} }
  function drawsUsed(date) {
    let used = localQuota.date === date ? localQuota.used : 0;
    try {
      const quota = JSON.parse(localStorage.getItem(DRAW_QUOTA_KEY));
      if (quota?.date === date && Number.isInteger(quota.used)) used = Math.max(used, quota.used);
    } catch {}
    return Math.min(used, DRAW_LIMIT);
  }
  function useDraw(date, used) {
    localQuota = { date, used: used + 1 };
    try { localStorage.setItem(DRAW_QUOTA_KEY, JSON.stringify(localQuota)); } catch {}
  }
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
    const freshDate = drawDate();
    if (state.date !== freshDate) { state = { ...state, date: freshDate, attempt: 0 }; saveState(); }
    const scope = JSON.stringify([freshDate, DRAW_TIME_ZONE, [...S.selected].sort()]);
    const pool = DailyIntelDossier.verifiedCharacters(quoteData, S.selected);
    const drawnCard = state.draw?.scope === scope && pool.find(card => quoteKey(card) === state.draw.key);
    const lines = DailyIntelDossier.characterQuotes(drawnCard);
    const drawnLine = lines.find(line => DailyIntelDossier.quoteIdentity(line) === state.draw?.line) || lines[0];
    const character = drawnCard && drawnLine ? {...drawnCard,...drawnLine} : null;
    function drawCard() {
      const draw = () => {
        const date = drawDate();
        const used = drawsUsed(date);
        if (date !== freshDate || used >= DRAW_LIMIT) {
          render();
          return;
        }
        const currentPool = DailyIntelDossier.verifiedCharacters(quoteData, S.selected);
        const card = DailyIntelDossier.chooseCharacter(currentPool);
        if (!card) return;
        const line = DailyIntelDossier.chooseQuote(card);
        if (!line) return;
        useDraw(date, used);
        const currentScope = JSON.stringify([date, DRAW_TIME_ZONE, [...S.selected].sort()]);
        state.draw = {scope:currentScope, key:quoteKey(card), line:DailyIntelDossier.quoteIdentity(line)};
        saveState();
        render();
      };
      if (window.navigator?.locks) return window.navigator.locks.request(DRAW_QUOTA_KEY, draw);
      draw();
    }
    const games = new Map(S.feed.games.map(game => [game.id, game]));
    root.append(el('h2', '', '角色来电'), el('p', 'intel-subtitle', freshDate));
    const remaining = DRAW_LIMIT - drawsUsed(freshDate);
    const quota = el('p', 'intel-subtitle', remaining ? `今日剩余 ${remaining} / ${DRAW_LIMIT} 次` : '今日次数已用完，北京时间 00:00 重置。');
    quota.setAttribute('role', 'status');
    root.append(quota);
    const drawButton = actionButton(character ? '再抽一次' : '抽取角色', drawCard);
    drawButton.disabled = remaining === 0;
    const characterSection = el('div', 'intel-character');
    if (pool.length) {
      const odds = el('details','intel-history');
      odds.append(el('summary','','抽取规则'), el('p','','本站收藏等级权重：S 5、A 15、B 30、C 50。仅在已选游戏中抽取，缺少的等级不参与，同级角色等概率，可重复抽取。'));
      root.append(odds);
    }
    if (character) {
      const key = quoteKey(character), favorited = state.favorites.includes(key), body = el('blockquote', 'intel-quote', `“${character.quote}”`), meta = el('p', 'intel-character-meta', `${character.name} · ${games.get(character.gameId)?.name || character.gameId} · ${character.quoteType}`), source = el('a', 'intel-source', `来源：${character.sourceName} ↗`); source.href = character.sourceUrl; source.target = '_blank'; source.rel = 'noopener noreferrer';
      const actions = el('div', 'intel-actions'); actions.append(drawButton, actionButton(favorited ? '已收藏' : '收藏', () => { state.favorites = favorited ? state.favorites.filter(item => item !== key) : [...state.favorites, key]; saveState(); render(); }, favorited ? 'is-active' : ''), actionButton('查看历史', showHistory));
      const layout = el('div','call-layout rank-' + (character.rank || 'C'));
      const info = el('div','call-info'), art = el('figure','call-art');
      info.append(el('strong','call-rank',(character.rank || 'C')+' 级'),el('h3','call-name',character.name),body,meta,source,actions);
      if (character.imageUrl) {
        const image = el('img'); image.alt = character.name+'立绘'; image.src = character.imageUrl;
        image.onerror = () => art.replaceChildren(el('p','','立绘暂时无法显示'));
        art.append(image);
        if (DailyIntelDossier.safeSourceUrl(character.artSource)) {
          const credit = el('a','intel-source','立绘出处 ↗'); credit.href = character.artSource;
          credit.target = '_blank'; credit.rel = 'noopener noreferrer'; art.append(credit);
        }
      }
      layout.append(info,art);
      remember(character, games); characterSection.append(layout, historyDetails());
    } else if (pool.length) {
      characterSection.append(drawButton, historyDetails());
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
  window.addEventListener('storage', event => { if (event.key === DRAW_QUOTA_KEY) render(); });
  setInterval(() => { if (state.date !== drawDate()) render(); }, 30000);
})();

(() => {
  const fields = [
    ['cn', '国服官网'],
    ['global', '国际服官网'],
    ['jp', '日服官网'],
    ['kr', '韩服官网'],
    ['bilibili', '国服 B 站'],
    ['x', '国际服 X'],
  ];
  const list = document.getElementById('game-list');
  const search = document.getElementById('game-search');
  const selectedOnly = document.getElementById('selected-only');
  const status = document.getElementById('status');
  const retry = document.getElementById('retry');
  const controls = document.getElementById('controls');
  let games = [];

  async function readJSON(path) {
    const response = await fetch(path, { cache: 'no-cache', signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  }

  function selectedGames() {
    try {
      const ids = JSON.parse(localStorage.getItem('anime-timeline-games-v1'));
      if (Array.isArray(ids)) return new Set(ids);
    } catch {}
    return new Set();
  }

  function groupGames(feed, order, records) {
    const groups = new Map();
    for (const game of window.orderGamePickerRows(feed.games, order)) {
      const id = Object.hasOwn(records.aliases, game.id) ? records.aliases[game.id] : game.id;
      const info = Object.hasOwn(records.games, id) ? records.games[id] : {};
      if (!groups.has(id)) groups.set(id, { name: info.name || game.name, icon: game.iconUrl, info, ids: [], names: [] });
      groups.get(id).ids.push(game.id);
      groups.get(id).names.push(game.name);
    }
    return [...groups.values()];
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function safeLink(value, field) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password) return null;
      if (field === 'bilibili' && (url.hostname !== 'space.bilibili.com' || !/^\/[1-9]\d*\/?$/.test(url.pathname))) return null;
      if (field === 'x' && (url.host !== 'x.com' || !/^\/[A-Za-z0-9_]{1,15}\/?$/.test(url.pathname))) return null;
      return url.href;
    } catch {
      return null;
    }
  }

  function gameEntry(game, field, label) {
    const url = safeLink(game.info[field], field);
    const node = element(url ? 'a' : 'span', url ? 'game-entry' : 'game-entry missing', label);
    if (url) {
      node.href = url;
      node.target = '_blank';
      node.rel = 'noopener noreferrer';
      node.setAttribute('aria-label', `${game.name} ${label}（新标签页）`);
    } else {
      node.append(element('small', '', '未收录'));
    }
    return node;
  }

  function gameRow(game, visibleFields) {
    const row = element('li', 'game-row');
    const title = element('div', 'game-title');
    const icon = element('span', 'game-icon');
    icon.setAttribute('aria-hidden', 'true');
    const fallback = element('span', '', Array.from(game.name)[0]);
    fallback.style.gridArea = '1 / 1';
    icon.append(fallback);
    if (typeof game.icon === 'string' && /^\/assets\/[^/]/.test(game.icon)) {
      const image = element('img');
      image.alt = '';
      image.loading = 'lazy';
      image.addEventListener('error', () => image.remove(), { once: true });
      image.src = game.icon;
      icon.append(image);
    }
    title.append(icon, element('h3', '', game.name));
    row.append(title, ...visibleFields.map(([field, label]) => gameEntry(game, field, label)));
    return row;
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    const selected = selectedGames();
    const matches = games.filter(game =>
      (!selectedOnly.checked || game.ids.some(id => selected.has(id))) &&
      [game.name, ...game.names, ...game.ids].some(name => name.toLowerCase().includes(query))
    );
    const hasKoreanSites = games.some(game => safeLink(game.info.kr, 'kr'));
    const visibleFields = fields.filter(([field]) => field !== 'kr' || hasKoreanSites);
    list.classList.toggle('has-korean-sites', hasKoreanSites);
    list.replaceChildren(...matches.map(game => gameRow(game, visibleFields)));
    status.textContent = matches.length ? `显示 ${matches.length} / ${games.length} 款游戏`
      : selectedOnly.checked && !selected.size ? '尚未选择游戏。可返回活动时刻表勾选。'
      : '没有符合条件的游戏。';
  }

  async function load() {
    status.textContent = '正在读取游戏目录…';
    retry.hidden = true;
    try {
      const [feed, records, order] = await Promise.all([
        readJSON('/data/events.json'),
        readJSON('/data/game-links.json'),
        readJSON('/data/game-picker-order.json').catch(() => null),
      ]);
      if (!Array.isArray(feed.games) || !records.games || !records.aliases) throw new Error('目录数据无效');
      games = groupGames(feed, Array.isArray(order?.order) ? order.order : [], records);
      controls.hidden = false;
      render();
    } catch {
      status.textContent = '暂时无法读取游戏目录，请重试。';
      retry.hidden = false;
    }
  }

  search.addEventListener('input', render);
  selectedOnly.addEventListener('change', render);
  window.addEventListener('storage', event => {
    if (!controls.hidden && selectedOnly.checked && (event.key === 'anime-timeline-games-v1' || event.key === null)) render();
  });
  retry.addEventListener('click', load);
  load();
})();

(() => {
  const byId = id => document.getElementById(id);
  const loadButton = byId('load-picker-order');
  const saveButton = byId('save-picker-order');
  const status = byId('picker-order-status');
  const list = byId('picker-order-list');
  const api = '/api/admin/game-picker-order';
  let rows = [], sha, dirty = false, busy = false;

  async function readJson(url, options) {
    const response = await fetch(url, {cache:'no-store', ...options});
    if (!response.headers.get('Content-Type')?.includes('json')) throw Error('请确认已登录管理后台');
    const data = await response.json();
    if (!response.ok) throw Error(data.error || '请求失败');
    return data;
  }

  function render(focusIndex, direction) {
    list.replaceChildren();
    for (const [index, game] of rows.entries()) {
      const row = document.createElement('li');
      row.append(document.createTextNode(game.name));
      const controls = document.createElement('span');
      controls.className = 'actions picker-order-controls';
      for (const [delta, label] of [[-1,'上移'], [1,'下移']]) {
        const target = index + delta;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.setAttribute('aria-label', game.name + ' ' + label);
        button.disabled = busy || target < 0 || target >= rows.length;
        button.onclick = () => {
          [rows[index], rows[target]] = [rows[target], rows[index]];
          dirty = true;
          status.textContent = game.name + '已移到第 ' + (target + 1) + ' 位';
          render(target, delta);
        };
        controls.append(button);
      }
      row.append(controls);
      list.append(row);
    }
    loadButton.disabled = busy;
    saveButton.disabled = busy || !dirty;
    const buttons = list.children[focusIndex]?.querySelectorAll('button');
    if (buttons) {
      const next = direction < 0 ? 0 : 1;
      (buttons[next].disabled ? buttons[1-next] : buttons[next]).focus();
    }
  }

  async function load() {
    if (busy || (dirty && !confirm('重新加载会清除尚未保存的排序，继续吗？'))) return;
    busy = true;
    render();
    status.textContent = '正在读取游戏顺序…';
    try {
      const [{sha:version,data}, feed] = await Promise.all([readJson(api), readJson('/data/events.json')]);
      if (!Array.isArray(feed.games) || !feed.games.length || !Array.isArray(data.order)) throw Error('游戏目录或顺序不可用');
      rows = window.orderGamePickerRows(feed.games, data.order);
      sha = version;
      dirty = false;
      status.textContent = '已加载 ' + rows.length + ' 款游戏';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      render();
    }
  }

  loadButton.onclick = load;
  saveButton.onclick = async () => {
    if (busy || !dirty) return;
    busy = true;
    render();
    status.textContent = '正在保存展示顺序…';
    try {
      const result = await readJson(api, {
        method:'PUT', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({sha, order:rows.map(game => game.id)})
      });
      sha = result.sha;
      dirty = false;
      status.textContent = result.unchanged ? '当前顺序已保存' : '顺序已保存，部署完成后在首页生效。';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      render();
    }
  };
})();

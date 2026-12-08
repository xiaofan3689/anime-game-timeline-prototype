const emptyEntry = () => ({text: '', url: ''});

function normalizeEntry(value, label) {
  if (typeof value?.text !== 'string' || typeof value?.url !== 'string') {
    throw new Error(`请填写${label}的展示文字和跳转链接。`);
  }
  const text = value.text.trim();
  const url = value.url.trim();
  if (!text && !url) return {text: '', url: ''};
  if (!text || text.length > 100 || !url || url.length > 2048) {
    throw new Error(`${label}需同时填写不超过 100 字的展示文字和完整链接，也可将两项都清空。`);
  }
  const destination = URL.canParse(url) ? new URL(url) : null;
  if (!/^https?:\/\//i.test(url) || !destination || destination.username || destination.password) {
    throw new Error(`${label}需使用完整的 HTTPS 或 HTTP 链接，链接中不能含有登录凭据。`);
  }
  return {text, url: destination.href};
}

function normalizeCustomEntries(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) {
    throw new Error('自定义备案项目必须为列表，且最多添加 20 项。');
  }
  const ids = new Set();
  return value.flatMap((item, index) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    const text = typeof item?.text === 'string' ? item.text.trim() : '';
    const url = typeof item?.url === 'string' ? item.url.trim() : '';
    if (!name && !text && !url) return [];
    if (!name || name.length > 50) {
      throw new Error(`第 ${index + 1} 个自定义备案项目需填写不超过 50 字的项目名称。`);
    }
    const id = typeof item?.id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id)
      ? item.id : `legacy-${index + 1}`;
    if (ids.has(id)) throw new Error('自定义备案项目标识重复，请重新载入后再试。');
    ids.add(id);
    return [{id, name, ...normalizeEntry({text, url}, `自定义备案“${name}”`)}];
  });
}

function normalizeOrder(value, custom) {
  const available = ['icp', 'police', ...custom.map(entry => `custom:${entry.id}`)];
  if (value !== undefined && !Array.isArray(value)) throw new Error('备案显示顺序格式不正确。');
  const requested = value ?? [];
  const order = [];
  requested.forEach(token => {
    if (typeof token !== 'string' || !available.includes(token) || order.includes(token)) {
      throw new Error('备案显示顺序包含无效或重复项目。');
    }
    order.push(token);
  });
  return [...order, ...available.filter(token => !order.includes(token))];
}

export function normalizeBeian(value) {
  // Keep a previously published single-entry file readable and treat it as ICP.
  const legacy = typeof value?.text === 'string' && typeof value?.url === 'string';
  const custom = normalizeCustomEntries(value?.custom);
  return {
    icp: normalizeEntry(legacy ? value : value?.icp ?? emptyEntry(), 'ICP备案'),
    police: normalizeEntry(value?.police ?? emptyEntry(), '公安联网备案'),
    custom,
    order: normalizeOrder(value?.order, custom)
  };
}

export function showBeian(container, data) {
  container.replaceChildren();
  const byToken = new Map([
    ['icp', {entry: data.icp, type: 'icp'}],
    ['police', {entry: data.police, type: 'police'}],
    ...data.custom.map(entry => [`custom:${entry.id}`, {entry, type: 'custom'}])
  ]);
  const entries = data.order.map(token => byToken.get(token)).filter(item => item?.entry.text);
  container.hidden = entries.length === 0;
  entries.forEach(({entry, type}) => {
    const link = document.createElement('a');
    link.className = `site-beian-link site-beian-link-${type}`;
    link.href = entry.url;
    if (type === 'police') {
      const icon = document.createElement('img');
      icon.className = 'site-beian-police-icon';
      icon.src = '/assets/beian/police.png';
      icon.alt = '';
      icon.width = 18;
      icon.height = 20;
      link.append(icon);
    }
    link.append(document.createTextNode(entry.text));
    container.append(link);
  });
}

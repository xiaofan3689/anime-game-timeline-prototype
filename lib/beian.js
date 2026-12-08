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

export function normalizeBeian(value) {
  // Keep a previously published single-entry file readable and treat it as ICP.
  const legacy = typeof value?.text === 'string' && typeof value?.url === 'string';
  return {
    icp: normalizeEntry(legacy ? value : value?.icp ?? emptyEntry(), 'ICP备案'),
    police: normalizeEntry(value?.police ?? emptyEntry(), '公安联网备案')
  };
}

export function showBeian(container, data) {
  container.replaceChildren();
  const entries = [
    {entry: data.icp, type: 'icp'},
    {entry: data.police, type: 'police'}
  ].filter(({entry}) => entry.text);
  container.hidden = entries.length === 0;
  entries.forEach(({entry, type}, index) => {
    if (index) {
      const separator = document.createElement('span');
      separator.className = 'site-beian-separator';
      separator.textContent = ' · ';
      separator.setAttribute('aria-hidden', 'true');
      container.append(separator);
    }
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

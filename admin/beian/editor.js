import {normalizeBeian, showBeian} from '/lib/beian.js';

const form = document.getElementById('beian-form');
const save = document.getElementById('beian-save');
const reload = document.getElementById('beian-reload');
const status = document.getElementById('beian-status');
const preview = document.getElementById('beian-preview-link');
const empty = document.getElementById('beian-preview-empty');
const customList = document.getElementById('beian-custom-list');
const customEmpty = document.getElementById('beian-custom-empty');
const addCustom = document.getElementById('beian-custom-add');
const orderList = document.getElementById('beian-order-list');
const {icpText, icpUrl, policeText, policeUrl} = form.elements;
let sha;
let saved;
let order = ['icp', 'police'];
const controls = () => [...form.querySelectorAll('input, button')];
const customValues = () => [...customList.querySelectorAll('fieldset')].map(fieldset => ({
  id: fieldset.dataset.id,
  name: fieldset.querySelector('[data-field="name"]').value,
  text: fieldset.querySelector('[data-field="text"]').value,
  url: fieldset.querySelector('[data-field="url"]').value
}));
function values() {
  const custom = customValues().filter(item => item.name.trim() || item.text.trim() || item.url.trim());
  const available = new Set(['icp', 'police', ...custom.map(item => `custom:${item.id}`)]);
  return {
    icp: {text: icpText.value, url: icpUrl.value},
    police: {text: policeText.value, url: policeUrl.value},
    custom,
    order: order.filter(token => available.has(token))
  };
}

const newCustomId = () => crypto.randomUUID().replaceAll('-', '');

function orderLabel(token) {
  if (token === 'icp') return 'ICP备案';
  if (token === 'police') return '公安联网备案';
  const item = [...customList.children].find(fieldset => `custom:${fieldset.dataset.id}` === token);
  return item?.querySelector('[data-field="name"]').value.trim() || item?.querySelector('legend').textContent || '自定义备案';
}

function moveOrder(index, offset) {
  const target = index + offset;
  if (target < 0 || target >= order.length) return;
  [order[index], order[target]] = [order[target], order[index]];
  renderOrder();
  updatePreview();
}

function renderOrder() {
  const available = ['icp', 'police', ...[...customList.children].map(fieldset => `custom:${fieldset.dataset.id}`)];
  order = [...order.filter(token => available.includes(token)), ...available.filter(token => !order.includes(token))];
  orderList.replaceChildren();
  order.forEach((token, index) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = orderLabel(token);
    const actions = document.createElement('span');
    actions.className = 'beian-order-actions';
    const up = document.createElement('button');
    up.type = 'button'; up.textContent = '上移'; up.disabled = index === 0 || !sha;
    up.addEventListener('click', () => moveOrder(index, -1));
    const down = document.createElement('button');
    down.type = 'button'; down.textContent = '下移'; down.disabled = index === order.length - 1 || !sha;
    down.addEventListener('click', () => moveOrder(index, 1));
    actions.append(up, down); item.append(label, actions); orderList.append(item);
  });
}

function createInput(labelText, field, value, options = {}) {
  const label = document.createElement('label');
  label.append(document.createTextNode(labelText));
  const input = document.createElement('input');
  input.dataset.field = field;
  input.value = value;
  input.maxLength = options.maxLength;
  input.autocomplete = 'off';
  input.placeholder = options.placeholder;
  if (options.type) input.type = options.type;
  label.append(input);
  return label;
}

function addCustomItem(item = {id: newCustomId(), name: '', text: '', url: ''}) {
  if (customList.children.length >= 20) return;
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'beian-custom-item';
  fieldset.dataset.id = item.id;
  const legend = document.createElement('legend');
  legend.textContent = item.name || `自定义项目 ${customList.children.length + 1}`;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'beian-custom-remove danger';
  remove.textContent = '删除项目';
  remove.addEventListener('click', () => {
    order = order.filter(token => token !== `custom:${fieldset.dataset.id}`);
    fieldset.remove();
    refreshCustomState();
    renderOrder();
    updatePreview();
  });
  const nameInput = createInput('项目名称（仅后台识别）', 'name', item.name, {maxLength: 50, placeholder: '例如：网站标识备案'});
  nameInput.querySelector('input').addEventListener('input', event => {
    legend.textContent = event.target.value.trim() || `自定义项目 ${[...customList.children].indexOf(fieldset) + 1}`;
    renderOrder();
  });
  fieldset.append(legend, nameInput,
    createInput('展示文字', 'text', item.text, {maxLength: 100, placeholder: '请输入主站展示内容'}),
    createInput('跳转链接', 'url', item.url, {maxLength: 2048, placeholder: 'https://', type: 'url'}),
    remove);
  customList.append(fieldset);
  if (!order.includes(`custom:${item.id}`)) order.push(`custom:${item.id}`);
  refreshCustomState();
  renderOrder();
}

function refreshCustomState() {
  [...customList.children].forEach((fieldset, index) => {
    const name = fieldset.querySelector('[data-field="name"]').value.trim();
    fieldset.querySelector('legend').textContent = name || `自定义项目 ${index + 1}`;
  });
  customEmpty.hidden = customList.children.length > 0;
  addCustom.disabled = customList.children.length >= 20 || !sha;
}

function updatePreview() {
  let data;
  try { data = normalizeBeian(values()); }
  catch { data = normalizeBeian({icp: {text: '', url: ''}, police: {text: '', url: ''}, custom: [], order: ['icp', 'police']}); }
  showBeian(preview, data);
  empty.hidden = !!(data.icp.text || data.police.text || data.custom.length);
}

async function request(data) {
  const response = await fetch('/api/admin/beian', {
    cache: 'no-store',
    ...(data && {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)})
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || '无法读取接口，请确认已登录管理员后台。');
  return result;
}

async function load(message = '') {
  save.disabled = reload.disabled = true;
  controls().forEach(control => { control.disabled = true; });
  sha = undefined;
  try {
    const result = await request();
    sha = result.sha;
    saved = normalizeBeian(result.data);
    const savedOrder = [...saved.order];
    icpText.value = saved.icp.text;
    icpUrl.value = saved.icp.url;
    policeText.value = saved.police.text;
    policeUrl.value = saved.police.url;
    customList.replaceChildren();
    saved.custom.forEach(addCustomItem);
    order = savedOrder;
    renderOrder();
    updatePreview();
    status.textContent = message;
  } catch (error) {
    status.textContent = message ? message + ' ' + error.message : error.message;
  } finally {
    controls().forEach(control => { control.disabled = false; });
    save.disabled = !sha;
    reload.disabled = false;
    refreshCustomState();
    renderOrder();
  }
}

form.addEventListener('input', updatePreview);
addCustom.addEventListener('click', () => {
  addCustomItem();
  customList.lastElementChild?.querySelector('input')?.focus();
  updatePreview();
});
reload.onclick = () => {
  let unchanged = false;
  try { unchanged = JSON.stringify(normalizeBeian(values())) === JSON.stringify(saved); } catch {}
  if (!saved || unchanged || confirm('放弃尚未保存的编辑？')) load();
};
form.onsubmit = async event => {
  event.preventDefault();
  if (!sha || save.disabled) return;
  save.disabled = reload.disabled = true;
  controls().forEach(control => { control.disabled = true; });
  try {
    const data = normalizeBeian(values());
    status.textContent = '正在保存…';
    const result = await request({...data, sha});
    await load(result.unchanged ? '设置与已发布版本一致。' : '已保存，主站部署完成后更新。');
  } catch (error) {
    status.textContent = error.message;
    save.disabled = reload.disabled = false;
    controls().forEach(control => { control.disabled = false; });
    refreshCustomState();
  }
};

load();

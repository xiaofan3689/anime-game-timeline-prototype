import {normalizeBeian, showBeian} from '/lib/beian.js';

const form = document.getElementById('beian-form');
const save = document.getElementById('beian-save');
const reload = document.getElementById('beian-reload');
const status = document.getElementById('beian-status');
const preview = document.getElementById('beian-preview-link');
const empty = document.getElementById('beian-preview-empty');
const {icpText, icpUrl, policeText, policeUrl} = form.elements;
const controls = [icpText, icpUrl, policeText, policeUrl];
let sha;
let saved;
const values = () => ({
  icp: {text: icpText.value, url: icpUrl.value},
  police: {text: policeText.value, url: policeUrl.value}
});

function updatePreview() {
  let data;
  try { data = normalizeBeian(values()); }
  catch { data = normalizeBeian({icp: {text: '', url: ''}, police: {text: '', url: ''}}); }
  showBeian(preview, data);
  empty.hidden = !!(data.icp.text || data.police.text);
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
  controls.forEach(control => { control.disabled = true; });
  sha = undefined;
  try {
    const result = await request();
    sha = result.sha;
    saved = normalizeBeian(result.data);
    icpText.value = saved.icp.text;
    icpUrl.value = saved.icp.url;
    policeText.value = saved.police.text;
    policeUrl.value = saved.police.url;
    updatePreview();
    status.textContent = message;
  } catch (error) {
    status.textContent = message ? message + ' ' + error.message : error.message;
  } finally {
    save.disabled = !sha;
    reload.disabled = false;
    controls.forEach(control => { control.disabled = false; });
  }
}

form.addEventListener('input', updatePreview);
reload.onclick = () => {
  let unchanged = false;
  try { unchanged = JSON.stringify(normalizeBeian(values())) === JSON.stringify(saved); } catch {}
  if (!saved || unchanged || confirm('放弃尚未保存的编辑？')) load();
};
form.onsubmit = async event => {
  event.preventDefault();
  if (!sha || save.disabled) return;
  save.disabled = reload.disabled = true;
  controls.forEach(control => { control.disabled = true; });
  try {
    const data = normalizeBeian(values());
    status.textContent = '正在保存…';
    const result = await request({...data, sha});
    await load(result.unchanged ? '设置与已发布版本一致。' : '已保存，主站部署完成后更新。');
  } catch (error) {
    status.textContent = error.message;
    save.disabled = reload.disabled = false;
    controls.forEach(control => { control.disabled = false; });
  }
};

load();

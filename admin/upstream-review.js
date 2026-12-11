const root = document.getElementById('upstream-review');
const api = '/api/admin/upstream-review';
const pageSize = 20;
const sections = {games:'游戏',events:'活动',honkaiNews:'资讯'};
const fields = {version:'版本号',versionName:'版本名称',bannerUrl:'版本 Banner',iconUrl:'游戏图标',name:'游戏名称'};
const format = value => new Date(value).toLocaleString('zh-CN');
let current, page = 0, busy = false;
const draft = new Map();

function node(tag, value) {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  return element;
}
function button(label, action) {
  const element = node('button', label);
  element.type = 'button';
  element.onclick = action;
  return element;
}
async function request(options) {
  const response = await fetch(api, {cache:'no-store', ...options});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '审批接口不可用');
  return result;
}
const status = node('p');
status.setAttribute('role', 'status');
const content = node('div');
const reload = button('刷新上游审批', () => {
  if (!draft.size || confirm('重新加载会清除尚未提交的选择，继续吗？')) load();
});
root.append(node('h2','上游数据审批'), status, reload, content);

async function load() {
  if (busy) return;
  busy = reload.disabled = true;
  status.textContent = '正在读取审批批次…';
  try {
    current = await request();
    page = 0;
    draft.clear();
    status.textContent = '';
    render();
  } catch (error) { status.textContent = error.message; }
  finally { busy = reload.disabled = false; }
}

function appendValue(parent, title, value) {
  parent.append(node('h4',title));
  if (typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value)) {
    const link = node('a',value);
    link.href=value; link.target='_blank'; link.rel='noopener noreferrer';
    parent.append(link);
  } else {
    parent.append(node('pre', value === null ? '无记录' : JSON.stringify(value,null,2)));
  }
}

function render() {
  content.replaceChildren();
  const {pending,lastReview} = current;
  if (!pending) {
    content.append(node('p','没有待审批的上游数据。'));
    if (lastReview) content.append(node('p',`最近处理于 ${format(lastReview.resolvedAt)} · 写回 GitHub ${lastReview.synced} 项 · 临时保留 ${lastReview.temporary || 0} 项 · 保留原值 ${lastReview.skipped} 项 · 隐藏 ${lastReview.hidden} 项`));
    return;
  }
  const expired = Date.now() >= Date.parse(pending.deadlineAt);
  content.append(node('p',`抓取开始于 ${format(pending.startedAt)}，截止于 ${format(pending.deadlineAt)}。`));
  content.append(node('p', expired
    ? '审批已到期，未决定项将按默认优先级 SRA → game-schedule 自动写回 GitHub。'
    : '新活动有多个来源时，可逐项选择来源。已批准活动继续跟随所选来源。默认顺序为 SRA → game-schedule；8 小时内未决定则按默认来源自动写回 GitHub。不同步保留原值，隐藏只影响后台展示。'));
  const counts = node('p');
  const save = button('保存选择', submit);
  function updateCounts() {
    counts.textContent = `共 ${pending.changes.length} 项 · 已保存 ${Object.keys(pending.decisions).length} 项 · 待提交 ${draft.size} 项`;
    save.disabled = !draft.size || expired;
  }
  content.append(counts);
  for (const item of pending.changes.slice(page*pageSize, (page+1)*pageSize)) {
    const article = node('article');
    article.className = 'feedback-record';
    const heading = [sections[item.section], item.label, item.field ? fields[item.field] || item.field : item.before === null ? '新增' : item.after === null ? '移除' : '更新'].join(' · ');
    const columns = node('div');
    let sourceDetails;
    columns.className = 'diff-columns';
    for (const [title,value] of [['GitHub 当前值',item.before],['抓取值',item.after]]) {
      const column = node('div');
      appendValue(column,title,value);
      columns.append(column);
    }
    const select = node('select');
    select.setAttribute('aria-label',heading+'审批决定');
    select.append(new Option('待决定',''));
    if (item.sourceChoices?.length) {
      for (const choice of item.sourceChoices) {
        select.append(new Option('采用来源：'+choice.sourceName,'source:'+choice.sourceName));
      }
    } else {
      select.append(new Option('同步','sync'));
    }
    select.append(new Option('不同步','skip'));
    if (item.section==='events') select.append(new Option('隐藏活动','hide'));
    if (item.sourceChoices?.length) {
      sourceDetails = node('details');
      sourceDetails.append(node('summary','查看各来源活动内容'));
      for (const choice of item.sourceChoices) {
        const source = node('section');
        source.className = 'upstream-source-choice';
        source.append(node('h4','来源：'+choice.sourceName));
        const data = node('pre',JSON.stringify(choice.event,null,2));
        data.className = 'upstream-source-json';
        source.append(data);
        sourceDetails.append(source);
      }
    }
    const saved = pending.decisions[item.id] || '';
    select.options[0].disabled = !!saved;
    select.value = draft.get(item.id) ?? saved;
    select.disabled = expired || !!pending.applied?.[item.id];
    select.onchange = () => {
      if (select.value && select.value !== saved) draft.set(item.id,select.value);
      else draft.delete(item.id);
      updateCounts();
    };
    article.append(node('h3',heading),columns);
    if (sourceDetails) article.append(sourceDetails);
    article.append(select);
    content.append(article);
  }
  const pages = Math.ceil(pending.changes.length/pageSize);
  const actions = node('div');
  actions.className='actions';
  const previous = button('上一页',()=>{page--;render();root.scrollIntoView();});
  const next = button('下一页',()=>{page++;render();root.scrollIntoView();});
  previous.disabled = page===0;
  next.disabled = page+1>=pages;
  actions.append(previous,node('span',`第 ${page+1} / ${pages} 页`),next,save);
  content.append(actions);
  updateCounts();
}
async function submit() {
  if (busy || !draft.size) return;
  busy = reload.disabled = true;
  status.textContent = '正在保存审批决定…';
  try {
    await request({method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      sha:current.sha, id:current.pending.id, decisions:[...draft].map(([id,decision])=>({id,decision}))
    })});
    current = await request();
    if (!current.pending) page=0;
    draft.clear();
    render();
    status.textContent = '决定已保存，下一次同步任务会应用已提交的项目。';
  } catch (error) { status.textContent = error.message; }
  finally { busy = reload.disabled = false; }
}
load();

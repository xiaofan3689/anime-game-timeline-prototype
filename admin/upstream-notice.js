const api = '/api/admin/upstream-review';
const reviewUrl = '/admin/collaborator-proposals.html#upstream-review';
const seenKey = 'admin-upstream-review-notice-seen';
const dateTime = new Intl.DateTimeFormat('zh-CN', {dateStyle:'medium',timeStyle:'short'});
let currentSignature = '';

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

if (!document.querySelector('link[href^="/announcements.css"]')) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/announcements.css?v=admin-upstream-1';
  document.head.append(style);
}

const launcher = make('button', '', '');
launcher.id = 'announcement-launcher';
launcher.type = 'button';
launcher.hidden = true;
launcher.setAttribute('aria-controls', 'admin-upstream-notice');
launcher.setAttribute('aria-expanded', 'false');
launcher.append(make('span', 'announcement-speaker', ''));
launcher.lastElementChild.setAttribute('aria-hidden', 'true');
const badge = make('span', 'announcement-count', '1');
badge.setAttribute('aria-hidden', 'true');
launcher.append(badge);

const panel = make('aside', 'announcement-float', '');
panel.id = 'admin-upstream-notice';
panel.hidden = true;
panel.setAttribute('aria-labelledby', 'admin-upstream-notice-title');
const heading = make('div', 'announcement-heading', '');
const title = make('h2', '', '上游数据审核提醒');
title.id = 'admin-upstream-notice-title';
const close = make('button', '', '关闭');
close.type = 'button';
heading.append(title, close);
const message = make('p', 'announcement-message', '');
const metadata = make('p', 'announcement-meta', '');
const review = make('a', '', '前往上游数据审批');
review.href = reviewUrl;
panel.append(heading, metadata, message, review);
document.body.append(launcher, panel);

function setOpen(open) {
  panel.hidden = !open;
  launcher.hidden = open;
  launcher.setAttribute('aria-expanded', String(open));
  if (open && currentSignature) {
    badge.hidden = true;
    try { localStorage.setItem(seenKey, currentSignature); } catch {}
  }
  (open ? close : launcher).focus();
}

function render(notice) {
  if (!notice) {
    currentSignature = '';
    panel.hidden = true;
    launcher.hidden = true;
    return;
  }
  currentSignature = `${notice.status}:${notice.batchId}`;
  try { badge.hidden = localStorage.getItem(seenKey) === currentSignature; }
  catch { badge.hidden = false; }
  launcher.hidden = !panel.hidden;
  if (notice.status === 'pending') {
    title.textContent = '上游数据待审核';
    metadata.textContent = `审核截止：${dateTime.format(notice.deadlineAt)}`;
    message.textContent = `本批次有 ${notice.changeCount} 项数据差异，请管理员逐项审核。`;
    launcher.setAttribute('aria-label', `上游数据待审核，${notice.changeCount} 项差异`);
    review.hidden = false;
    return;
  }
  title.textContent = '上游审批时效已过';
  metadata.textContent = `下次预计审核时间：${dateTime.format(notice.nextReviewAt)}`;
  message.textContent = notice.changeCount
    ? `本批次的 ${notice.changeCount} 项差异已超过审核期限，未决定项会按默认来源优先级自动同步。`
    : '上一审批批次已超时处理，系统将在下一轮数据同步后生成新的审批内容。';
  launcher.setAttribute('aria-label', '上游审批已过期，查看下次预计审核时间');
  review.hidden = Boolean(!notice.changeCount);
}

async function refresh() {
  if (document.hidden) return;
  try {
    const response = await fetch(api, {cache:'no-store'});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '审批提醒暂不可用');
    render(data.reviewNotice);
  } catch {
    if (!panel.hidden) {
      metadata.textContent = '';
      message.textContent = '暂时无法读取审批提醒，请稍后刷新管理员后台。';
      review.hidden = false;
    }
  }
}

launcher.addEventListener('click', () => setOpen(true));
close.addEventListener('click', () => setOpen(false));
panel.addEventListener('keydown', event => {
  if (event.key === 'Escape') setOpen(false);
});
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 30000);
refresh();

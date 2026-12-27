const publicOrigins = new Set([
  'https://xiaofan3689.top',
  'https://www.xiaofan3689.top',
]);

export function isPublicFormOrigin(request, env) {
  const origin = request.headers.get('Origin');
  return origin !== null && (
    origin === new URL(request.url).origin ||
    publicOrigins.has(origin) ||
    origin === env.PUBLIC_FORM_PREVIEW_ORIGIN
  );
}

// WeChat supplies the page-frame Referer itself. Only the two visitor forms
// opt into this client. Identity still comes from the existing email flow.
export function isVisitorFormOrigin(request, env) {
  if (isPublicFormOrigin(request, env)) return true;
  const appId = env.WECHAT_MINIPROGRAM_APP_ID;
  if (!/^wx[a-f0-9]{16}$/.test(appId || '')) return false;
  const origin = request.headers.get('Origin');
  if (origin && origin !== 'https://servicewechat.com') return false;
  const ref = request.headers.get('Referer') || '';
  const match = /^https:\/\/servicewechat\.com\/(wx[a-f0-9]{16})\/(?:devtools|\d+)\/page-frame\.html$/.exec(ref);
  return match?.[1] === appId;
}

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

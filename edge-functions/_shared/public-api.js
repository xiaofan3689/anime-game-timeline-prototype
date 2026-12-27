const backendOrigin = 'https://ops.xiaofan3689.top';
const responseHeaders = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

function errorResponse(message, status, headers = {}) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...responseHeaders, ...headers },
  });
}

export async function forwardPublicApi(request, path, methods, bodyLimit) {
  const incoming = new URL(request.url);
  if (incoming.pathname !== path) return errorResponse('接口不存在', 404);
  if (!methods.includes(request.method)) {
    return errorResponse('方法不支持', 405, { Allow: methods.join(', ') });
  }

  const target = new URL(path, backendOrigin);
  if (path === '/api/collaborator' && request.method === 'GET') {
    const id = incoming.searchParams.get('id');
    if (id) target.searchParams.set('id', id);
  }

  const headers = new Headers();
  for (const name of ['origin', 'content-type']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (path === '/api/email-reminders' || path === '/api/feedback') {
    const referer = request.headers.get('referer');
    if (referer?.startsWith('https://servicewechat.com/')) headers.set('referer', referer);
  }

  try {
    let body;
    if (request.method === 'POST') {
      if (Number(request.headers.get('content-length')) > bodyLimit * 4) {
        return errorResponse('请求过大', 413);
      }
      body = await request.text();
      if (body.length > bodyLimit) return errorResponse('请求过大', 413);
    }

    const upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
    });
    const type = upstream.headers.get('content-type') || '';
    if (!type.toLowerCase().includes('application/json')) {
      return errorResponse('后台服务返回了非预期结果，请稍后再试', 502);
    }
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return errorResponse('后台服务暂时无法连接，请稍后再试', 502);
  }
}

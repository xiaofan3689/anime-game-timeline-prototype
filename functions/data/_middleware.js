import {applyRuntimeFeed} from '../../lib/upstream-runtime.js';

export async function onRequest(context) {
  const {request, env} = context;
  const url = new URL(request.url);
  if (url.pathname !== '/data/events.json' || request.method !== 'GET' || !env.ASSETS) {
    return context.next();
  }
  const base = await context.next();
  if (!base.ok) return base;
  try {
    const staged = await env.ASSETS.fetch(new Request(new URL('/data/SRA.json', url)));
    if (!staged.ok) return base;
    const [feed, state] = await Promise.all([base.clone().json(), staged.json()]);
    const effective = applyRuntimeFeed(feed, state.runtime);
    if (effective === feed) return base;
    return Response.json(effective, {headers:{'Cache-Control':'no-store'}});
  } catch (error) {
    console.error('upstream runtime feed unavailable', error.message);
    return base;
  }
}

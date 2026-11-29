import { forwardPublicApi } from '../_shared/public-api.js';

export function onRequest({ request }) {
  return forwardPublicApi(request, '/api/collaborator', ['GET', 'POST'], 4096);
}

import { forwardPublicApi } from '../_shared/public-api.js';

export function onRequest({ request }) {
  return forwardPublicApi(request, '/api/feedback', ['POST'], 16000);
}

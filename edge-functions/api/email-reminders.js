import { forwardPublicApi } from '../_shared/public-api.js';

export function onRequest({ request }) {
  return forwardPublicApi(request, '/api/email-reminders', ['POST'], 100000);
}

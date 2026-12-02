import {forwardPublicApi} from '../_shared/public-api.js';

export function onRequest({request}) {
  return forwardPublicApi(request, '/data/events.json', ['GET'], 0);
}

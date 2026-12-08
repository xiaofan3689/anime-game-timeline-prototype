import {normalizeBeian, showBeian} from './lib/beian.js';

const footer = document.getElementById('site-beian');
if (footer && location.hostname !== 'ops.xiaofan3689.top') {
  try {
    const response = await fetch('/data/beian.json', {cache: 'no-cache'});
    if (response.ok) showBeian(footer, normalizeBeian(await response.json()));
  } catch {
    // The site footer stays usable when the configuration is unavailable.
  }
}

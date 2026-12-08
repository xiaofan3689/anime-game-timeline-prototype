import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const preview = read('preview-session.js');
const homepage = read('index.html');

async function build(html) {
  const loaded = [];
  const appended = [];
  const originalScripts = [...html.matchAll(/<script\b([^>]*)>/gi)].map(([, attributes]) => ({
    removed: false,
    getAttribute(name) {
      return attributes.match(new RegExp(name + '="([^"]*)"'))?.[1] ?? null;
    },
    remove() { this.removed = true; }
  }));
  const document = {
    querySelectorAll: tag => tag === 'script' ? originalScripts : [],
    createElement: () => ({}),
    body: {append: script => appended.push(script.textContent)},
    head: {prepend() {}},
    documentElement: {outerHTML: '<html></html>'}
  };
  const result = runInNewContext(preview.slice(
    preview.indexOf('function previewBootstrap'),
    preview.indexOf('\n(()=>{')
  ) + '\nbuildPreviewHTML(html, feed, "test-draft")', {
    html,
    feed: {games: [], events: []},
    DOMParser: class { parseFromString() { return document; } },
    location: {origin: 'https://preview.example'},
    URL,
    fetch: async url => {
      loaded.push(url.pathname);
      return new Response(read(url.pathname.slice(1)), {headers: {'Content-Type': 'text/javascript'}});
    }
  });
  await result;
  return {loaded, appended, originalScripts};
}

test('the draft preview builds from the current homepage with the activity scripts', async () => {
  const {loaded, appended, originalScripts} = await build(homepage);
  assert.equal(originalScripts.find(script => script.getAttribute('src') === '/beian.js')?.removed, true);
  assert.ok(!loaded.includes('/beian.js'));
  assert.ok(loaded.includes('/app.js'));
  assert.ok(appended.includes(read('app.js')));
});

test('the preview still reports other unsupported module scripts', async () => {
  await assert.rejects(build('<script type="module" src="/other.js"></script>'), /模块脚本/);
});

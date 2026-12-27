import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { onRequest as email } from '../functions/api/email-reminders.js'
import { onRequest as feedback } from '../functions/api/feedback.js'
import { onRequest as relayEmail } from '../edge-functions/api/email-reminders.js'
import { onRequest as relayFeedback } from '../edge-functions/api/feedback.js'
import { forwardPublicApi } from '../edge-functions/_shared/public-api.js'
import { isPublicFormOrigin, isVisitorFormOrigin } from '../lib/public-form-origin.js'
import { runReminders } from '../lib/email-reminders.js'
import { mini, readProject, memory, setupPages, sample, tap } from './wechat-fixtures.js'

const { Store } = mini('./core/store')
const { profile } = mini('./core/model')
const { secureBytes, request } = mini('./core/service')
const appId = 'wx0123456789abcdef'
const referer = 'https://servicewechat.com/' + appId + '/0/page-frame.html'
const address = 'player@example.org'
const origin = 'https://xiaofan3689.top'
const forms = { '/api/email-reminders': email, '/api/feedback': feedback }
const relays = { '/api/email-reminders': relayEmail, '/api/feedback': relayFeedback }

function database(t) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  for (const script of ['email-reminders', 'email-sync-v59', 'email-checkins-v120', 'feedback']) {
    sql.exec(readProject('scripts/' + script + '.sql'))
  }
  const db = {
    prepare(query) {
      const statement = sql.prepare(query)
      const bind = (...args) => ({
        first: async () => statement.get(...args) || null,
        all: async () => ({ results: statement.all(...args) }),
        run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } })
      })
      return { ...bind(), bind }
    },
    batch: statements => Promise.all(statements.map(statement => statement.run()))
  }
  return { db, sql }
}

// All traffic is routed in memory, including the notification provider.
// No emails, live feedback or external requests are made by this fixture.
function backend(t) {
  const { db, sql } = database(t)
  const env = {
    APPLICATION_DB: db, WECHAT_MINIPROGRAM_APP_ID: appId, ADMIN_EMAIL: 'admin@example.org',
    RESEND_API_KEY: 'test-only', RESEND_FROM_EMAIL: 'no-reply@example.org'
  }
  const mail = []
  const sent = []
  const relay = []
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input)
    if (url.host === 'api.resend.com' && url.pathname === '/emails') {
      mail.push(JSON.parse(options.body))
      return Response.json({ id: String(mail.length) })
    }
    assert.equal(url.origin, 'https://ops.xiaofan3689.top')
    const request = new Request(input, options)
    relay.push(request.headers)
    const handler = forms[url.pathname]
    if (!handler) return Response.json({})
    return handler({ request, env })
  })
  function device() {
    const api = memory()
    api.getRandomValues = ({ length, success }) => success({ randomValues: crypto.getRandomValues(new Uint8Array(length)).buffer })
    api.request = options => {
      const { method, url, data, header } = options
      const path = new URL(url).pathname
      assert.equal(new URL(url).origin, origin)
      assert.equal(method, 'POST')
      assert.equal(header.Referer, undefined)
      const request = new Request(url, { method, headers: { ...header, Referer: referer }, body: JSON.stringify(data) })
      sent.push(data)
      relays[path]({ request }).then(async response => {
        const payload = await response.json()
        if (api.dropReply) {
          api.dropReply = false
          return options.fail()
        }
        options.success({ statusCode: response.status, data: payload })
      }).catch(() => options.fail())
    }
    return api
  }
  async function login(store) {
    await store.account.sendCode(address)
    const code = mail.at(-1).text.match(/\d{6}/)[0]
    return store.account.confirm(address, code)
  }
  return { env, sql, mail, sent, relay, device, login }
}

test('WeChat: only configured visitor forms accept the matching WeChat page frame', async t => {
  const { env, relay } = backend(t)
  const check = (ref, site, config = env) => {
    const headers = new Headers()
    if (ref) headers.set('Referer', ref)
    if (site) headers.set('Origin', site)
    return isVisitorFormOrigin(new Request(origin + '/api/feedback', { headers }), config)
  }
  assert.ok(check(referer))
  assert.ok(check(referer.replace('/0/', '/devtools/'), 'https://servicewechat.com'))
  assert.ok(check(referer.replace('/0/', '/238/')))
  assert.ok(check('', origin, {}))
  assert.ok(check('', 'https://www.xiaofan3689.top'))
  assert.equal(check(referer, '', {}), false)
  assert.equal(check(referer, 'https://other.example.org'), false)
  for (const ref of ['', referer.replace(appId, 'wxaaaaaaaaaaaaaaaa'), referer + '?x', referer.replace('.com/', '.com.example.org/')]) {
    assert.equal(check(ref), false)
  }
  const visitor = new Request(origin + '/api/collaborator', { headers: { Referer: referer } })
  assert.equal(isPublicFormOrigin(visitor, env), false)
  await forwardPublicApi(visitor, '/api/collaborator', ['GET'], 0)
  assert.equal(relay.at(-1).has('referer'), false)
  for (const [path, handler] of Object.entries(forms)) {
    const request = new Request(origin + path, { method: 'POST', headers: { Referer: referer } })
    assert.equal((await handler({ request, env: {} })).status, 403)
  }
  await assert.rejects(secureBytes({}, 32), /更新微信/)
  await assert.rejects(request({ request: opt => opt.success({ statusCode: 403, data: { error: '来源无效' } }) }, '/api/feedback', {}), /尚未启用/)
})

test('WeChat: two devices use site accounts via EdgeOne, resolve concurrent edits and preserve guest progress', async t => {
  const { device, login, mail, sent, relay, sql } = backend(t)
  const first = new Store(device())
  const other = new Store(device())
  t.after(() => { clearTimeout(first.account.timer); clearTimeout(other.account.timer) })
  first.data = sample()
  other.data = sample()
  first.changeUser(profile({ games: ['aa', 'bb'], followed: ['first'], timelinePreferences: { enabled: true, view: 'calendar' } }))
  other.changeUser(profile({ games: ['cc'] }))
  assert.equal(await login(first), false)
  assert.equal(await login(other), true)
  assert.deepEqual(other.state.user.games, ['aa', 'bb'])
  assert.equal(other.state.filters.view, 'calendar')
  assert.equal(sql.prepare('SELECT count(*) AS n FROM email_subscriptions WHERE email IS NOT NULL').get().n, 1)
  assert.equal(mail.length, 2)
  assert.ok(relay.every(headers => headers.get('referer') === referer))
  assert.notEqual(first.state.session.token, other.state.session.token)
  assert.ok(sent.every(data => /^[a-f0-9]{64}$/.test(data.token)))
  first.changeUser({ ...first.state.user, completed: ['first'], checkins: { 'long-a': ['2027-01-01'] } })
  other.changeUser({ ...other.state.user, followed: ['long-b'], checkins: { 'long-a': ['2027-01-02'] } })
  await first.account.sync()
  await other.account.sync()
  assert.ok(other.account.conflict)
  assert.deepEqual(other.state.user.followed, ['long-b'])
  other.account.resolveConflict(true)
  assert.deepEqual(other.state.user.checkins['long-a'], ['2027-01-01', '2027-01-02'])
  await other.account.sync()
  await first.account.sync()
  assert.deepEqual(first.state.user.followed, ['long-b'])
  assert.deepEqual(first.state.user.completed, [])
  first.act('first', 'follow')
  other.act('soon', 'done')
  await first.account.sync()
  await other.account.sync()
  other.account.resolveConflict(false)
  assert.equal(other.state.pending, false)
  assert.deepEqual(other.state.user.followed, ['long-b', 'first'])
  assert.deepEqual(other.state.user.completed, [])
  other.account.logout()
  assert.equal(other.state.session, null)
  assert.deepEqual(other.state.user.games, ['cc'])
  assert.deepEqual(new Store(other.platform).state.user.games, ['cc'])
  assert.equal(mail.length, 2)
})

test('WeChat: writes racing with sync remain pending and a remote pause does not discard them', async t => {
  const { device, login } = backend(t)
  const a = new Store(device())
  const b = new Store(device())
  t.after(() => { clearTimeout(a.account.timer); clearTimeout(b.account.timer) })
  a.data = b.data = sample()
  a.changeUser(profile({ games: ['aa', 'bb'] }))
  await login(a)
  await login(b)
  a.act('first', 'follow')
  const pushing = a.account.sync()
  a.act('soon', 'done')
  await pushing
  assert.equal(a.state.pending, true)
  await a.account.sync()
  assert.equal(a.state.pending, false)
  await b.account.sync()
  assert.deepEqual(b.state.user.completed, ['soon'])
  assert.deepEqual(b.state.user.followed, ['first'])
  await b.account.stop()
  a.act('first', 'follow')
  await a.account.sync()
  assert.equal(a.state.session.active, false)
  assert.equal(a.state.pending, true)
  assert.deepEqual(a.state.user.followed, [])
  await a.account.sync()
  assert.deepEqual(a.state.user.followed, [])
})

test('WeChat: a lost feedback response can be retried without duplicate feedback or notification', async t => {
  const { device, sql, mail, sent } = backend(t)
  const platform = device()
  const { open } = setupPages(t, platform)
  const page = open('feedback')
  await page.submit()
  assert.match(page.data.problem, /有效/)
  page.edit(tap({ key: 'email' }, address))
  page.edit(tap({ key: 'category' }, 2))
  page.edit(tap({ key: 'description' }, '仅用于本机自动化测试'))
  platform.dropReply = true
  await page.submit()
  assert.match(page.data.problem, /连接/)
  await page.submit()
  assert.equal(page.data.sent, true)
  assert.equal(sent[0].id, sent[1].id)
  assert.equal(mail.length, 1)
  const rows = sql.prepare('SELECT * FROM user_feedback').all()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].category, '优化建议')
  assert.equal(rows[0].notification, 'accepted')
})

test('WeChat: shared reminder worker sends both code types once, with distinct deadlines', async t => {
  const { db, sql } = database(t)
  const prefs = { aa: { enabled: true, hours: 48, types: { codes: true } } }
  sql.prepare('INSERT INTO email_subscriptions(token_hash,email,games,reminder_preferences,active,updated_at) VALUES (?,?,?,?,1,?)')
    .run('test', address, '["aa"]', JSON.stringify(prefs), Date.now())
  const at = hours => new Date(Date.now() + hours * 3600000).toISOString()
  const games = [{ id: 'aa', name: '甲', previewAt: at(-3), previewCodes: ['A'], codesExpireAt: at(1),
    codeGroups: [{ codes: ['B', 'C'], expiresAt: at(12) }, { codes: ['D'], expiresAt: at(32) }] }]
  t.mock.method(globalThis, 'fetch', async () => Response.json({ generatedAt: at(0), events: [], games }))
  const messages = []
  const send = async (env, text) => messages.push(text)
  const env = { APPLICATION_DB: db, SITE_URL: origin }
  await runReminders(env, send)
  await runReminders(env, send)
  assert.equal(messages.length, 1)
  assert.match(messages[0], /前瞻兑换码/)
  assert.match(messages[0], /通用兑换码/)
  assert.equal(sql.prepare("SELECT count(*) AS n FROM email_deliveries WHERE status='sent'").get().n, 2)
})

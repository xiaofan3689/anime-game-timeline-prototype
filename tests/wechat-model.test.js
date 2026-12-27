import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mini, time, now, hour, event, sample, games, memory } from './wechat-fixtures.js'
import { eligible } from '../lib/email-reminders.js'

const { profile, cleanFeed, context, codeGroups, eventView, updateEvent, todayItems, timelineEvents, publicUrl } = mini('./core/model')
const { calendarDate, dayKey, dayStart, format, DAY, nextTick } = mini('./core/time')
const { versionEntry, versionData } = mini('./core/versions')
const { timelineView } = mini('./core/timeline')
const { callView, draw, favorite } = mini('./core/calls')
const { Store } = mini('./core/store')
const { contentAtLaunch, refreshContent } = mini('./core/service')
const { changeRules, ruleView } = mini('./core/preferences')

test('WeChat: accepts approved visible games and valid unique activities only', () => {
  const { feed } = sample()
  feed.games.push({ name: '缺少 ID' }, { id: 'dd', name: '禁用', disabled: true })
  feed.events.push(event('off', 'dd', -1, 2), event('bad', 'aa', 1, 1),
    event('hidden', 'aa', 1, 3, { hidden: true }), event('first', 'bb', -9, 2, { title: '最新标题' }))
  const data = cleanFeed(feed)
  assert.equal(data.games.length, 3)
  assert.equal(data.events.length, 7)
  assert.equal(data.events.find(row => row.id === 'first').title, '最新标题')
  assert.throws(() => cleanFeed({ ...feed, events: [{ gameId: 'aa' }] }), /有效活动/)
  assert.throws(() => cleanFeed({ ...feed, games: [{ name: '无 ID' }] }), /有效游戏/)
  assert.deepEqual(cleanFeed({ ...feed, events: [] }).events, [])
  assert.equal(publicUrl('//example.com/p.png'), 'https://example.com/p.png')
  assert.match(publicUrl('/assets/games/icon/ak.webp'), /^https:\/\/.+\/assets\//)
  for (const url of ['/assets/../local', 'http://example.com/', 'javascript:noop', 1]) assert.equal(publicUrl(url), '')
})

test('WeChat: priority is 24h inclusive, then personal order, with archived ends separated', () => {
  const account = profile({ games: ['bb', 'aa', 'aa'], followed: ['first'] })
  const ctx = context(sample(), account, now)
  assert.deepEqual(ctx.pending.map(row => row.id), ['first', 'soon', 'long-b', 'long-a'])
  const groups = todayItems(ctx)
  assert.deepEqual(groups.archive.map(row => row.eventId), ['old'])
  assert.deepEqual(groups.end.map(row => row.eventId), ['first'])
  assert.deepEqual(groups.update.map(row => row.key), ['download-aa'])
  const first = ctx.pending[0]
  const done = updateEvent(account, first, 'done', now)
  assert.equal(context(sample(), done, now).pending.length, 3)
  assert.deepEqual(updateEvent(done, first, 'done', now), account)
  assert.deepEqual(updateEvent(done, first, 'follow', now).followed, [])
})

test('WeChat: check-ins use the Beijing day, deduplicate and enforce recurring targets', () => {
  const data = sample()
  const row = data.feed.events[0]
  const account = profile({ games: ['aa'] })
  const midnight = now + 6 * hour
  assert.equal(dayStart(now) + DAY, midnight)
  assert.equal(dayKey(midnight - 1), '2027-01-02')
  assert.equal(calendarDate(midnight).key, '2027-01-03')
  assert.equal(format(midnight, true), '2027/01/03 00:00')
  assert.throws(() => updateEvent(account, row, 'done', now), /签到/)
  const once = updateEvent(account, row, 'checkin', now)
  assert.strictEqual(updateEvent(once, row, 'checkin', midnight - 1), once)
  const twice = updateEvent(once, row, 'checkin', midnight)
  const detail = eventView(row, context(data, twice, midnight), true)
  assert.equal(detail.summary.streak, 2)
  assert.ok(detail.checked && detail.done)
  assert.throws(() => updateEvent(twice, row, 'checkin', Date.parse(row.endAt)), /签到时间/)
})

test('WeChat: lists fold ended rows, filters are composable, desktop defaults to a bounded 14-day axis', () => {
  const data = sample()
  const ctx = context(data, profile({ games: ['aa', 'bb'], followed: ['first', 'long-a'] }), now)
  const list = (filters = {}, width = 390, more = {}) => timelineView(ctx, { filters, page: 1, ...more }, width)
  assert.equal(list().view, 'calendar')
  assert.equal(list().foldCount, 1)
  assert.equal(list().rows.length, 5)
  assert.equal(list({}, 390, { expanded: true }).rows.at(-1).id, 'old')
  assert.deepEqual(list({ status: 'ended' }).rows.map(row => row.id), ['old'])
  assert.deepEqual(list({ followedOnly: true, region: 'jp', endingSoon: true }).rows.map(row => row.id), ['first'])
  assert.deepEqual(list({ query: '签到', game: 'aa' }).rows.map(row => row.id), ['long-a'])
  assert.deepEqual(list({}, 390, { scope: 'urgent' }).rows.map(row => row.id), ['first', 'soon'])
  assert.deepEqual(timelineEvents(ctx, { status: 'upcoming', horizonDays: 7 }).map(row => row.id), ['future'])
  assert.equal(list({ view: 'calendar' }, 1440).view, 'calendar')
  const axis = list({}, 1440)
  assert.equal(axis.view, 'timeline')
  assert.equal(axis.days.length, 14)
  assert.equal(axis.days.filter(day => day.today).length, 1)
  assert.equal(axis.bars.find(row => row.id === 'old').left, '0.0000%')
  assert.equal(axis.bars.find(row => row.id === 'long-a').left, '1.7857%')
  assert.ok(axis.bars.every(row => parseFloat(row.left) + parseFloat(row.width) < 100.001))
  const future = list({ view: 'timeline' }, 320, { anchor: dayStart(now) + 99 * DAY })
  assert.equal(future.bars.length, 0)
  assert.ok(future.nearest)
  const many = Array.from({ length: 42 }, (_, index) => event(String(index), 'aa', -1, 1000))
  const last = timelineView({ ...ctx, events: many }, { filters: {}, page: 99 }, 1440)
  assert.equal(last.page, 3)
  assert.equal(last.bars.length, 6)
  assert.ok(last.bars.every(row => parseFloat(row.width) > 85))
})

test('WeChat: 星布谷地 preview and general group expire separately, including exact midnight', () => {
  const game = {
    id: 'planet', name: '星布谷地', previewAt: '2026-11-12T00:00:00+08:00',
    previewCodes: ['XBGD1204'], codesExpireAt: '2027-01-03T00:00:00+08:00',
    codeGroups: [{ codes: ['XBGDGOGO', ' XBGDGOGO '], expiresAt: '2027-01-05T00:00:00+08:00' }]
  }
  const groups = codeGroups(game, now)
  assert.deepEqual(groups.map(row => row.codes), [['XBGD1204'], ['XBGDGOGO']])
  assert.deepEqual(groups.map(row => row.title), ['前瞻兑换码', '通用兑换码'])
  assert.equal(codeGroups(game, groups[0].at)[0].title, '通用兑换码')
  assert.deepEqual(codeGroups(game, groups[1].at), [])
  assert.equal(codeGroups({ ...game, previewAt: time(1) }, now).length, 1)
})

test('WeChat: deadline filters include today through the selected calendar day, never expired codes', () => {
  const data = sample()
  const game = data.feed.games[0]
  game.codeGroups = [0, 1, 6, 77, 78, 173, 174].map(h => ({ codes: ['C' + h], expiresAt: time(h) }))
  game.codeGroups[1].codes.push('SECOND')
  const ctx = context(data, profile({ games: ['aa'] }), now)
  const codes = days => versionData(ctx, days).groups.flatMap(group => group.codes)
  assert.deepEqual(codes(0), ['C1', 'SECOND'])
  assert.deepEqual(codes(3), ['C1', 'SECOND', 'C6', 'C77'])
  assert.equal(codes(7).length, 6)
  assert.equal(codes(-1).length, 7)
  assert.equal(todayItems(ctx).codes.length, 5)
  assert.equal(todayItems(ctx).codeCount, 6)
  assert.equal(todayItems(ctx).nearestCode.at, now + hour)
  assert.deepEqual(versionEntry(game, now).times.map(item => item.name), ['已开启预下载', '版本更新'])
  assert.equal(versionEntry({ ...game, nextVersionAt: time(-48), preDownloadAt: time(-72) }, now), null)
  const next = versionEntry({ ...game, updateReferenceAt: time(-100), preDownloadAt: time(-120),
    nextVersionAt: time(2), nextVersionEstimated: true }, now)
  assert.deepEqual(next.times.map(item => item.name), ['预计今日更新'])
})

test('WeChat: refresh wakes at subminute deadlines, including a shared unselected activity', () => {
  const data = sample()
  data.feed.games[0].codeGroups = [{ codes: ['C'], expiresAt: new Date(now + 21000).toISOString() }]
  data.feed.events.push(event('shared', 'bb', -1, 1, { endAt: new Date(now + 14000).toISOString() }))
  const ctx = context(data, profile({ games: ['aa'] }), now)
  assert.equal(nextTick(ctx), 21010)
  assert.equal(nextTick(ctx, 'shared'), 14010)
  assert.equal(nextTick({ ...ctx, now: now + 21000 }), 39010)
})

test('WeChat: verified quotes, daily limit, history, favorites and selection changes', () => {
  const data = sample()
  const line = quote => ({ quote, quoteType: '测试', sourceName: '测试来源', sourceUrl: 'https://example.org/source' })
  data.quotes = { characters: [
    { gameId: 'aa', name: '测试角色', id: 'one', quotes: [line('A'), line('B')] },
    { gameId: 'aa', name: '没有来源', id: 'two', quotes: [{ quote: 'invalid' }] },
    { gameId: 'bb', name: '未选', id: 'three', ...line('C') }
  ] }
  const ctx = context(data, profile({ games: ['aa'] }), now)
  assert.equal(callView(ctx, {}).poolSize, 1)
  const first = draw(ctx, {}, () => 0)
  const saved = favorite(first, first.current.key)
  const second = draw(ctx, saved, () => .9)
  const view = callView(ctx, second)
  assert.equal(view.current.quote, 'B')
  assert.equal(view.favorites[0].quote, 'A')
  assert.equal(view.history.length, 1)
  assert.equal(view.quota, 1)
  assert.throws(() => draw(ctx, draw(ctx, second)), /次数已用完/)
  assert.equal(callView({ ...ctx, now: now + DAY }, second).quota, 3)
  assert.equal(callView({ ...ctx, games: [] }, second).current, null)
  assert.throws(() => draw({ ...ctx, games: [] }, {}), /暂无可用角色/)
  assert.equal(favorite(second, saved.current.key).favorites.length, 0)
})

test('WeChat: unified rules change only the chosen setting and preserve browser preferences', () => {
  const original = { aa: { enabled: false, hours: 6, channels: { browser: false }, types: { end: false } } }
  assert.equal(ruleView(original, games).label, '设置不一')
  const changed = changeRules(original, games.slice(0, 2), 'types.codes', true)
  assert.deepEqual(changed.aa.types, { end: false, codes: true })
  assert.deepEqual(changed.aa.channels, { browser: false })
  assert.equal(changed.bb.hours, 48)
  assert.equal(changed.cc, undefined)
  assert.equal(original.aa.types.codes, undefined)
  const game = { id: 'bb', codesExpireAt: time(1), previewAt: time(-1), previewCodes: ['A'],
    codeGroups: [{ codes: ['B'], expiresAt: time(12) }] }
  const reminders = eligible({ games: [game], events: [] }, ['bb'], [], now, {}, changed)
  assert.deepEqual(reminders.map(row => row.reminderAt), [time(1), time(12)])
  assert.equal(reminders[1].id, 'codes:bb:0')
  assert.equal(eligible({ games: [{ ...game, codeGroups: [] }], events: [] }, ['bb'], [], now, {}, changed)[0].id, 'codes:bb:0')
})

test('WeChat: refresh deduplicates requests, honors newer local data and tolerates partial errors', async () => {
  const api = memory()
  const store = new Store(api)
  const bundled = store.data
  const newer = new Date(Date.parse(bundled.feed.generatedAt) + 60000).toISOString()
  const feed = { ...bundled.feed, generatedAt: newer }
  let requests = 0
  api.request = ({ url, method, success, fail }) => {
    assert.equal(method, 'GET')
    requests++
    if (url.endsWith('events.json')) success({ statusCode: 200, data: feed })
    else if (url.endsWith('game-picker-order.json')) success({ statusCode: 200, data: { order: ['bb', 'aa', 'aa'] } })
    else if (url.endsWith('character-quotes.json')) success({ statusCode: 200, data: { characters: [null] } })
    else fail({})
  }
  const first = store.refresh(true)
  assert.strictEqual(store.refresh(true), first)
  await first
  await store.refresh()
  assert.equal(requests, 5)
  assert.equal(store.source, '主站')
  assert.equal(store.failures.length, 3)
  assert.strictEqual(store.data.quotes, bundled.quotes)
  assert.deepEqual(store.data.order, ['bb', 'aa'])
  const cache = contentAtLaunch(api)
  assert.equal(cache.source, '本机缓存')
  assert.equal(cache.data.feed.generatedAt, newer)
  assert.deepEqual(cache.data.order, ['bb', 'aa'])
  const stale = await refreshContent({ ...api, request: arg => arg.success({ statusCode: 200, data: bundled.feed }) }, cache.data)
  assert.equal(stale.data.feed.generatedAt, newer)
  assert.match(stale.failures.find(item => item.key === 'feed').reason, /早于/)
  const offline = new Store(memory())
  await offline.refresh(true)
  assert.equal(offline.source, '随包快照')
  assert.match(offline.warning, /连接/)
  assert.ok(offline.data.feed.games.length)
})

test('WeChat: damaged storage falls back per section, saving failures preserve the previous user', () => {
  const api = memory()
  const bundled = mini('./shared/snapshot')
  api.setStorageSync('timeline.content.v1', { feed: bundled.feed, order: [null], quotes: {}, links: { games: [] }, filings: 'bad' })
  api.setStorageSync('timeline.person.v1', { user: null, calls: { history: 9, favorites: [null] } })
  const store = new Store(api)
  assert.equal(store.source, '本机缓存')
  assert.deepEqual(store.data.links.games, bundled.links.games)
  assert.deepEqual(store.data.order, bundled.order)
  assert.deepEqual(callView(store.context(), store.state.calls).favorites, [])
  api.setStorageSync = () => { throw Error('full') }
  assert.throws(() => store.changeUser(profile({ games: ['aa'] })), /本机空间/)
  assert.deepEqual(store.state.user.games, [])
})

test('WeChat: at most two public requests run together and all five sections survive a cache round trip', async () => {
  const api = memory()
  const snapshot = mini('./shared/snapshot')
  const files = {
    events: snapshot.feed, 'game-picker-order': { order: snapshot.order }, 'character-quotes': snapshot.quotes,
    'game-links': snapshot.links, beian: snapshot.filings
  }
  const requested = []
  let active = 0
  let peak = 0
  api.request = ({ url, success }) => {
    const name = url.split('/').pop().split('.')[0]
    requested.push(name)
    peak = Math.max(peak, ++active)
    queueMicrotask(() => {
      active--
      success({ statusCode: 200, data: files[name] })
    })
  }
  const store = new Store(api)
  await store.refresh(true)
  assert.equal(peak, 2)
  assert.deepEqual(requested, Object.keys(files))
  assert.deepEqual(store.failures, [])
  assert.deepEqual(new Store(api).data, store.data)
  assert.equal(new Store(api).source, '本机缓存')
})

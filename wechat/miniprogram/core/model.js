const { activeEvents, prioritizeEvents, checkinSummary } = require('../shared/daily-assistant')
const { validTimes, filterEvents } = require('../shared/timeline-filters')
const orderGames = require('../shared/game-picker-order')
const isForeign = require('../shared/game-regions')
const { DAY, dayKey, dayStart, timestamp, format, remaining } = require('./time')
const { site } = require('../config')

const ids = items => Array.isArray(items) ? [...new Set(items.filter(id => typeof id === 'string' && id))] : []
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value)
const record = value => isRecord(value) ? value : {}

function profile(value = {}) {
  value = record(value)
  const checkins = {}
  for (const [id, days] of Object.entries(record(value.checkins))) {
    checkins[id] = ids(days).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort().slice(-366)
  }
  return {
    games: ids(value.games), followed: ids(value.followed), completed: ids(value.completed), checkins,
    timelinePreferences: record(value.timelinePreferences),
    reminderPreferences: record(value.reminderPreferences)
  }
}

function cleanFeed(feed) {
  if (!feed || feed.schemaVersion !== 1 || typeof feed.generatedAt !== 'string' || !Number.isFinite(timestamp(feed.generatedAt)) ||
    !Array.isArray(feed.games) || !feed.games.length || !Array.isArray(feed.events)) {
    throw Error('活动数据格式无效')
  }
  const games = new Map()
  for (const game of feed.games) {
    if (game && !game.disabled && typeof game.id === 'string' && /^[a-z0-9-]{2,40}$/.test(game.id) && typeof game.name === 'string' && game.name.trim()) {
      games.set(game.id, game)
    }
  }
  if (!games.size) throw Error('未读取到有效游戏')
  const events = new Map()
  for (const event of feed.events) {
    if (event && !event.hidden && !event.disabled && games.has(event.gameId) && typeof event.id === 'string' &&
      event.id.trim() && typeof event.title === 'string' && event.title.trim() &&
      typeof event.startAt === 'string' && typeof event.endAt === 'string' && validTimes(event)) events.set(event.id, event)
  }
  const disabled = new Set(feed.games.filter(game => game && game.disabled).map(game => game.id))
  if (!events.size && feed.events.some(item => !item || (!item.hidden && !item.disabled && !disabled.has(item.gameId)))) {
    throw Error('未读取到有效活动')
  }
  return {
    schemaVersion: 1, generatedAt: feed.generatedAt, games: [...games.values()], events: [...events.values()],
    sources: Array.isArray(feed.sources) ? feed.sources.filter(source => source && games.has(source.gameId)) : []
  }
}

function publicUrl(value) {
  if (typeof value !== 'string') return ''
  const url = value.trim()
  if (/^\/assets\/[^\s\\]+$/.test(url) && !url.includes('..')) return site + url
  const absolute = url.startsWith('//') ? 'https:' + url : url
  return /^https:\/\/[a-z\d.-]+(?::\d+)?(?:[/?#][^\s\\]*)?$/i.test(absolute) ? absolute : ''
}

function toggle(items, id) {
  return items.includes(id) ? items.filter(item => item !== id) : items.concat(id)
}

function canComplete(event, account) {
  if (!event.recurring) return true
  const days = account.checkins[event.id] || []
  return !!event.dailyCheckin && days.length >= (Number(event.checkinTarget) || 1)
}

function completed(event, account) {
  return account.completed.includes(event.id) && canComplete(event, account)
}

function updateEvent(account, event, action, now) {
  const id = event.id
  if (action === 'follow') return { ...account, followed: toggle(account.followed, id) }
  if (action === 'done') {
    if (!canComplete(event, account)) throw Error('循环活动需签到达标后完成')
    return { ...account, completed: toggle(account.completed, id) }
  }
  if (action !== 'checkin' || !event.dailyCheckin || now < timestamp(event.startAt) || now >= timestamp(event.endAt)) {
    throw Error('当前不在签到时间内')
  }
  const days = account.checkins[id] || []
  const today = dayKey(now)
  if (days.includes(today)) return account
  const dates = days.concat(today).slice(-366)
  const done = dates.length >= (Number(event.checkinTarget) || 1)
  return {
    ...account, checkins: { ...account.checkins, [id]: dates },
    completed: done && !account.completed.includes(id) ? account.completed.concat(id) : account.completed
  }
}

function selectedGames(data, account) {
  const selected = new Set(account.games)
  return orderGames(data.feed.games.filter(game => selected.has(game.id)), account.games)
}

function context(data, account, now = Date.now()) {
  const games = selectedGames(data, account)
  const selected = new Set(games.map(game => game.id))
  const events = data.feed.events.filter(event => selected.has(event.gameId))
  const gameMap = new Map(data.feed.games.map(game => [game.id, game]))
  const rank = new Map(games.map((game, index) => [game.id, index]))
  const active = activeEvents(events, selected, now)
  const pending = prioritizeEvents(active.filter(event => !completed(event, account)), id => rank.get(id), now)
  return { data, games, gameMap, account, now, events, active, pending, rank }
}

function eventView(event, ctx, detail = false) {
  const { now, account, gameMap } = ctx
  const start = timestamp(event.startAt)
  const end = timestamp(event.endAt)
  const game = gameMap.get(event.gameId)
  const status = now < start ? 'upcoming' : now >= end ? 'ended' : 'live'
  const days = account.checkins[event.id] || []
  const checked = days.includes(dayKey(now))
  const done = completed(event, account)
  const item = {
    id: event.id, title: event.title, game: game ? game.name : event.gameId, gameId: event.gameId,
    start: format(start), end: format(end), status, done, followed: account.followed.includes(event.id),
    statusText: { live: '进行中', upcoming: '即将开始', ended: '已结束' }[status],
    timeText: status === 'upcoming' ? remaining(start - now) + '后开始' :
      status === 'ended' ? '已结束' : '剩余 ' + remaining(end - now),
    urgent: status === 'live' && end - now <= DAY,
    canToggle: canComplete(event, account), recurring: !!event.recurring, daily: !!event.dailyCheckin, checked,
    checkinText: (checked ? '已签到 ' : '签到 ') + days.length + '/' + (Number(event.checkinTarget) || 1)
  }
  if (!detail) return item
  return {
    ...item, start: format(start, true), end: format(end, true), category: event.category || '活动',
    image: publicUrl(event.imageUrl), source: event.sourceName || '来源待核对',
    sourceUrl: publicUrl(event.sourceUrl), activityUrl: publicUrl(event.activityUrl),
    officialUrl: publicUrl(game && game.officialUrl), summary: checkinSummary(days, new Date(now)),
    dates: days.slice(-7).map(day => day.slice(5)).join('、')
  }
}

function timelineEvents(ctx, filters) {
  const { now, events, gameMap, account, rank } = ctx
  const game = filters.game
  const query = String(filters.query || '').trim().toLowerCase()
  const matching = filterEvents(events, {
    now, horizonDays: filters.horizonDays, endingSoon: filters.endingSoon, region: filters.region,
    games: Object.fromEntries(gameMap), followedOnly: filters.followedOnly,
    isFollowed: id => account.followed.includes(id)
  })
  const results = matching.filter(event => {
    if (game && game !== 'all' && event.gameId !== game) return false
    if (query && !(gameMap.get(event.gameId).name + ' ' + event.title + ' ' + (event.category || '')).toLowerCase().includes(query)) return false
    const start = timestamp(event.startAt)
    const end = timestamp(event.endAt)
    if (filters.status === 'live' && !(start <= now && end > now)) return false
    if (filters.status === 'upcoming' && start <= now) return false
    if (filters.status === 'ended' && end > now) return false
    if (filters.progressFilter === 'uncompleted' && (completed(event, account) || end <= now)) return false
    if (filters.progressFilter === 'completed' && !completed(event, account)) return false
    if (filters.progressFilter === 'followed' && !account.followed.includes(event.id)) return false
    return true
  })
  return results.sort((a, b) => {
    if (filters.sortMode === 'time') return timestamp(a.startAt) - timestamp(b.startAt)
    const group = rank.get(a.gameId) - rank.get(b.gameId)
    if (group) return group
    const order = event => timestamp(event.endAt) <= now ? 3 :
      completed(event, account) ? 2 : timestamp(event.startAt) > now ? 1 : 0
    return order(a) - order(b) || (order(a) === 3 ? timestamp(b.endAt) - timestamp(a.endAt) :
      timestamp(a.startAt) - timestamp(b.startAt))
  })
}

function codeGroups(game, now) {
  const groups = Array.isArray(game.codeGroups) ? game.codeGroups : game.previewCodeGroups
  const rows = []
  function add(codes, deadline, title, key) {
    const at = timestamp(deadline)
    if (!Number.isFinite(at) || at <= now || !Array.isArray(codes)) return
    const list = ids(codes.map(code => typeof code === 'string' ? code.trim() : ''))
    if (list.length) rows.push({ key: game.id + '-' + key, game: game.name, title, codes: list, at, deadline: format(at, true) })
  }
  if (timestamp(game.previewAt) <= now) add(game.previewCodes, game.codesExpireAt, '前瞻兑换码', 'preview')
  if (Array.isArray(groups)) {
    groups.forEach((group, index) => {
      if (group) add(group.codes, group.expiresAt, '通用兑换码' + (groups.length > 1 ? ' · 第 ' + (index + 1) + ' 组' : ''), index)
    })
  }
  return rows.sort((a, b) => a.at - b.at)
}

function currentDownloadAt(game, now) {
  const download = timestamp(game.preDownloadAt)
  // A published release can leave its old pre-download in the feed while
  // nextVersionAt already points to the following (estimated) release.
  const released = [game.previousVersionAt, game.updateReferenceAt, game.versionNoticeAt]
    .map(timestamp).some(at => at >= download && at < dayStart(now))
  return released ? NaN : download
}

function notices(ctx) {
  const { games, now, events, gameMap } = ctx
  const rows = []
  function add(key, title, game, at, type, link, eventId) {
    if (!Number.isFinite(at)) return
    rows.push({ key, title, game: game.name, at, type, link: publicUrl(link), eventId: eventId || '', date: format(at) })
  }
  for (const game of games) {
    add('update-' + game.id, game.nextVersionEstimated ? '预计版本更新' : '版本更新', game, timestamp(game.nextVersionAt), 'update', game.officialUrl)
    add('download-' + game.id, '预下载开启', game, currentDownloadAt(game, now), 'update', game.officialUrl)
    add('preview-' + game.id, '前瞻直播', game, timestamp(game.previewAt), 'preview', game.previewUrl)
    for (const group of codeGroups(game, now)) {
      add(group.key, group.title + '截止', game, group.at, 'codes')
    }
  }
  for (const event of events) {
    const game = gameMap.get(event.gameId)
    add('start-' + event.id, event.title, game, timestamp(event.startAt), 'start', '', event.id)
    add('end-' + event.id, event.title, game, timestamp(event.endAt), 'end', '', event.id)
  }
  return rows.sort((a, b) => a.at - b.at)
}

function todayItems(ctx) {
  const start = dayStart(ctx.now)
  const end = start + DAY
  const groups = { start: [], end: [], update: [], preview: [], codes: [], archive: [], codeCount: 0, nearestCode: null }
  for (const item of notices(ctx)) {
    if (item.type === 'codes') {
      groups.codeCount++
      if (!groups.nearestCode) groups.nearestCode = item
      if (item.at < end + 7 * DAY) groups.codes.push(item)
    } else if (item.at >= start && item.at < end) {
      if (item.type === 'end' && item.at <= ctx.now) groups.archive.push(item)
      else groups[item.type].push(item)
    }
  }
  return groups
}

module.exports = {
  ids, isRecord, record, profile, cleanFeed, publicUrl, toggle, completed, updateEvent, currentDownloadAt,
  orderGames, isForeign, selectedGames, context, eventView, timelineEvents, codeGroups, notices, todayItems
}

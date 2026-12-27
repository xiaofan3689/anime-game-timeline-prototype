const { timelineEvents, eventView, completed } = require('./model')
const { DAY, dayStart, dayKey, format, timestamp, calendarDate } = require('./time')

const statuses = [
  { id: 'all', text: '全部' }, { id: 'live', text: '进行中' },
  { id: 'upcoming', text: '即将开始' }, { id: 'ended', text: '已结束' }
]
const menus = {
  progressFilter: [['all', '所有任务'], ['uncompleted', '未完成'], ['followed', '已关注'], ['completed', '已完成']],
  region: [['all', '所有区域'], ['cn', '国服'], ['jp', '日服'], ['global', '国际服'], ['unknown', '未标区域']],
  horizonDays: [[0, '不限时间'], [7, '未来 7 天'], [30, '未来 30 天']],
  sortMode: [['game', '按游戏分组'], ['time', '按时间排序']]
}
const scopes = {
  pending: '进行中的未完成活动', urgent: '24 小时内结束的待办', followed: '已关注的待办',
  starred: '我的关注', completed: '已完成活动'
}
const pageSize = 18
const daysPerWindow = 14

function filterOptions(games) {
  return { game: [['all', '全部游戏'], ...games.map(game => [game.id, game.name])], ...menus }
}

function normalizeFilters(saved, games) {
  const filters = {
    query: typeof saved.query === 'string' ? saved.query : '',
    status: statuses.some(item => item.id === saved.status) ? saved.status : 'all',
    followedOnly: !!saved.followedOnly, endingSoon: !!saved.endingSoon
  }
  for (const [key, list] of Object.entries(filterOptions(games))) {
    const option = list.find(item => item[0] === saved[key])
    filters[key] = (option || list[0])[0]
  }
  if (saved.view === 'calendar' || saved.view === 'timeline') filters.view = saved.view
  return filters
}

function scopedEvents(ctx, scope) {
  if (scope === 'pending') return ctx.pending
  if (scope === 'urgent') return ctx.pending.filter(item => timestamp(item.endAt) - ctx.now <= DAY)
  if (scope === 'followed') return ctx.pending.filter(item => ctx.account.followed.includes(item.id))
  if (scope === 'starred') return ctx.events.filter(item => ctx.account.followed.includes(item.id))
  if (scope === 'completed') return ctx.events.filter(item => completed(item, ctx.account) && timestamp(item.endAt) > ctx.now)
  return ctx.events
}

function pageSlice(items, requested) {
  const pages = Math.ceil(items.length / pageSize)
  const page = Math.max(1, Math.min(requested || 1, pages))
  return { rows: items.slice((page - 1) * pageSize, page * pageSize), pages, page }
}

function fraction(time, start) {
  return Math.min(1, Math.max(0, (time - start) / (DAY * daysPerWindow)))
}

function axis(ctx, events, requested, anchor, width) {
  const today = dayStart(ctx.now)
  const first = anchor == null ? today - DAY : anchor
  const last = first + daysPerWindow * DAY
  const visible = events.filter(event => timestamp(event.startAt) < last && timestamp(event.endAt) > first)
  const { rows, pages, page } = pageSlice(visible, requested)
  const pixelWidth = Math.max(68 * daysPerWindow, Math.min(1300, width - (width >= 960 ? 256 : 48)))
  const days = []
  for (let index = 0; index < daysPerWindow; index++) {
    const at = first + index * DAY
    days.push({ ...calendarDate(at), today: at === today, label: format(at).slice(0, 5) })
  }
  const bars = rows.map(event => {
    const start = fraction(timestamp(event.startAt), first)
    const end = fraction(timestamp(event.endAt), first)
    return {
      ...eventView(event, ctx),
      left: (start * 100).toFixed(4) + '%', width: ((end - start) * 100).toFixed(4) + '%'
    }
  })
  const marker = ctx.now >= first && ctx.now < last ? (fraction(ctx.now, first) * 100).toFixed(4) + '%' : ''
  return {
    days, bars, marker, pixelWidth, anchor: dayKey(first),
    rangeLabel: format(first).slice(0, 5) + ' – ' + format(last - DAY).slice(0, 5),
    visibleCount: visible.length, page, pages
  }
}

function timelineView(ctx, state, width) {
  const filters = normalizeFilters(state.filters, ctx.games)
  const events = timelineEvents({ ...ctx, events: scopedEvents(ctx, state.scope) }, filters)
  if (['urgent', 'pending', 'followed'].includes(state.scope) && filters.sortMode === 'game') {
    const priorities = new Map(ctx.pending.map((event, index) => [event.id, index]))
    events.sort((a, b) => priorities.get(a.id) - priorities.get(b.id))
  }
  const view = filters.view || (width >= 960 ? 'timeline' : 'calendar')
  const options = Object.entries(filterOptions(ctx.games)).map(([key, choices]) => {
    const index = choices.findIndex(item => item[0] === filters[key])
    return { key, labels: choices.map(item => item[1]), index, name: choices[index][1] }
  })
  const common = {
    filters, statuses, options, view, total: events.length, scopeName: scopes[state.scope] || '',
    advanced: state.advanced, activeFilters: options.filter(item => item.index > 0).length +
      Number(filters.endingSoon) + Number(filters.followedOnly)
  }
  if (view === 'timeline') {
    let first = state.anchor
    if (first == null && events.length && filters.status === 'ended') {
      const recent = Math.max(...events.map(event => timestamp(event.endAt))) - 1
      first = dayStart(recent) - DAY * (width < 960 ? 2 : daysPerWindow - 1)
    }
    const result = axis(ctx, events, state.page, first, width)
    if (!result.bars.length && events.length) {
      const cursor = first == null ? ctx.now : first
      const time = events.map(event => timestamp(event.startAt)).sort((a, b) => Math.abs(a - cursor) - Math.abs(b - cursor))[0]
      result.nearest = dayKey(time)
    } else result.nearest = ''
    return { ...common, ...result, rows: [] }
  }
  const ended = events.filter(event => timestamp(event.endAt) <= ctx.now)
  const fold = filters.status !== 'ended' && ended.length > 0
  const current = events.filter(event => timestamp(event.endAt) > ctx.now)
  const rows = !fold || state.expanded ? current.concat(ended) : current
  const slice = pageSlice(rows, state.page)
  return {
    ...common, page: slice.page, pages: slice.pages, foldCount: fold ? ended.length : 0,
    expanded: state.expanded, rows: slice.rows.map(event => eventView(event, ctx)), bars: []
  }
}

module.exports = { filterOptions, normalizeFilters, timelineView, pageSlice }

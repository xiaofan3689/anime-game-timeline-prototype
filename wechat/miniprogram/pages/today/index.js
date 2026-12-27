const { register, dataset } = require('../../core/page')
const { pickerView, pickerActions } = require('../../core/game-picker')
const { eventView, todayItems } = require('../../core/model')
const { DAY, timestamp, dayKey } = require('../../core/time')
const { coverView } = require('../../core/cover')

const categories = [
  ['start', '今日开始'], ['end', '今日结束'], ['update', '版本更新'],
  ['preview', '直播前瞻'], ['codes', '7 天内到期']
]

register({
  tab: 0,
  data: { picking: true },
  init() {
    this.category = ''
    this.archive = false
    this.limit = 9
  },
  project(ctx) {
    const cover = coverView(ctx, this.store.state.cover, this.failedCover)
    if (!ctx.games.length) return { ...pickerView(this), cover }
    this.draft = null
    const groups = todayItems(ctx)
    const day = dayKey(ctx.now)
    if (day !== this.day) {
      this.day = day
      this.archive = false
    }
    const tabs = categories.map(([key, title]) => ({ key, title, count: groups[key].length }))
    const active = this.category || (tabs.find(item => item.count) || tabs[0]).key
    return {
      picking: false, cover,
      stats: [
        { key: 'pending', name: '未完成', count: ctx.pending.length },
        { key: 'urgent', name: '24 小时内结束', count: ctx.pending.filter(item => timestamp(item.endAt) - ctx.now <= DAY).length },
        { key: 'followed', name: '已关注', count: ctx.pending.filter(item => ctx.account.followed.includes(item.id)).length }
      ],
      tabs, active, updates: groups[active], archive: this.archive, archived: groups.archive,
      codeCount: groups.codeCount, nearestCode: groups.nearestCode,
      pendingCount: ctx.pending.length, pending: ctx.pending.slice(0, this.limit).map(item => eventView(item, ctx)),
      more: ctx.pending.length > this.limit
    }
  },
  coverError() {
    this.failedCover = this.data.cover.image
    this.redraw()
  },
  categoryTap(event) {
    this.category = dataset(event).key
    this.redraw()
  },
  toggleArchive() {
    this.archive = !this.archive
    this.redraw()
  },
  loadMore() {
    this.limit += 12
    this.redraw()
  },
  onShareAppMessage() {
    return { title: '次元时刻 · 游戏活动时刻表', path: '/pages/today/index' }
  },
  ...pickerActions
})

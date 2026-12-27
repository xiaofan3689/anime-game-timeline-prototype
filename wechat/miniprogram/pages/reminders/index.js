const { register, dataset } = require('../../core/page')
const { notices, completed } = require('../../core/model')
const { DAY } = require('../../core/time')

register({
  data: { filter: 'all' },
  project(ctx) {
    const events = new Map(ctx.events.map(item => [item.id, item]))
    const items = notices(ctx).filter(item => {
      if (item.at <= ctx.now || item.at > ctx.now + (item.type === 'update' ? 30 : 7) * DAY) return false
      if (item.eventId && completed(events.get(item.eventId), ctx.account)) return false
      if (this.data.filter === 'events') return !!item.eventId
      if (this.data.filter === 'versions') return !item.eventId
      return true
    })
    return { items }
  },
  filterTap(event) {
    this.setData({ filter: dataset(event).key })
    this.redraw()
  },
  close() {
    wx.navigateBack({ delta: 1, fail: () => wx.switchTab({ url: '/pages/today/index' }) })
  }
})

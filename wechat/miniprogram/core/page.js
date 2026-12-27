const { format, calendarDate, nextTick } = require('./time')
const { completed } = require('./model')

const toast = title => wx.showToast({ title, icon: 'none', duration: 2200 })
const dataset = event => event.currentTarget.dataset

function copyText(value, label) {
  if (!value) return
  wx.setClipboardData({
    data: value,
    success() { toast(label || '已复制') },
    fail() { wx.showModal({ title: '请手动复制', content: value, showCancel: false }) }
  })
}

function windowWidth() {
  const size = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
  return size.windowWidth
}

const common = {
  go(event) {
    wx.navigateTo({ url: '/pages/' + dataset(event).page + '/index' })
  },
  openEvent(event) {
    const id = dataset(event).id
    if (id) wx.navigateTo({ url: '/pages/detail/index?id=' + encodeURIComponent(id) })
  },
  openTimeline(event) {
    this.store.quickFilter = dataset(event).filter || 'all'
    wx.switchTab({ url: '/pages/timeline/index' })
  },
  openVersions(event) {
    this.store.versionSection = dataset(event).section || 'all'
    wx.switchTab({ url: '/pages/versions/index' })
  },
  openNotice(event) {
    const { id, type, link } = dataset(event)
    if (id) this.openEvent(event)
    else if (type === 'codes' || !link) {
      this.store.versionSection = type === 'codes' ? 'codes' : 'all'
      wx.switchTab({ url: '/pages/versions/index' })
    } else copyText(link, '已复制来源链接')
  },
  copy(event) {
    const { value, label } = dataset(event)
    copyText(value, label)
  },
  act(event) {
    const { id, action } = dataset(event)
    try {
      const item = this.store.data.feed.events.find(row => row.id === id)
      const wasDone = item && completed(item, this.store.state.user)
      this.store.act(id, action)
      const user = this.store.state.user
      if (action === 'follow') toast(user.followed.includes(id) ? '已关注' : '已取消关注')
      else if (!wasDone && completed(item, user)) {
        clearTimeout(this.undoTimer)
        this.setData({ undo: { id, title: item.title, checkin: action === 'checkin' } })
        this.undoTimer = setTimeout(() => this.dismissUndo(), 6500)
      }
      else if (action === 'checkin') toast(completed(item, user) ? '签到达标，活动已完成' : '已记录今日签到')
      else {
        this.dismissUndo()
        toast('已恢复未完成')
      }
    } catch (error) { toast(error.message) }
  },
  dismissUndo() {
    clearTimeout(this.undoTimer)
    if (this.data.undo && !this.unloaded) this.setData({ undo: null })
  },
  undoDone() {
    const undo = this.data.undo
    if (!undo) return
    const row = this.store.data.feed.events.find(item => item.id === undo.id)
    if (row && completed(row, this.store.state.user)) {
      try {
        this.store.act(row.id, 'done')
        toast(undo.checkin ? '已撤销完成，保留今日签到' : '已恢复未完成')
      } catch (error) { return toast(error.message) }
    }
    this.dismissUndo()
  },
  refresh() {
    return this.store.refresh(true)
  },
  redraw() {
    if (!this.visible) return
    const store = this.store
    const now = Date.now()
    const ctx = store.context(now)
    const next = {
      wide: this.width >= 960, chosen: ctx.games.length,
      date: calendarDate(now), loading: !!store.loading, warning: store.warning,
      updated: format(store.data.feed.generatedAt), source: store.source,
      ...this.project(ctx)
    }
    const patch = {}
    for (const [key, value] of Object.entries(next)) {
      if (value !== undefined && JSON.stringify(this.data[key]) !== JSON.stringify(value)) patch[key] = value
    }
    if (Object.keys(patch).length) this.setData(patch)
    clearTimeout(this.tick)
    this.tick = setTimeout(() => this.redraw(), nextTick(ctx, this.id))
  }
}

function register({ tab, data = {}, init, show, hide, ...methods }) {
  function stop() {
    if (!this.visible) return
    this.visible = false
    clearTimeout(this.tick)
    this.dismissUndo()
    this.unsubscribe()
    if (hide) hide.call(this)
  }
  Page({
    data: { chosen: 0, date: {}, undo: null, ...data },
    ...common,
    ...methods,
    onLoad(options) {
      this.store = getApp().store
      this.width = windowWidth()
      if (init) init.call(this, options)
    },
    onShow() {
      this.width = windowWidth()
      if (tab !== undefined && this.getTabBar) {
        const bar = this.getTabBar()
        if (bar) bar.setData({ selected: tab })
      }
      if (show) show.call(this)
      this.visible = true
      this.unsubscribe = this.store.subscribe(() => this.redraw())
      this.redraw()
    },
    onResize(event) {
      this.width = event.size.windowWidth
      this.redraw()
    },
    onHide: stop,
    onUnload() {
      this.unloaded = true
      stop.call(this)
    },
    onPullDownRefresh() {
      this.refresh().finally(() => wx.stopPullDownRefresh())
    }
  })
}

module.exports = { register, toast, dataset, copyText }

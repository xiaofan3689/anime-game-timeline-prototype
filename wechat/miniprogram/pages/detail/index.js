const { register, toast } = require('../../core/page')
const { eventView } = require('../../core/model')

register({
  init(options) {
    try { this.id = decodeURIComponent(options.id || '') } catch (_) { this.id = '' }
    this.failedImage = ''
  },
  project(ctx) {
    const event = ctx.data.feed.events.find(item => item.id === this.id)
    if (!event) return { entry: null }
    const entry = eventView(event, ctx, true)
    return {
      entry, showImage: !!entry.image && this.failedImage !== entry.image,
      inGames: ctx.account.games.includes(event.gameId)
    }
  },
  imageFailed() {
    if (!this.data.entry) return
    this.failedImage = this.data.entry.image
    this.redraw()
  },
  preview() {
    const url = this.data.entry.image
    wx.previewImage({ urls: [url], current: url, fail: () => toast('大图暂时无法加载') })
  },
  home() { wx.switchTab({ url: '/pages/today/index' }) },
  onShareAppMessage() {
    const entry = this.data.entry
    if (!entry) return { title: '次元时刻', path: '/pages/today/index' }
    return {
      title: entry.game + ' · ' + entry.title,
      path: '/pages/detail/index?id=' + encodeURIComponent(entry.id)
    }
  }
})

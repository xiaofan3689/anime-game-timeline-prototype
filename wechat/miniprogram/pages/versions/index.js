const { register, dataset, toast, copyText } = require('../../core/page')
const { versionData } = require('../../core/versions')

register({
  tab: 2,
  data: {
    section: 'all', horizon: -1,
    ranges: [{ days: -1, label: '全部有效' }, { days: 0, label: '今天' }, { days: 3, label: '未来 3 天' }, { days: 7, label: '未来 7 天' }]
  },
  init() { this.failedImages = new Set() },
  show() {
    if (this.store.versionSection) {
      this.setData({ section: this.store.versionSection, horizon: -1 })
      this.store.versionSection = ''
      wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    }
  },
  project(ctx) {
    const result = versionData(ctx, this.data.horizon)
    for (const game of result.versions) {
      if (this.failedImages.has(game.image)) game.image = ''
    }
    return result
  },
  imageFailed(event) {
    this.failedImages.add(dataset(event).url)
    this.redraw()
  },
  selectSection(event) {
    this.setData({ section: dataset(event).key })
  },
  horizonTap(event) {
    this.setData({ horizon: Number(dataset(event).days) })
    this.redraw()
  },
  copyCode(event) {
    const { code, at } = dataset(event)
    if (Date.now() >= Number(at)) {
      this.redraw()
      return toast('该组兑换码已过期')
    }
    copyText(code, '兑换码已复制')
  }
})

const { register, toast } = require('../../core/page')
const { statusOf } = require('../../core/preferences')
const { publicUrl, completed } = require('../../core/model')
const { coverOptions, coverView } = require('../../core/cover')

function siteFilings(data) {
  const entries = [
    ['icp', data.icp || data], ['police', data.police],
    ...(Array.isArray(data.custom) ? data.custom.filter(Boolean).map(item => ['custom:' + item.id, item]) : [])
  ]
  const byId = new Map(entries)
  const order = Array.isArray(data.order) ? data.order : []
  const keys = new Set([...order, ...byId.keys()])
  return [...keys].map(id => {
    const entry = byId.get(id)
    return entry && entry.text && publicUrl(entry.url) ? { id, text: entry.text, url: entry.url } : null
  }).filter(Boolean)
}

register({
  tab: 4,
  data: { showPrivacy: false, showCover: false },
  project(ctx) {
    const { session } = this.store.state
    return {
      status: statusOf(this.store), email: session ? session.email : '',
      games: ctx.games.map(game => game.name).join('、'),
      completed: ctx.events.filter(item => completed(item, ctx.account) && Date.parse(item.endAt) > ctx.now).length,
      followed: ctx.events.filter(item => ctx.account.followed.includes(item.id)).length,
      filings: siteFilings(ctx.data.filings),
      cover: coverView(ctx, this.store.state.cover, this.failedCover)
    }
  },
  privacy() { this.setData({ showPrivacy: !this.data.showPrivacy }) },
  toggleCover() { this.setData({ showCover: !this.data.showCover }) },
  coverError() {
    this.failedCover = this.data.cover.image
    this.redraw()
  },
  saveCover(change) {
    const state = this.store.state
    try { this.store.save({ ...state, cover: { ...state.cover, ...change } }) }
    catch (error) { toast(error.message) }
  },
  chooseCover(event) {
    const option = coverOptions(this.store.context())[Number(event.detail.value)]
    this.failedCover = ''
    if (option) this.saveCover({ id: option.id })
  },
  changeStrength(event) { this.saveCover({ strength: Number(event.detail.value) }) }
})

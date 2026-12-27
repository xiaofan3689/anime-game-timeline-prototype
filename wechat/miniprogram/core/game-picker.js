const { orderGames, publicUrl, isForeign, toggle } = require('./model')
const { dataset, toast } = require('./page')

function startPicker(page) {
  const { user, cnOnly } = page.store.state
  page.draft = {
    ids: user.games.slice(), initial: user.games.slice(), customOrder: user.games.length > 0,
    cnOnly, query: '', sorting: false, failed: new Set()
  }
}

function pickerView(page) {
  if (!page.draft) startPicker(page)
  const { data } = page.store
  const draft = page.draft
  const order = orderGames(data.feed.games, data.order)
  const available = order.filter(game => !draft.cnOnly || !isForeign(game))
  if (!draft.customOrder) draft.ids = available.map(game => game.id).filter(id => draft.ids.includes(id))
  const selected = orderGames(available.filter(game => draft.ids.includes(game.id)), draft.ids)
  const query = draft.query.trim().toLowerCase()
  const visible = draft.sorting ? selected : available.filter(game => (game.name + ' ' + game.id).toLowerCase().includes(query))
  return {
    picking: true, cnOnly: draft.cnOnly, gameQuery: draft.query, sorting: draft.sorting, picked: selected.length,
    allPicked: visible.length > 0 && visible.every(game => draft.ids.includes(game.id)),
    options: visible.map(game => ({
      id: game.id, name: game.name, monogram: game.name.slice(0, 1),
      icon: draft.failed.has(game.id) ? '' : publicUrl(game.iconUrl),
      version: [game.version, game.versionName].filter(Boolean).join(' · '),
      checked: draft.ids.includes(game.id)
    }))
  }
}

const pickerActions = {
  searchGames(event) {
    this.draft.query = event.detail.value
    this.redraw()
  },
  gameImageFailed(event) {
    if (!this.draft) return
    this.draft.failed.add(dataset(event).id)
    this.redraw()
  },
  domestic(event) {
    this.draft.cnOnly = event.detail.value
    if (this.draft.cnOnly) {
      const foreign = this.store.data.feed.games.filter(isForeign).map(game => game.id)
      this.draft.ids = this.draft.ids.filter(id => !foreign.includes(id))
    }
    this.redraw()
  },
  pick(event) {
    this.draft.ids = toggle(this.draft.ids, dataset(event).id)
    this.redraw()
  },
  pickVisible() {
    const visible = this.data.options.map(game => game.id)
    this.draft.ids = this.data.allPicked ? this.draft.ids.filter(id => !visible.includes(id)) :
      [...new Set([...this.draft.ids, ...visible])]
    this.redraw()
  },
  sortPicked() {
    this.draft.sorting = !this.draft.sorting
    this.redraw()
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  moveGame(event) {
    const { id, delta } = dataset(event)
    const order = this.data.options.map(game => game.id)
    const from = order.indexOf(id)
    const to = from + Number(delta)
    if (from < 0 || to < 0 || to >= order.length) return
    order.splice(to, 0, order.splice(from, 1)[0])
    this.draft.ids = order
    this.draft.customOrder = true
    this.redraw()
  },
  resetOrder() {
    this.draft.customOrder = false
    this.redraw()
  },
  saveGames() {
    if (!this.draft) return
    const { state, data } = this.store
    const available = new Set(data.feed.games.filter(game => !this.draft.cnOnly || !isForeign(game)).map(game => game.id))
    const games = this.draft.ids.filter(id => available.has(id))
    if (!games.length) return toast('请至少选择一款游戏')
    if (JSON.stringify(this.draft.initial) !== JSON.stringify(state.user.games)) {
      startPicker(this)
      this.redraw()
      return toast('云端选择有更新，请重新确认')
    }
    const filters = { ...state.filters }
    if (!games.includes(filters.game)) filters.game = 'all'
    const user = { ...state.user, games }
    if (user.timelinePreferences.enabled) user.timelinePreferences = { ...filters, enabled: true }
    try {
      this.store.changeUser(user, { cnOnly: this.draft.cnOnly, filters })
      this.draft = null
      if (this.standalone) wx.navigateBack({ delta: 1 })
      else wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    } catch (error) { toast(error.message) }
  }
}

module.exports = { startPicker, pickerView, pickerActions }

const { register, dataset, toast } = require('../../core/page')
const { DAY, dayStart } = require('../../core/time')
const { filterOptions, normalizeFilters, timelineView } = require('../../core/timeline')

register({
  tab: 1,
  data: { filters: {}, options: [], scrollLeft: 0 },
  init() {
    this.list = { page: 1, advanced: false, expanded: false, scope: '', anchor: null, filters: {} }
  },
  show() {
    const shortcut = this.store.quickFilter
    this.store.quickFilter = null
    if (shortcut === 'saved') {
      if (this.temporary) {
        this.list = { page: 1, advanced: false, expanded: false, scope: '', anchor: null, filters: {} }
        this.temporary = false
        this.resetScroll()
      }
    } else if (shortcut) {
      this.list = {
        page: 1, advanced: false, expanded: false, scope: shortcut === 'all' ? '' : shortcut,
        anchor: null, filters: { view: 'calendar' }
      }
      // Shortcuts open a temporary window. Only explicit edits to an unscoped
      // view should replace the user's saved (possibly synced) preferences.
      this.temporary = true
      this.resetScroll()
      wx.pageScrollTo({ scrollTop: 0, duration: 0 })
    }
  },
  project(ctx) {
    const token = this.store.state.session && this.store.state.session.token
    if (this.lastToken !== undefined && token !== this.lastToken) {
      this.temporary = false
      this.list.scope = ''
      this.list.anchor = null
      this.list.page = 1
      this.list.expanded = false
    }
    this.lastToken = token
    if (!this.temporary) this.list.filters = this.store.state.filters
    const result = timelineView(ctx, this.list, this.width)
    this.list.page = result.page
    return result
  },
  resetScroll() {
    // A user swipe changes the native scroll-view without changing the last
    // bound value. Synchronize before asking WeChat to jump back to zero.
    if (this.lastLeft && !this.data.scrollLeft) this.setData({ scrollLeft: this.lastLeft })
    this.lastLeft = 0
    this.setData({ scrollLeft: 0 })
  },
  setFilters(change) {
    const filters = normalizeFilters({ ...this.data.filters, ...change }, this.store.context().games)
    this.list.filters = filters
    this.list.page = 1
    this.list.expanded = false
    this.list.anchor = null
    this.resetScroll()
    if (this.list.scope) this.redraw()
    else {
      this.temporary = false
      try { this.store.updateFilters(filters) } catch (error) { toast(error.message) }
    }
  },
  changeView(event) { this.setFilters({ view: dataset(event).view }) },
  statusTap(event) { this.setFilters({ status: dataset(event).id }) },
  search(event) { this.setFilters({ query: event.detail.value }) },
  pickFilter(event) {
    const key = dataset(event).key
    const choices = filterOptions(this.store.context().games)[key]
    const option = choices && choices[Number(event.detail.value)]
    if (option) this.setFilters({ [key]: option[0] })
  },
  switchFilter(event) { this.setFilters({ [dataset(event).key]: event.detail.value }) },
  moreFilters() {
    this.list.advanced = !this.list.advanced
    this.redraw()
  },
  reset() {
    const scoped = this.list.scope
    this.list.scope = ''
    this.list.advanced = false
    const defaults = normalizeFilters({}, this.store.context().games)
    if (scoped) {
      this.list.filters = { ...defaults, view: this.data.view }
      this.list.page = 1
      this.list.expanded = false
      this.list.anchor = null
      this.resetScroll()
      return this.redraw()
    }
    this.setFilters({ ...defaults, view: this.data.view })
  },
  expandEnded() {
    this.list.expanded = !this.list.expanded
    this.list.page = 1
    this.redraw()
  },
  turn(event) {
    this.list.page = this.data.page + Number(dataset(event).delta)
    this.redraw()
    wx.pageScrollTo({ selector: '#results', duration: 150 })
  },
  jump(event) {
    const { delta, nearest } = dataset(event)
    const value = (event.detail && event.detail.value) || nearest || this.data.anchor
    const first = Date.parse(value + 'T00:00:00+08:00')
    if (!Number.isFinite(first)) return
    this.list.anchor = delta === 'today' ? dayStart(Date.now()) - DAY : first + Number(delta || 0) * DAY
    this.list.page = 1
    this.resetScroll()
    this.redraw()
  },
  axisScroll(event) { this.lastLeft = event.detail.scrollLeft },
  nudge(event) {
    const next = Math.max(0, Math.min(this.data.pixelWidth, (this.lastLeft || 0) + Number(dataset(event).delta) * this.data.pixelWidth / 14))
    this.lastLeft = next
    this.setData({ scrollLeft: next })
  }
})

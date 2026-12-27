const { register, toast, dataset } = require('../../core/page')
const { callView, draw, favorite } = require('../../core/calls')

register({
  tab: 3,
  data: { list: 'history', rules: false, failed: '' },
  project(ctx) {
    return callView(ctx, this.store.state.calls)
  },
  draw() {
    try {
      const calls = draw(this.store.context(), this.store.state.calls)
      this.setData({ failed: '' })
      this.store.save({ ...this.store.state, calls })
    } catch (error) { toast(error.message) }
  },
  favoriteTap(event) {
    const calls = favorite(this.store.state.calls, dataset(event).key)
    try { this.store.save({ ...this.store.state, calls }) } catch (error) { toast(error.message) }
  },
  selectList(event) { this.setData({ list: dataset(event).key }) },
  toggleRules() { this.setData({ rules: !this.data.rules }) },
  imageFailed(event) { this.setData({ failed: dataset(event).url }) }
})

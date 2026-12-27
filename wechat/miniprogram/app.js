const { Store } = require('./core/store')
const { refreshMs } = require('./config')

App({
  onLaunch() {
    this.store = new Store(wx)
    if (wx.onNetworkStatusChange) wx.onNetworkStatusChange(({ isConnected }) => {
      if (!isConnected || !this.foreground) return
      if (this.store.failures.length) this.store.refresh(true)
      if (this.store.account.problem || this.store.state.pending) this.store.account.sync()
    })
  },
  onShow() {
    this.foreground = true
    const refresh = () => {
      this.store.refresh()
      this.store.account.sync()
    }
    refresh()
    clearInterval(this.interval)
    this.interval = setInterval(refresh, refreshMs)
  },
  onHide() {
    this.foreground = false
    clearInterval(this.interval)
    if (this.store.state.pending) this.store.account.sync()
  }
})

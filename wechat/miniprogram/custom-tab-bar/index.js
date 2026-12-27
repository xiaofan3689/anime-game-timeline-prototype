Component({
  data: {
    selected: 0,
    tabs: [
      { page: 'today', label: '今日', full: '今日动态' },
      { page: 'timeline', label: '时间线', full: '活动时间线' },
      { page: 'versions', label: '版本', full: '版本与兑换码' },
      { page: 'calls', label: '来电', full: '角色来电' },
      { page: 'me', label: '我的', full: '个人中心' }
    ]
  },
  lifetimes: {
    attached() {
      const current = getCurrentPages().slice(-1)[0]
      const index = this.data.tabs.findIndex(tab => current && current.route === 'pages/' + tab.page + '/index')
      if (index >= 0) this.setData({ selected: index })
    }
  },
  methods: {
    select(event) {
      const index = Number(event.currentTarget.dataset.index)
      if (index === this.data.selected) {
        wx.pageScrollTo({ scrollTop: 0, duration: 180 })
        return
      }
      if (this.data.tabs[index].page === 'timeline') getApp().store.quickFilter = 'saved'
      wx.switchTab({ url: '/pages/' + this.data.tabs[index].page + '/index' })
    }
  }
})

const { register, dataset } = require('../../core/page')
const { request, feedbackId } = require('../../core/service')

register({
  data: {
    labels: ['现有功能使用', '未有功能需求', '优化建议', '其他'],
    category: 0, email: '', description: '', working: false, problem: '', sent: false
  },
  init() {
    const session = this.store.state.session
    if (session) this.setData({ email: session.email })
  },
  project() { return {} },
  edit(event) {
    const key = dataset(event).key
    const value = key === 'category' ? Number(event.detail.value) : event.detail.value
    if (this.data[key] !== value) this.id = null
    this.setData({ [key]: value, problem: '' })
  },
  async submit() {
    if (this.data.working || this.data.sent) return
    const category = this.data.labels[this.data.category]
    const email = this.data.email.trim()
    const description = this.data.description.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !description) {
      this.setData({ problem: '请填写有效的联系邮箱和反馈内容。' })
      return
    }
    this.setData({ working: true, problem: '' })
    try {
      if (!this.id) this.id = await feedbackId(wx)
      const result = await request(wx, '/api/feedback', { id: this.id, category, email, description })
      if (!result.ok) throw Error('尚未确认保存，请重试')
      if (!this.unloaded) this.setData({ sent: true })
    } catch (error) {
      if (!this.unloaded) this.setData({ problem: error.message })
    } finally { if (!this.unloaded) this.setData({ working: false }) }
  },
  back() { wx.navigateBack({ delta: 1 }) }
})

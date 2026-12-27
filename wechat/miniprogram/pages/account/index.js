const { register, dataset, toast } = require('../../core/page')
const { ruleView, changeRules, hours, statusOf } = require('../../core/preferences')

function confirm(title, content, confirmText) {
  return new Promise(resolve => wx.showModal({
    title, content, confirmText, success: result => resolve(result.confirm), fail: () => resolve(false)
  }))
}

register({
  data: { email: '', code: '', seconds: 0, working: false, error: '', expanded: '' },
  show() {
    const pending = this.store.account.verification
    if (pending) this.setData({ email: pending.email })
    this.countdown()
  },
  hide() { clearTimeout(this.countTimer) },
  countdown() {
    clearTimeout(this.countTimer)
    const pending = this.store.account.verification
    const seconds = pending ? Math.max(0, Math.ceil((pending.sentAt + 60000 - Date.now()) / 1000)) : 0
    this.setData({ seconds })
    if (seconds > 0) this.countTimer = setTimeout(() => this.countdown(), 1000)
  },
  project(ctx) {
    const { session, unified, pending } = this.store.state
    const { busy, conflict, problem } = this.store.account
    const prefs = ctx.account.reminderPreferences
    const workingSet = unified ? ctx.games : ctx.games.filter(game => game.id === this.data.expanded)
    return {
      linked: !!session, active: !!session && session.active, accountName: session ? session.email : '',
      pending, busy, conflict: !!conflict, problem: !!problem, status: statusOf(this.store),
      syncTimeline: !!ctx.account.timelinePreferences.enabled, unified,
      rules: workingSet.length ? ruleView(prefs, workingSet) : null,
      gameRows: ctx.games.map(game => ({ id: game.id, name: game.name, enabled: (prefs[game.id] || {}).enabled !== false }))
    }
  },
  emailInput(event) { this.setData({ email: event.detail.value, error: '' }) },
  codeInput(event) { this.setData({ code: event.detail.value, error: '' }) },
  async run(work) {
    if (this.data.working || this.store.account.busy) return
    this.setData({ working: true, error: '' })
    try { await work() }
    catch (error) { if (!this.unloaded) this.setData({ error: error.message }) }
    finally { if (!this.unloaded) this.setData({ working: false }) }
  },
  sendCode() {
    if (this.data.seconds) return
    const email = this.data.email.trim().toLowerCase()
    return this.run(async () => {
      await this.store.account.sendCode(email)
      if (!this.visible) return
      this.countdown()
      toast('验证码已发送，10 分钟内有效')
    })
  },
  login() {
    const email = this.data.email.trim().toLowerCase()
    return this.run(async () => {
      const restored = await this.store.account.confirm(email, this.data.code.trim())
      if (this.unloaded) return
      this.setData({ email: '', code: '', expanded: '' })
      if (!this.visible) return
      this.countdown()
      toast(restored ? '已载入网站账号进度' : '已创建账号并保存本机进度')
    })
  },
  sync() { return this.run(() => this.store.account.sync()) },
  async stop() {
    if (!await confirm('停止邮件提醒', '该账号在所有设备上的邮件提醒和进度同步都会暂停。重新验证邮箱后可启用。', '停止提醒')) return
    return this.run(() => this.store.account.stop())
  },
  async logout() {
    const text = this.store.state.pending ? '本机还有更改未同步。退出会放弃这些更改，恢复登录前的本机进度。' :
      '将恢复登录前的本机进度。已开启的邮件提醒仍会按网站设置发送。'
    if (!await confirm('退出当前账号', text, '退出')) return
    return this.run(() => {
      this.store.account.logout()
      this.setData({ expanded: '', email: '', code: '' })
    })
  },
  async conflictChoice(event) {
    const local = dataset(event).use === 'local'
    const text = local ? '以本机游戏、关注、完成和设置更新云端，合并两端的签到记录。' :
      '以网站的游戏、关注、完成和设置替换本机进度，合并两端的签到记录。'
    if (await confirm('确认同步方式', text, '确认同步')) {
      return this.run(() => this.store.account.resolveConflict(local))
    }
  },
  timelineSwitch(event) {
    const state = this.store.state
    const timelinePreferences = event.detail.value ? { ...state.filters, enabled: true } : {}
    try { this.store.changeUser({ ...state.user, timelinePreferences }) } catch (error) { toast(error.message) }
  },
  unifiedSwitch(event) {
    this.setData({ expanded: '' })
    try { this.store.save({ ...this.store.state, unified: event.detail.value }) } catch (error) { toast(error.message) }
  },
  toggleRule(event) {
    const id = dataset(event).id
    this.setData({ expanded: this.data.expanded === id ? '' : id })
    this.redraw()
  },
  changeRule(event) {
    const ctx = this.store.context()
    const targets = this.store.state.unified ? ctx.games : ctx.games.filter(game => game.id === this.data.expanded)
    const path = dataset(event).key
    const value = path === 'hours' ? hours[Number(event.detail.value)] : event.detail.value
    const prefs = changeRules(ctx.account.reminderPreferences, targets, path, value)
    try { this.store.changeUser({ ...ctx.account, reminderPreferences: prefs }) } catch (error) { toast(error.message) }
  }
})

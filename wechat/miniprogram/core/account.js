const { request, secureBytes, hex } = require('./service')
const { profile, isForeign } = require('./model')

function mergeDates(local, remote) {
  const result = { ...remote }
  for (const [id, days] of Object.entries(local)) {
    result[id] = [...new Set([...(remote[id] || []), ...days])].sort().slice(-366)
  }
  return result
}

function restoredState(store, remote, session) {
  const user = profile(remote)
  const games = store.data.feed.games.filter(game => user.games.includes(game.id))
  return {
    ...store.state, session, user, pending: false,
    filters: user.timelinePreferences.enabled ? { ...user.timelinePreferences } :
      (remote.restored ? {} : store.state.filters),
    cnOnly: store.state.cnOnly && !games.some(isForeign)
  }
}

class Account {
  constructor(store) {
    this.store = store
    this.busy = false
    this.problem = ''
    this.conflict = null
    this.verification = null
    this.timer = null
  }

  post(action, token, body) {
    return request(this.store.platform, '/api/email-reminders', { ...body, action, token })
  }

  async sendCode(email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('请填写有效的邮箱')
    const token = hex(await secureBytes(this.store.platform, 32))
    const result = await this.post('request-code', token, { email })
    if (!result.ok) throw Error('未能确认验证码已发送，请重试')
    this.verification = { token, email, sentAt: Date.now() }
  }

  async confirm(email, code) {
    const challenge = this.verification
    if (!challenge || challenge.email !== email) throw Error('请先为当前邮箱获取验证码')
    if (!/^\d{6}$/.test(code)) throw Error('请输入 6 位验证码')
    if (this.store.state.session) throw Error('已有账号登录，请先退出')
    const before = this.store.state
    const response = await this.post('confirm', challenge.token, { code, ...before.user })
    if (this.verification !== challenge || this.store.state.session) throw Error('邮箱验证已更新，请检查当前账号')
    if (!response.ok || !Number.isInteger(response.revision)) throw Error('验证结果无效，请重试')
    const session = { email, token: challenge.token, active: true, revision: response.revision }
    const next = restoredState(this.store, response, session)
    const guest = this.store.state
    next.guest = { user: guest.user, cnOnly: guest.cnOnly, filters: guest.filters, unified: guest.unified }
    if (!response.restored && before.user !== guest.user) {
      next.user = guest.user
      next.pending = true
    }
    this.store.save(next)
    this.problem = ''
    this.conflict = null
    this.verification = null
    if (next.pending) this.schedule()
    return response.restored
  }

  schedule() {
    clearTimeout(this.timer)
    if (this.store.state.session && this.store.state.session.active && !this.conflict) {
      this.timer = setTimeout(() => this.sync(), 1000)
    }
  }

  async sync() {
    const store = this.store
    const { session, user, pending } = store.state
    if (!session || this.busy || this.conflict) return
    this.busy = true
    this.problem = ''
    store.emit()
    let again = false
    try {
      const pushing = pending && session.active
      let result
      if (pushing) {
        try {
          result = await this.post('sync', session.token, { ...user, revision: session.revision })
        } catch (error) {
          // A separate device can stop the account before this write. Read
          // the new status without dropping edits waiting on this device.
          if (error.status !== 409 || error.remote) throw error
          const remote = await this.post('get', session.token)
          if (store.state.session !== session) return
          if (remote.active || !Number.isInteger(remote.revision)) throw error
          store.save({ ...store.state, session: { ...session, active: false, revision: remote.revision } })
          return
        }
      } else result = await this.post('get', session.token)
      if (store.state.session !== session) return
      if (!Number.isInteger(result.revision)) throw Error('账号状态已失效，请退出后重新验证')
      const updated = { ...session, revision: result.revision }
      if (pushing) {
        again = user !== store.state.user
        store.save({ ...store.state, session: updated, pending: again })
      } else {
        updated.active = !!result.active
        if (store.state.pending && !updated.active) {
          if (session.active) store.save({ ...store.state, session: { ...session, active: false } })
        } else if (store.state.pending && result.revision !== session.revision) {
          this.conflict = result
        } else if (store.state.pending) {
          again = updated.active
          store.save({ ...store.state, session: updated })
        } else if (updated.revision !== session.revision || updated.active !== session.active) {
          store.save(restoredState(store, result, updated))
        }
      }
    } catch (error) {
      if (store.state.session !== session) return
      if (error.remote && Number.isInteger(error.remote.revision)) this.conflict = error.remote
      else this.problem = error.message
    } finally {
      this.busy = false
      store.emit()
      if (again) this.schedule()
    }
  }

  resolveConflict(useLocal) {
    const remote = this.conflict
    if (!remote) return
    const { state } = this.store
    const session = { ...state.session, active: !!remote.active, revision: remote.revision }
    const next = restoredState(this.store, remote, session)
    const checkins = mergeDates(state.user.checkins, next.user.checkins)
    const keep = useLocal ? state : next
    const pending = useLocal || JSON.stringify(checkins) !== JSON.stringify(next.user.checkins)
    this.store.save({ ...keep, user: { ...keep.user, checkins }, session, pending })
    this.conflict = null
    this.store.emit()
    if (pending) this.schedule()
  }

  async stop() {
    const session = this.store.state.session
    if (!session || this.busy) return
    if (this.store.state.pending || this.conflict) throw Error('请先同步本机更改后再停止提醒')
    this.busy = true
    this.store.emit()
    try {
      const result = await this.post('stop', session.token)
      if (!result.ok) throw Error('未能确认停止，请刷新账号状态')
      if (session === this.store.state.session) {
        this.problem = ''
        this.store.save({ ...this.store.state, session: { ...session, active: false, revision: session.revision + 1 } })
      }
    } finally {
      this.busy = false
      this.store.emit()
    }
  }

  logout() {
    const { state } = this.store
    this.store.save({ ...state, ...state.guest, guest: null, session: null, pending: false })
    clearTimeout(this.timer)
    this.problem = ''
    this.verification = null
    this.conflict = null
    this.store.emit()
  }
}

module.exports = { Account, mergeDates }

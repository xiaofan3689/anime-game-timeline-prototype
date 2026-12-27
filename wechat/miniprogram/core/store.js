const { refreshMs } = require('../config')
const { contentAtLaunch, refreshContent } = require('./service')
const { record, profile, context, updateEvent } = require('./model')
const { Account } = require('./account')
const { savedCalls } = require('./calls')

const KEY = 'timeline.person.v1'

function readState(platform) {
  let saved = {}
  try { saved = record(platform.getStorageSync(KEY)) } catch (_) { /* Local mode without saved settings. */ }
  const session = saved.session
  const linked = session && typeof session.email === 'string' && typeof session.active === 'boolean' &&
    /^[a-f0-9]{64}$/.test(session.token) && Number.isInteger(session.revision)
  const guest = record(saved.guest)
  return {
    user: profile(saved.user), filters: record(saved.filters), calls: savedCalls(record(saved.calls)),
    cnOnly: !!saved.cnOnly, unified: !!saved.unified, cover: record(saved.cover),
    session: linked ? session : null, pending: !!linked && !!saved.pending,
    guest: linked ? { user: profile(guest.user), filters: record(guest.filters), cnOnly: !!guest.cnOnly, unified: !!guest.unified } : null
  }
}

class Store {
  constructor(platform) {
    this.platform = platform
    this.state = readState(platform)
    const { data, source } = contentAtLaunch(platform)
    this.data = data
    this.source = source
    this.warning = ''
    this.failures = []
    this.listeners = new Set()
    this.account = new Account(this)
    this.lastAttempt = 0
    this.loading = null
    this.quickFilter = null
    this.versionSection = ''
  }

  subscribe(handler) {
    this.listeners.add(handler)
    return () => this.listeners.delete(handler)
  }

  emit() {
    for (const listener of this.listeners) listener()
  }

  context(now) {
    return context(this.data, this.state.user, now)
  }

  save(next) {
    try { this.platform.setStorageSync(KEY, next) }
    catch (_) { throw Error('本机空间不足，未能保存，请清理缓存后重试') }
    this.state = next
    this.emit()
  }

  changeUser(user, local = {}) {
    const pending = this.state.session ? true : false
    this.save({ ...this.state, ...local, user, pending })
    if (pending) this.account.schedule()
  }

  updateFilters(filters) {
    if (this.state.user.timelinePreferences.enabled) {
      this.changeUser({ ...this.state.user, timelinePreferences: { ...filters, enabled: true } }, { filters })
    } else {
      this.save({ ...this.state, filters })
    }
  }

  act(id, action, now = Date.now()) {
    const event = this.data.feed.events.find(item => item.id === id)
    if (!event) throw Error('该活动数据已更新，请重新选择')
    const user = updateEvent(this.state.user, event, action, now)
    if (user !== this.state.user) this.changeUser(user)
  }

  refresh(force = false) {
    if (this.loading) return this.loading
    if (!force && Date.now() - this.lastAttempt < refreshMs) return Promise.resolve()
    this.lastAttempt = Date.now()
    this.loading = refreshContent(this.platform, this.data).then(({ data, failures, cached }) => {
      this.data = data
      this.failures = failures
      const error = failures.find(item => item.key === 'feed')
      if (!error) this.source = '主站'
      else if (this.source === '主站') this.source = '上次同步'
      this.warning = error ? error.reason : failures.length ? '部分资料未能刷新，已沿用本机记录' : ''
      if (!cached) this.warning = '本次数据未能缓存，请检查本机空间'
    }).finally(() => {
      this.loading = null
      this.emit()
    })
    this.emit()
    return this.loading
  }
}

module.exports = { Store }

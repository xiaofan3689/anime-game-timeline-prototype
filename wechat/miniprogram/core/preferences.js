const hours = [6, 12, 24, 48, 72, 168]
const labels = ['6 小时前', '12 小时前', '1 天前', '2 天前', '3 天前', '7 天前']
const switches = [
  ['enabled', '启用提醒', true],
  ['channels.email', '邮件通知', true],
  ['types.start', '活动开始前 1 小时', false],
  ['types.end', '活动即将结束', true],
  ['types.codes', '兑换码到期前 24 小时', false],
  ['types.stream', '前瞻直播前 1 小时', false],
  ['types.update', '版本更新前 24 小时', false]
]

function readPreference(pref, path, fallback) {
  const [group, key] = path.split('.')
  const value = key ? (pref[group] || {})[key] : pref[group]
  return typeof value === 'boolean' ? value : fallback
}

function ruleView(prefs, games) {
  const values = games.map(game => prefs[game.id] || {})
  const controls = switches.map(([key, title, fallback]) => {
    const states = values.map(value => readPreference(value, key, fallback))
    const mixed = states.some(value => value !== states[0])
    return { key, title, mixed, checked: !mixed && states[0] }
  })
  const times = values.map(item => hours.includes(Number(item.hours)) ? Number(item.hours) : 48)
  const index = hours.indexOf(times[0])
  return {
    controls, labels, index,
    label: times.some(n => n !== times[0]) ? '设置不一' : labels[index]
  }
}

function changeRules(prefs, games, path, value) {
  const next = { ...prefs }
  const [group, key] = path.split('.')
  if (path === 'hours' ? !hours.includes(value) : !switches.some(item => item[0] === path)) return prefs
  for (const game of games) {
    const rule = { enabled: true, hours: 48, ...prefs[game.id] }
    if (key) rule[group] = { ...rule[group], [key]: value }
    else rule[group] = value
    next[game.id] = rule
  }
  return next
}

function statusOf(store) {
  const { session, pending } = store.state
  const { busy, conflict, problem } = store.account
  if (!session) return '进度保存在本机'
  if (busy) return '同步中'
  if (conflict) return '其他设备有更新，请选择保留的进度'
  if (problem) return problem
  if (!session.active) return '邮件提醒和同步已停止'
  return pending ? '本机更改待同步' : '已连接网站账号'
}

module.exports = { ruleView, changeRules, hours, statusOf }

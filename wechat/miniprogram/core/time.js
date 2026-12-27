const { localDateKey } = require('../shared/daily-assistant')

const DAY = 86400000
const HOUR = 3600000
const pad = n => String(n).padStart(2, '0')
const dayKey = ms => localDateKey(new Date(ms))
const dayStart = ms => Math.floor((ms + 8 * HOUR) / DAY) * DAY - 8 * HOUR
const weekdays = ['日', '一', '二', '三', '四', '五', '六']

function timestamp(value) {
  if (typeof value === 'number') return value
  return typeof value === 'string' && value.trim() ? Date.parse(value) : NaN
}

function format(value, year = false) {
  const ms = timestamp(value)
  if (!Number.isFinite(ms)) return '时间待核对'
  const date = new Date(ms + 8 * HOUR)
  const prefix = year ? date.getUTCFullYear() + '/' : ''
  return prefix + pad(date.getUTCMonth() + 1) + '/' + pad(date.getUTCDate()) +
    ' ' + pad(date.getUTCHours()) + ':' + pad(date.getUTCMinutes())
}

function calendarDate(ms) {
  const date = new Date(ms + 8 * HOUR)
  return {
    key: dayKey(ms),
    date: (date.getUTCMonth() + 1) + '月' + date.getUTCDate() + '日',
    weekday: '周' + weekdays[date.getUTCDay()]
  }
}

function remaining(distance) {
  const minutes = Math.ceil(distance / 60000)
  if (minutes <= 0) return '已结束'
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return Math.floor(hours / 24) + '天' + (hours % 24 ? hours % 24 + '小时' : '')
  if (hours) return hours + '小时' + (minutes % 60 ? minutes % 60 + '分' : '')
  return minutes + '分钟'
}

// Counts normally refresh each minute. Some upstream times end in :59 or
// have other second-level deadlines. Wake sooner at those transitions.
function nextTick(ctx, detailId) {
  const { now, games, events } = ctx
  let next = now + 60000 - now % 60000
  function consider(value) {
    const at = timestamp(value)
    if (at > now && at < next) next = at
  }
  function activity(event) {
    consider(event.startAt)
    consider(event.endAt)
  }
  events.forEach(activity)
  if (detailId) {
    const detail = ctx.data.feed.events.find(item => item.id === detailId)
    if (detail) activity(detail)
  }
  for (const game of games) {
    consider(game.previewAt)
    consider(game.preDownloadAt)
    consider(game.nextVersionAt)
    consider(game.codesExpireAt)
    const groups = Array.isArray(game.codeGroups) ? game.codeGroups : game.previewCodeGroups
    if (Array.isArray(groups)) groups.forEach(group => consider(group && group.expiresAt))
  }
  return next - now + 10
}

module.exports = { DAY, HOUR, dayKey, dayStart, timestamp, format, calendarDate, remaining, nextTick }

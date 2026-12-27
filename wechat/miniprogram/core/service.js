const { site, timeout } = require('../config')
const { cleanFeed, ids, isRecord, record } = require('./model')
const { verifiedCharacters } = require('../shared/daily-intel-dossier')
const bundled = require('../shared/snapshot')

const CACHE = 'timeline.content.v1'
const endpoints = {
  feed: 'events', order: 'game-picker-order', quotes: 'character-quotes', links: 'game-links', filings: 'beian'
}

function request(platform, path, body) {
  return new Promise((resolve, reject) => {
    platform.request({
      url: site + path, method: body === undefined ? 'GET' : 'POST',
      data: body, timeout, dataType: 'json',
      header: { 'content-type': 'application/json', 'Cache-Control': 'no-cache' },
      success({ statusCode, data }) {
        if (statusCode >= 200 && statusCode < 300 && data && typeof data === 'object') return resolve(data)
        const message = statusCode === 403 && data && data.error === '来源无效'
          ? '服务端尚未启用此小程序，请联系站点管理员。'
          : (data && data.error) || '服务暂不可用，请稍后重试'
        const error = Error(message)
        error.status = statusCode
        if (data && data.conflict) error.remote = data
        reject(error)
      },
      fail() { reject(Error('连接主站失败，请检查网络后重试')) }
    })
  })
}

function secureBytes(platform, length) {
  return new Promise((resolve, reject) => {
    const fail = () => reject(Error('当前微信版本暂不支持安全验证，请更新微信后重试'))
    if (typeof platform.getRandomValues !== 'function') return fail()
    platform.getRandomValues({
      length, fail,
      success({ randomValues }) {
        const bytes = new Uint8Array(randomValues)
        if (bytes.length !== length) return fail()
        resolve(bytes)
      }
    })
  })
}

const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')

async function feedbackId(platform) {
  const bytes = await secureBytes(platform, 16)
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const id = hex(bytes)
  return [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join('-')
}

function contentAtLaunch(platform) {
  try {
    const cached = platform.getStorageSync(CACHE)
    if (cached && Date.parse(cached.feed.generatedAt) >= Date.parse(bundled.feed.generatedAt)) {
      const data = { ...bundled, feed: cleanFeed(cached.feed) }
      for (const key of Object.keys(endpoints)) {
        if (key === 'feed') continue
        try { data[key] = normalize(key, key === 'order' ? { order: cached[key] } : cached[key]) }
        catch (_) { /* Keep this section of the bundled snapshot. */ }
      }
      return { data, source: '本机缓存' }
    }
  } catch (_) { /* A damaged or unavailable cache can be replaced on the next refresh. */ }
  return { data: { ...bundled, feed: cleanFeed(bundled.feed) }, source: '随包快照' }
}

function normalize(key, value) {
  if (key === 'feed') return cleanFeed(value)
  value = record(value)
  if (key === 'order' && Array.isArray(value.order)) {
    const order = ids(value.order)
    if (order.length || !value.order.length) return order
  }
  if (key === 'quotes' && Array.isArray(value.characters)) {
    const games = ids(value.characters.map(item => item && item.gameId))
    const characters = verifiedCharacters(value, games).filter(card => !card.rank || ['S', 'A', 'B', 'C'].includes(card.rank))
    if (characters.length || !value.characters.length) return { ...value, characters }
  }
  if (key === 'links' && isRecord(value.games)) {
    const entries = Object.entries(value.games)
    const games = entries.filter(([, entry]) => isRecord(entry))
    if (games.length || !entries.length) return { games: Object.fromEntries(games), aliases: record(value.aliases) }
  }
  if (key === 'filings' && (isRecord(value.icp) || isRecord(value.police) ||
    typeof value.text === 'string' || Array.isArray(value.custom))) return value
  throw Error('数据格式无效')
}

async function refreshContent(platform, current) {
  const data = { ...current }
  const failures = []
  // Keep the feed and game list first and reuse those connections for the
  // smaller catalogs. Leave room for user actions on constrained networks.
  const queue = Object.entries(endpoints)
  const started = Date.now()
  async function loadNext() {
    while (queue.length) {
      const [key, file] = queue.shift()
      try {
        if (Date.now() - started >= timeout) throw Error('更新超时，请重试')
        const result = normalize(key, await request(platform, '/data/' + file + '.json'))
        if (key === 'feed' && Date.parse(result.generatedAt) < Date.parse(current.feed.generatedAt)) {
          throw Error('主站数据早于本机记录')
        }
        data[key] = result
      } catch (error) {
        failures.push({ key, reason: error.message })
      }
    }
  }
  await Promise.all([loadNext(), loadNext()])
  let cached = true
  if (failures.length < Object.keys(endpoints).length) {
    try { platform.setStorageSync(CACHE, data) } catch (_) { cached = false }
  }
  return { data, failures, cached }
}

module.exports = { request, secureBytes, hex, feedbackId, contentAtLaunch, refreshContent }

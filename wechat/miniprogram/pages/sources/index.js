const { register, dataset } = require('../../core/page')
const { publicUrl, orderGames } = require('../../core/model')
const { format } = require('../../core/time')
const resolveHealth = require('../../shared/data-health')

const statuses = { healthy: '数据正常', 'sync-error': '同步异常', review: '待核对', manual: '人工维护' }
const sites = { cn: '国服官网', global: '国际服官网', jp: '日服官网', kr: '韩服官网', bilibili: '哔哩哔哩', x: 'X' }

function destinations(game, links) {
  const id = (links.aliases || {})[game.id] || game.id
  const site = links.games[id] || {}
  const seen = new Set()
  const items = []
  for (const [platform, label] of Object.entries({ ...sites, official: '游戏官网' })) {
    const url = publicUrl(platform === 'official' ? game.officialUrl : site[platform])
    if (!url || seen.has(url)) continue
    seen.add(url)
    items.push({ label, url })
  }
  return items
}

register({
  data: { all: false, expanded: '' },
  project(ctx) {
    const { feed, links, order, quotes } = ctx.data
    const list = ctx.games.length && !this.data.all ? ctx.games : orderGames(feed.games, order)
    const rows = list.map(game => {
      const result = resolveHealth({ game, events: feed.events, sources: feed.sources, now: ctx.now })
      const row = { id: game.id, name: game.name, status: statuses[result.status], issue: result.status === 'sync-error' }
      if (this.data.expanded === game.id) {
        row.explanation = result.explanation
        row.links = destinations(game, links)
        row.sources = result.sources.map((item, index) => ({
          index, url: publicUrl(item.url),
          title: item.name || item.sourceName || publicUrl(item.url).split('/')[2] || '上游数据',
          fetched: format(item.fetchedAt, true), updated: format(item.upstreamUpdatedAt, true)
        }))
      }
      return row
    })
    return { rows, generated: format(feed.generatedAt, true), quotesUpdated: quotes.updatedAt || '未提供' }
  },
  scope(event) {
    this.setData({ all: event.detail.value })
    this.redraw()
  },
  expand(event) {
    const id = dataset(event).id
    this.setData({ expanded: this.data.expanded === id ? '' : id })
    this.redraw()
  }
})

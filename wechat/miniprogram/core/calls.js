const { chooseCharacter, chooseQuote, characterQuotes, quoteIdentity, verifiedCharacters } = require('../shared/daily-intel-dossier')
const { dayKey, format } = require('./time')
const { publicUrl } = require('./model')
const limit = 3

function savedCalls(value) {
  const valid = ref => ref && typeof ref.key === 'string' && typeof ref.line === 'string' && Number.isFinite(ref.at)
  const list = (items, size) => Array.isArray(items) ? items.filter(valid).slice(0, size) : []
  return {
    date: value.date, current: valid(value.current) ? value.current : null,
    used: Number.isInteger(value.used) ? Math.min(limit, Math.max(0, value.used)) : 0,
    history: list(value.history, 30), favorites: list(value.favorites, 100)
  }
}

function eligible(ctx) {
  return verifiedCharacters(ctx.data.quotes, ctx.games.map(game => game.id))
}

function reference(card, line, now) {
  return {
    key: card.gameId + ':' + card.id, line: quoteIdentity(line), at: now
  }
}

function lookup(ref, ctx, pool) {
  if (!ref) return null
  const card = pool.find(item => item.gameId + ':' + item.id === ref.key)
  if (!card) return null
  const line = characterQuotes(card).find(item => quoteIdentity(item) === ref.line)
  if (!line) return null
  const game = ctx.gameMap.get(card.gameId)
  return {
    key: ref.key, name: card.name, game: game ? game.name : card.gameId, rank: card.rank || 'C',
    quote: line.quote.trim(), type: line.quoteType, source: line.sourceName, sourceUrl: publicUrl(line.sourceUrl),
    image: publicUrl(card.imageUrl), artSource: publicUrl(card.artSource), date: format(ref.at, true)
  }
}

function callView(ctx, saved) {
  const pool = eligible(ctx)
  const today = saved.date === dayKey(ctx.now)
  const all = verifiedCharacters(ctx.data.quotes, [...ctx.gameMap.keys()])
  const favoriteKeys = new Set((saved.favorites || []).map(item => item.key))
  const entries = list => (list || []).map(item => lookup(item, ctx, all)).filter(Boolean)
  const current = today ? lookup(saved.current, ctx, pool) : null
  return {
    poolSize: pool.length, quota: limit - (today ? saved.used || 0 : 0),
    current, favorite: !!current && favoriteKeys.has(current.key),
    history: entries(saved.history), favorites: entries(saved.favorites),
    availableGames: [...new Set(all.map(card => ctx.gameMap.get(card.gameId).name))].join('、')
  }
}

function draw(ctx, saved, random = Math.random) {
  const date = dayKey(ctx.now)
  const used = saved.date === date ? saved.used || 0 : 0
  if (used >= limit) throw Error('今日次数已用完')
  const card = chooseCharacter(eligible(ctx), random)
  if (!card) throw Error('所选游戏暂无可用角色')
  const line = chooseQuote(card, random)
  if (!line) throw Error('该角色暂无已核实的台词')
  const current = reference(card, line, ctx.now)
  const history = [current, ...(saved.history || []).filter(item => item.key !== current.key)].slice(0, 30)
  return { ...saved, current, date, used: used + 1, history }
}

function favorite(saved, key) {
  const favorites = saved.favorites || []
  const next = favorites.filter(item => item.key !== key)
  if (next.length === favorites.length && saved.current && saved.current.key === key) next.unshift(saved.current)
  return { ...saved, favorites: next.slice(0, 100) }
}

module.exports = { savedCalls, callView, draw, favorite }

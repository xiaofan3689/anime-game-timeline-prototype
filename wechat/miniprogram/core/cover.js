const { dayStart, DAY } = require('./time')
const { publicUrl } = require('./model')

const original = '/images/cover.jpg'
const defaultCover = { id: 'default', name: '默认插画', image: original }
const solid = { id: 'none', name: '纯色', image: '' }

function coverOptions(ctx) {
  const games = ctx.games.map(game => ({
    id: 'game:' + game.id, name: game.name, image: publicUrl(game.bannerUrl)
  })).filter(item => item.image)
  const options = [defaultCover, solid]
  if (games.length) {
    // Change once per Beijing day, with no background polling for artwork.
    const today = games[Math.floor(dayStart(ctx.now) / DAY) % games.length]
    options.push({ ...today, id: 'daily', name: '每天换一款已选游戏' }, ...games)
  }
  return options
}

function coverView(ctx, saved, failed) {
  const options = coverOptions(ctx)
  const index = Math.max(0, options.findIndex(item => item.id === saved.id))
  const chosen = options[index]
  const strength = Number.isFinite(saved.strength) ? Math.min(100, Math.max(10, saved.strength)) : 100
  const unavailable = !!chosen.image && chosen.image === failed
  return {
    index, names: options.map(item => item.name), name: chosen.name, strength,
    opacity: strength / 100, image: unavailable ? original : chosen.image, unavailable
  }
}

module.exports = { coverView, coverOptions }

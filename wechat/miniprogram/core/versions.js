const { DAY, HOUR, dayStart, format, timestamp } = require('./time')
const { publicUrl, codeGroups, completed, eventView, currentDownloadAt } = require('./model')

function versionEntry(game, now) {
  const update = timestamp(game.nextVersionAt)
  const download = currentDownloadAt(game, now)
  const preview = timestamp(game.previewAt)
  const today = dayStart(now)
  const sameDay = update >= today && update < today + DAY
  const lines = []
  const recap = publicUrl(game.previewRecapUrl)
  if (preview >= today && now < dayStart(preview) + 22 * HOUR && !recap && !sameDay) {
    lines.push({ name: '前瞻直播', at: preview })
  }
  if (Number.isFinite(download) && (download >= today || update > now) && (!Number.isFinite(update) || download <= update)) {
    lines.push({ name: download > now ? '开启预下载' : '已开启预下载', at: download })
  }
  if (update >= today) {
    const name = game.nextVersionEstimated ? (sameDay ? '预计今日更新' : '预计更新') :
      (sameDay ? '今日版本更新' : '版本更新')
    lines.push({ name, at: update })
  }
  // Old preview art/recaps belong to their own version cycle, even when codes
  // have a longer lifetime or a new update is already estimated.
  const cycleEnded = [game.updateReferenceAt, game.versionNoticeAt, game.nextVersionAt]
    .map(timestamp).some(at => Number.isFinite(preview) && at >= dayStart(preview) && at < today)
  const recapLink = !cycleEnded && preview <= now ? recap : ''
  if (!lines.length && !recapLink) return null
  return {
    id: game.id, name: game.name, sameDay, version: [game.version, game.versionName].filter(Boolean).join(' · '),
    image: publicUrl(!cycleEnded && game.previewBannerUrl || game.bannerUrl),
    recap: recapLink, official: publicUrl(game.officialUrl),
    live: lines.some(item => item.name === '前瞻直播') ? publicUrl(game.previewUrl) : '',
    times: lines.sort((a, b) => a.at - b.at).map(item => ({ name: item.name, date: format(item.at, true) }))
  }
}

function versionData(ctx, days) {
  const versions = []
  const groups = []
  let hasCodes = false
  const cutoff = days < 0 ? Infinity : dayStart(ctx.now) + (days + 1) * DAY
  for (const game of ctx.games) {
    const version = versionEntry(game, ctx.now)
    if (version) versions.push(version)
    for (const group of codeGroups(game, ctx.now)) {
      hasCodes = true
      if (group.at < cutoff) groups.push({ ...group, urgent: group.at - ctx.now <= DAY })
    }
  }
  const featured = ctx.events.filter(event => event.featured && timestamp(event.endAt) > ctx.now && !completed(event, ctx.account))
    .sort((a, b) => timestamp(a.endAt) - timestamp(b.endAt)).map(event => eventView(event, ctx))
  return {
    hasCodes, versions: versions.sort((a, b) => Number(b.sameDay) - Number(a.sameDay)),
    groups: groups.sort((a, b) => a.at - b.at), featured
  }
}

module.exports = { versionEntry, versionData }

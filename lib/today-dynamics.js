function dateKey(value, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = Object.fromEntries(parts.map(item => [item.type, item.value]));
  return `${part.year}-${part.month}-${part.day}`;
}

function shiftDate(key, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '')) return null;
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function collect(feed, selected, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now ?? Date.now());
  const zone = options.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const today = dateKey(now, zone);
  const games = new Map((feed?.games || []).map(game => [game.id, game]));
  const chosen = selected instanceof Set ? selected : new Set(selected || []);
  const relevantGames = [...games.values()].filter(game => chosen.has(game.id));
  const events = (feed?.events || []).filter(event => chosen.has(event.gameId) && !event.hidden && !event.disabled);
  const valid = value => Number.isFinite(Date.parse(value));
  const dateEvents = field => events.filter(event => valid(event[field]) && dateKey(event[field], zone) === today).sort((a, b) => Date.parse(a[field]) - Date.parse(b[field]));
  const codes = relevantGames.flatMap(game => {
    const groups = Array.isArray(game.previewCodeGroups) && game.previewCodeGroups.length ? game.previewCodeGroups : [{codes: game.previewCodes, expiresAt: game.codesExpireAt}];
    return groups.flatMap(group => {
      const expiry = Date.parse(group.expiresAt);
      const expiryDay = valid(group.expiresAt) ? dateKey(group.expiresAt, zone) : null;
      const codeList = Array.isArray(group.codes) ? group.codes.filter(code => typeof code === 'string' && code.trim()) : [];
      return codeList.length && expiry >= now.getTime() && expiryDay >= today && expiryDay <= shiftDate(today, 7) ? [{game, codes: codeList, at: group.expiresAt}] : [];
    });
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const previews = relevantGames.filter(game => valid(game.previewAt) && dateKey(game.previewAt, zone) === today).sort((a, b) => Date.parse(a.previewAt) - Date.parse(b.previewAt));
  const versions = relevantGames.filter(game => valid(game.versionNoticeAt) && dateKey(game.versionNoticeAt, zone) === today).sort((a, b) => Date.parse(a.versionNoticeAt) - Date.parse(b.versionNoticeAt));
  const updates = relevantGames.filter(game => valid(game.nextVersionAt) && dateKey(game.nextVersionAt, zone) === today).sort((a, b) => Date.parse(a.nextVersionAt) - Date.parse(b.nextVersionAt));
  const preDownloads = relevantGames.filter(game => valid(game.preDownloadAt) && dateKey(game.preDownloadAt, zone) === today).sort((a, b) => Date.parse(a.preDownloadAt) - Date.parse(b.preDownloadAt));
  const unfinished = events.filter(event => options.isFollowed?.(event.id) && !options.isDone?.(event.id, event) && valid(event.endAt) && Date.parse(event.endAt) > now.getTime()).sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt));
  const ends = dateEvents('endAt');
  return { today, timeZone: zone, starts: dateEvents('startAt'), ends, ended: ends.filter(event => Date.parse(event.endAt) <= now.getTime()), versions, updates, preDownloads, codes, previews, unfinished };
}

const TodayDynamics = { dateKey, shiftDate, collect };
if (typeof module !== 'undefined' && module.exports) module.exports = TodayDynamics;
if (typeof window !== 'undefined') window.TodayDynamics = TodayDynamics;

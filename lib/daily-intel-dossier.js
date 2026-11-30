(() => {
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

function safeSourceUrl(value) {
  return typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value);
}

function verifiedCharacters(data, selected) {
  const chosen = selected instanceof Set ? selected : new Set(selected || []);
  const rows = Array.isArray(data?.characters) ? data.characters : [];
  const seen = new Set();
  return rows.filter(item => {
    const key = `${item?.gameId || ''}:${item?.id || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return chosen.has(item?.gameId) && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim()
      && typeof item.quote === 'string' && item.quote.trim() && item.quote.length <= 280
      && typeof item.quoteType === 'string' && item.quoteType.trim() && safeSourceUrl(item.sourceUrl)
      && typeof item.sourceName === 'string' && item.sourceName.trim();
  });
}

function hash(value) {
  let result = 2166136261;
  for (const char of value) {
    result ^= char.charCodeAt(0);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function chooseCharacter(characters, key, attempt = 0) {
  if (!characters.length) return null;
  return characters[(hash(key) + attempt) % characters.length];
}

function uniqueBy(items, identity) {
  const seen = new Set();
  return items.filter(item => {
    const key = identity(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function collect(feed, selected, quoteData, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now ?? Date.now());
  const timeZone = options.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const selectedIds = selected instanceof Set ? selected : new Set(selected || []);
  const today = dateKey(now, timeZone);
  const games = (feed?.games || []).filter(game => selectedIds.has(game.id));
  const gameIds = new Set(games.map(game => game.id));
  const valid = value => Number.isFinite(Date.parse(value));
  const current = now.getTime();
  const versions = games.filter(game => game.version || game.versionName || valid(game.nextVersionAt) || valid(game.versionNoticeAt))
    .map(game => ({ ...game, at: valid(game.nextVersionAt) ? game.nextVersionAt : game.versionNoticeAt }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const activities = uniqueBy((feed?.events || []).filter(event => {
    const start = Date.parse(event?.startAt), end = Date.parse(event?.endAt);
    return gameIds.has(event?.gameId) && !event.hidden && !event.disabled && Number.isFinite(start) && Number.isFinite(end)
      && end > current && start >= current - 7 * 86400000;
  }).sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)), event => event.id || `${event.gameId}:${event.title}:${event.startAt}`);
  const codes = { today: [], threeDays: [], sevenDays: [] };
  for (const game of games) {
    const expires = Date.parse(game.codesExpireAt);
    const list = Array.isArray(game.previewCodes) ? [...new Set(game.previewCodes.filter(code => typeof code === 'string' && code.trim()))] : [];
    if (!list.length || !Number.isFinite(expires) || expires <= current) continue;
    const day = dateKey(new Date(expires), timeZone);
    const item = { game, codes: list, expiresAt: game.codesExpireAt };
    if (day === today) codes.today.push(item);
    else if (day > today && day <= shiftDate(today, 3)) codes.threeDays.push(item);
    else if (day > shiftDate(today, 3) && day <= shiftDate(today, 7)) codes.sevenDays.push(item);
  }
  for (const bucket of Object.values(codes)) bucket.sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  const characters = verifiedCharacters(quoteData, selectedIds);
  const character = chooseCharacter(characters, `${today}:${[...selectedIds].sort().join(',')}`, Number(options.characterAttempt) || 0);
  const sourceTimes = (feed?.sources || []).filter(source => selectedIds.has(source.gameId)).map(source => Date.parse(source.upstreamUpdatedAt || source.fetchedAt)).filter(Number.isFinite);
  return {
    today, timeZone, versions, activities, codes, character, characterCount: characters.length,
    generatedAt: feed?.generatedAt || null,
    sourceUpdatedAt: sourceTimes.length ? new Date(Math.max(...sourceTimes)).toISOString() : null
  };
}

const DailyIntelDossier = { dateKey, shiftDate, safeSourceUrl, verifiedCharacters, chooseCharacter, collect };
if (typeof module !== 'undefined' && module.exports) module.exports = DailyIntelDossier;
if (typeof window !== 'undefined') window.DailyIntelDossier = DailyIntelDossier;
})();

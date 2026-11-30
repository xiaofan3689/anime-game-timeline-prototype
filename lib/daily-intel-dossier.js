(() => {
function dateKey(value, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const part = Object.fromEntries(parts.map(item => [item.type, item.value]));
  return `${part.year}-${part.month}-${part.day}`;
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

const DailyIntelDossier = { dateKey, safeSourceUrl, verifiedCharacters, chooseCharacter };
if (typeof module !== 'undefined' && module.exports) module.exports = DailyIntelDossier;
if (typeof window !== 'undefined') window.DailyIntelDossier = DailyIntelDossier;
})();

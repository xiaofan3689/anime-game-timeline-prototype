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

function characterQuotes(card) {
  const entries = Array.isArray(card?.quotes) ? card.quotes : [card];
  return entries.filter(line => typeof line?.quote === 'string' && line.quote.trim() && line.quote.length <= 280
    && typeof line.quoteType === 'string' && line.quoteType.trim() && safeSourceUrl(line.sourceUrl)
    && typeof line.sourceName === 'string' && line.sourceName.trim());
}

function quoteIdentity(line) {
  return JSON.stringify([line.quote, line.quoteType, line.sourceName, line.sourceUrl]);
}

function chooseQuote(card, random = Math.random) {
  const lines = characterQuotes(card);
  return lines[Math.floor(random() * lines.length)] || null;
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
      && characterQuotes(item).length > 0;
  });
}

const weights = {S:5, A:15, B:30, C:50};
function chooseCharacter(characters, random = Math.random) {
  const groups = Object.entries(weights).map(([rank, weight]) => ({
    weight, cards: characters.filter(card => (card.rank || 'C') === rank)
  })).filter(group => group.cards.length);
  let roll = random() * groups.reduce((sum, group) => sum + group.weight, 0);
  for (const group of groups) {
    if (roll < group.weight) return group.cards[Math.floor(random() * group.cards.length)];
    roll -= group.weight;
  }
  return null;
}

const DailyIntelDossier = { dateKey, safeSourceUrl, characterQuotes, quoteIdentity, chooseQuote, verifiedCharacters, chooseCharacter };
if (typeof module !== 'undefined' && module.exports) module.exports = DailyIntelDossier;
if (typeof window !== 'undefined') window.DailyIntelDossier = DailyIntelDossier;
})();

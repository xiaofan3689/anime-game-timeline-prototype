(function (root) {
  const DAY = 86400000;
  const ENDING_SOON_MS = 48 * 60 * 60 * 1000;
  const REGION_VALUES = {
    cn: 'cn', china: 'cn', mainland: 'cn', '中国': 'cn', '中国大陆': 'cn', '国服': 'cn',
    jp: 'jp', japan: 'jp', '日本': 'jp', '日服': 'jp',
    global: 'global', international: 'global', intl: 'global', en: 'global',
    '国际服': 'global', '全球服': 'global', '海外服': 'global'
  };
  function regionOf(game) {
    if (!game) return 'unknown';
    const value = String(game.region ?? game.server ?? '').trim().toLowerCase();
    if (REGION_VALUES[value]) return REGION_VALUES[value];
    // Names are only used when they explicitly label a region. Unmarked games stay unknown.
    const label = String(game.name || '');
    if (/(?:\(|（|\[|【)(?:国服|中国服|中国大陆)(?:\)|）|\]|】)/i.test(label)) return 'cn';
    if (/(?:\(|（|\[|【)(?:日服|日本服)(?:\)|）|\]|】)/i.test(label)) return 'jp';
    if (/(?:\(|（|\[|【)(?:国际服|国际版|全球服|海外服)(?:\)|）|\]|】)/i.test(label)) return 'global';
    return 'unknown';
  }
  function validTimes(event) {
    const start = Date.parse(event?.startAt), end = Date.parse(event?.endAt);
    return Number.isFinite(start) && Number.isFinite(end) && end > start ? { start, end } : null;
  }
  function filterEvents(events, options = {}) {
    const now = Number(options.now ?? Date.now());
    const horizonDays = Number(options.horizonDays || 0);
    const games = options.games || {};
    return events.filter(event => {
      const times = validTimes(event);
      if (!times) return false;
      if (options.followedOnly && !options.isFollowed?.(event.id)) return false;
      if (horizonDays) {
        const horizon = now + horizonDays * DAY;
        if (times.end <= now || times.start >= horizon) return false;
      }
      if (options.endingSoon && !(times.start <= now && times.end > now && times.end <= now + ENDING_SOON_MS)) return false;
      if (options.region && options.region !== 'all' && regionOf(games[event.gameId]) !== options.region) return false;
      return true;
    });
  }
  const api = { DAY, ENDING_SOON_MS, regionOf, validTimes, filterEvents };
  root.TimelineFilters = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

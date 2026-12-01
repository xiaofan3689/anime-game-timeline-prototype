function validEvent(event) {
  const start = Date.parse(event?.startAt);
  const end = Date.parse(event?.endAt);
  return Number.isFinite(start) && Number.isFinite(end) && end > start;
}

function activeEvents(events, selected, now = Date.now()) {
  return [...new Map((events || [])
    .filter(event => selected.has(event.gameId) && !event.hidden && !event.disabled && validEvent(event) && Date.parse(event.startAt) <= now && Date.parse(event.endAt) > now)
    .map(event => [event.id, event])).values()]
    .sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt));
}

function prioritizeEvents(events, gameOrderRank, now) {
  const urgent = event => Date.parse(event.endAt) - now <= 86400000;
  const byEnd = (a, b) => Date.parse(a.endAt) - Date.parse(b.endAt);
  return [...events].sort((a, b) => {
    if (urgent(a) !== urgent(b)) return urgent(a) ? -1 : 1;
    if (urgent(a)) return byEnd(a, b);
    return gameOrderRank(a.gameId) - gameOrderRank(b.gameId)
      || a.gameId.localeCompare(b.gameId) || byEnd(a, b);
  });
}

function localDateKey(date) {
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function checkinSummary(dates, now = new Date()) {
  const validDates = [...new Set((dates || []).filter(value => /^\d{4}-\d{2}-\d{2}$/.test(value)))].sort();
  const todayKey = localDateKey(now);
  const [year, month, day] = todayKey.split('-').map(Number);
  const today = new Date(Date.UTC(year, month - 1, day));
  const yesterday = new Date(today); yesterday.setUTCDate(today.getUTCDate() - 1);
  const anchor = validDates.includes(todayKey) ? today : yesterday;
  let streak = 0;
  for (const key of validDates.slice().reverse()) {
    const expected = new Date(anchor); expected.setUTCDate(anchor.getUTCDate() - streak);
    if (key !== expected.toISOString().slice(0, 10)) break;
    streak++;
  }
  const monday = new Date(today); monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  const weekDates = validDates.filter(key => key >= monday.toISOString().slice(0, 10) && key <= sunday.toISOString().slice(0, 10));
  return { streak, weekCount: weekDates.length, weekGoal: 7, recordedDays: validDates.length };
}

const DailyAssistant = { validEvent, activeEvents, prioritizeEvents, localDateKey, checkinSummary };
if (typeof module !== 'undefined' && module.exports) module.exports = DailyAssistant;
if (typeof window !== 'undefined') window.DailyAssistant = DailyAssistant;

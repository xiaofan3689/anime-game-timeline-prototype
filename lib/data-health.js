const UPSTREAM_FRESHNESS_MS = 48 * 60 * 60 * 1000;

function resolveGameHealth({ game, events = [], sources = [], now = Date.now() }) {
  const gameSources = sources.filter(source => source?.gameId === game?.id && source?.kind !== "news");
  const gameEvents = events.filter(event => event?.gameId === game?.id);
  const upstreamEvents = gameEvents.filter(event => event.sourceType !== "manual");
  const failed = gameSources.some(source => source.status !== "ok");
  const manuallyMaintained = game?.dataMaintenance === "manual" || gameEvents.some(event => event.sourceType === "manual");
  const sourceTimes = gameSources.map(source => Date.parse(source.upstreamUpdatedAt)).filter(Number.isFinite);
  const upstreamUpdatedAt = sourceTimes.length ? new Date(Math.max(...sourceTimes)).toISOString() : null;
  const allSourcesHaveUpdateTime = gameSources.length > 0 && gameSources.every(source => Number.isFinite(Date.parse(source.upstreamUpdatedAt)));

  let status;
  let explanation;
  if (failed) {
    status = "sync-error";
    explanation = "至少一个数据源本次同步失败，页面保留了可用的旧数据。";
  } else if (manuallyMaintained && upstreamEvents.length === 0) {
    status = "manual";
    explanation = "此游戏的活动由项目中的人工维护记录提供。";
  } else if (!allSourcesHaveUpdateTime) {
    status = "review";
    explanation = "来源未提供可验证的更新时间，需人工核对官方公告。";
  } else if (sourceTimes.some(time => now - time > UPSTREAM_FRESHNESS_MS || time > now + 5 * 60 * 1000)) {
    status = "review";
    explanation = "至少一个上游来源超过 48 小时未更新，或来源时间异常。";
  } else if (manuallyMaintained) {
    status = "manual";
    explanation = "该游戏包含明确标记的人工维护活动。";
  } else {
    status = "healthy";
    explanation = "所有活动来源均成功读取，且来源更新时间在 48 小时内。";
  }

  return { status, explanation, upstreamUpdatedAt, sources: gameSources };
}

globalThis.resolveGameHealth = resolveGameHealth;

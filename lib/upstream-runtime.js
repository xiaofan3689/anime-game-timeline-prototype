export function applyRuntimeFeed(feed, runtime) {
  if (!runtime || runtime.baseGeneratedAt !== feed.generatedAt) return feed;
  const effective = {...feed};
  for (const section of ['games', 'events', 'honkaiNews']) {
    const updates = Object.entries(runtime.changes?.[section] || {});
    if (!updates.length) continue;
    const items = new Map((feed[section] || []).map(item => [String(item.id), item]));
    for (const [id, item] of updates) {
      if (item === null) items.delete(id);
      else items.set(id, item);
    }
    effective[section] = [...items.values()];
  }
  if (Array.isArray(runtime.sources)) effective.sources = runtime.sources;
  if (Date.parse(runtime.at) > Date.parse(feed.generatedAt)) effective.generatedAt = runtime.at;
  return effective;
}

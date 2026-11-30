# 次元情报员角色台词数据

`character-quotes.json` 只收录已核对原始来源的短台词；页面不会生成或猜测角色台词。

每一项需要：`id`（同一游戏内唯一）、`gameId`、`name`、`quote`、`quoteType`、`sourceName`、`sourceUrl`（HTTPS）和可选的 `verifiedAt`。示例：

```json
{
  "id": "character-id",
  "gameId": "game-id",
  "name": "角色名",
  "quote": "已核对的短台词",
  "quoteType": "入场句",
  "sourceName": "官方角色页面",
  "sourceUrl": "https://example.com/official-character-page",
  "verifiedAt": "2026-11-30"
}
```

只添加可直接打开并能核对台词的官方页面、官方视频说明页或授权资料库链接；台词应保持简短，更新或下架来源时应移除对应条目。

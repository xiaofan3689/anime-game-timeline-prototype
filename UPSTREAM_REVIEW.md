# 上游数据审批

GitHub Actions 的 **Sync game events** 把 SRA、game-schedule 和 Ennead 的抓取结果登记到 `data/SRA.json`。首次启用时以现有公开数据建立审批基线。本批差异可在「协作者修改审批 → 上游数据审批」中查看。活动按条目审核，已有游戏按字段审核，新增游戏和资讯按条目审核。

每批以 GitHub 的 `data/events.json` 为基准。管理员可以分次提交决定。下次执行同步任务时，「同步」将该项写回 GitHub 并通过网站数据接口生效。「不同步」恢复 GitHub 当前值，「隐藏活动」从线上列表隐藏该活动。明确拒绝的同一上游值继续遵守原决定。

8 小时从抓取启动时计时。到期未决定的项目由网站数据接口从 `data/SRA.json` 叠加到线上数据，GitHub 的 `data/events.json` 保留为审批基准。下一轮仍有差异的项目会再次生成审批项并通知管理员。定时任务每 15 分钟检查一次，生效时间取决于 GitHub Actions 排队和站点部署。Cloudflare Pages 在 `/data/events.json` 返回线上有效数据，使用 EdgeOne 的站点从操作后台域名读取同一接口。

通知沿用 Resend。GitHub Actions 需要 `RESEND_API_KEY` Secret，以及管理员收件地址 Secret `UPSTREAM_REVIEW_EMAIL`（未配置时沿用 `ALERT_EMAIL`）。发件地址优先读取 `RESEND_FROM_EMAIL` Variable，其次读取同名 Secret，两项均为空时使用项目提醒服务的发件地址 `remind@aaa.reminds.xiaofan3689.top`。所用 Resend 密钥须能从该发件域发信。`SITE_URL` 可设为管理员工作台域名，默认使用 `https://ops.xiaofan3689.top`。现有审批 App 的凭据与合并权限继续用于发布。新接口 `/api/admin/upstream-review` 使用与协作者审批相同的管理员身份校验。

可运行 `npm test` 和 `python -m unittest discover -s tests -p test_upstream_review.py` 检查。管理员站点部署后，可从 Actions 手动运行一次来建立首批数据并检查邮件；无差异时不会发送审批邮件。

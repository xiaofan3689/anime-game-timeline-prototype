# 上游数据审批

GitHub Actions 的 **Sync game events** 把 SRA、game-schedule 和 Ennead 的抓取结果登记到 `data/SRA.json`。首次启用时以现有公开数据建立审批基线。本批差异可在「协作者修改审批 → 上游数据审批」中查看。活动按条目审核，已有游戏按字段审核，新增游戏和资讯按条目审核。

管理员可保存一部分决定并继续审核。「不同步」保留现有值，「隐藏活动」移除公开活动；相同的上游值不会在下一批被默认通过。全部决定后，工作流可提前发布。8 小时从抓取启动时计时，过期后工作流自动通过未决定的项目。定时任务每 15 分钟检查一次，实际发布时间还取决于 GitHub Actions 排队和站点部署时间。等待审批时不会覆盖现有批次，人工数据提交仍可重建公开数据。后台手动维护的游戏仍使用原有的上游版本同步开关。

通知沿用 Resend。GitHub Actions 需要 `RESEND_API_KEY` Secret、`RESEND_FROM_EMAIL` Variable，以及管理员收件地址 Secret `UPSTREAM_REVIEW_EMAIL`（未配置时沿用 `ALERT_EMAIL`）。`SITE_URL` 可设为管理员工作台域名；默认使用 `https://ops.xiaofan3689.top`。现有审批 App 的凭据与合并权限继续用于发布。新接口 `/api/admin/upstream-review` 使用与协作者审批相同的管理员身份校验。

可运行 `npm test` 和 `python -m unittest discover -s tests -p test_upstream_review.py` 检查。管理员站点部署后，可从 Actions 手动运行一次来建立首批数据并检查邮件；无差异时不会发送审批邮件。

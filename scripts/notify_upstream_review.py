"""Send one administrator reminder per staged batch via Resend."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlparse


def main():
    state = json.loads((Path(__file__).resolve().parents[1] / "data/SRA.json").read_text(encoding="utf-8"))
    pending = state["pending"]
    if not pending or datetime.now(timezone.utc) >= datetime.fromisoformat(pending["deadlineAt"]):
        return
    keys = ("UPSTREAM_REVIEW_EMAIL", "RESEND_FROM_EMAIL", "RESEND_API_KEY")
    config = {key: os.environ.get(key, "").strip() for key in keys}
    missing = [key for key in keys if not config[key]]
    if missing:
        raise SystemExit("缺少上游审批邮件配置：" + ", ".join(missing))
    site = os.environ.get("SITE_URL", "").strip() or "https://ops.xiaofan3689.top"
    if urlparse(site).scheme != "https" or not urlparse(site).hostname:
        raise SystemExit("SITE_URL 必须是有效的 HTTPS 网址")
    url = site.rstrip("/") + "/admin/collaborator-proposals.html#upstream-review"
    text = (f"上游同步批次待审，有 {len(pending['changes'])} 项差异。\n"
            f"批次：{pending['id']}\n抓取开始：{pending['startedAt']}\n截止：{pending['deadlineAt']}\n"
            f"打开协作者修改审批：{url}\n到期未处理的差异只在后台暂时生效，下一周期将继续与 GitHub 比对。")
    payload = json.dumps({
        "from": config["RESEND_FROM_EMAIL"],
        "to": [config["UPSTREAM_REVIEW_EMAIL"]],
        "subject": "次元时刻：上游数据待审批",
        "text": text,
    }, ensure_ascii=False).encode("utf-8")
    request = Request("https://api.resend.com/emails", data=payload, method="POST", headers={
        "Authorization": "Bearer " + config["RESEND_API_KEY"],
        "Content-Type": "application/json",
        "Idempotency-Key": "upstream-review/" + pending["id"],
    })
    try:
        with urlopen(request, timeout=15) as response:
            if not json.load(response).get("id"):
                raise SystemExit("审批邮件未收到发送确认")
    except HTTPError as exc:
        raise SystemExit(f"审批邮件发送失败（HTTP {exc.code}）") from None


if __name__ == "__main__":
    main()

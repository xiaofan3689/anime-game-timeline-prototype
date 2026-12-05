"""Send one administrator reminder per staged batch via Resend."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlparse


RESEND_ERROR_HINTS = {
    "invalid_api_key": "检查 Actions Secret RESEND_API_KEY 是否为当前 Resend 项目的有效密钥。",
    "restricted_api_key": "检查密钥是否有发信权限，并允许使用 RESEND_FROM_EMAIL 对应的域名。",
    "validation_error": "检查发件地址的域名是否已验证且属于该密钥所在的 Resend 项目。若使用测试发件地址，请检查测试收件限制。",
}


def resend_error(error):
    try:
        body = json.loads(error.read(8192))
        name = body.get("name") if isinstance(body, dict) else None
    except (ValueError, OSError):
        name = None
    prefix = f"审批邮件发送失败（HTTP {error.code}）"
    if isinstance(name, str) and name in RESEND_ERROR_HINTS:
        return f"{prefix} {name}。{RESEND_ERROR_HINTS[name]}"
    if error.code == 403:
        return f"{prefix} 检查 Resend 密钥的发信权限及发件域验证状态。"
    return prefix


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
        raise SystemExit(resend_error(exc)) from None


if __name__ == "__main__":
    main()

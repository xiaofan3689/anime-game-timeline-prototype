"""Send one administrator reminder per staged batch via Resend."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlparse


RESEND_ERROR_HINTS = {
    "missing_api_key": "检查 Actions Secret RESEND_API_KEY 是否传入发信步骤。",
    "invalid_api_key": "检查 Actions Secret RESEND_API_KEY 是否为当前 Resend 项目的有效密钥。",
    "invalid_permission": "检查 RESEND_API_KEY 的发信权限和域名限制。",
    "restricted_api_key": "检查密钥是否有效、是否有发信权限，以及是否允许使用 RESEND_FROM_EMAIL 对应的域名。",
    "suspended_api_key": "Resend 已暂停此密钥，请在对应团队的 API Keys 页面确认状态。",
    "validation_error": "请在 Resend Logs 查看该请求的字段校验详情。",
    "rate_limit_exceeded": "Resend 请求频率已达上限。",
    "daily_quota_exceeded": "Resend 当日发信额度已用完。",
    "monthly_quota_exceeded": "Resend 当月发信额度已用完。",
}


def resend_error(error):
    try:
        body = json.loads(error.read(8192))
    except (ValueError, OSError):
        body = None
    prefix = f"审批邮件发送失败（HTTP {error.code}）"
    if isinstance(body, dict):
        # Resend 的原始错误文本可能含有收件地址，只输出预设提示。
        for field in ("name", "code", "error"):
            name = body.get(field)
            if not isinstance(name, str) or name not in RESEND_ERROR_HINTS:
                continue
            hint = RESEND_ERROR_HINTS[name]
            if name == "validation_error":
                message = body.get("message")
                message = message.lower() if isinstance(message, str) else ""
                if "domain is not verified" in message:
                    hint = "Resend 拒绝了未验证的发件域。检查密钥对应团队中 RESEND_FROM_EMAIL 的完整域名是否已验证。"
                elif "only send testing emails" in message:
                    hint = "Resend 启用了测试收件限制。请使用已验证域名的发件地址。"
                elif "api key is invalid" in message:
                    hint = RESEND_ERROR_HINTS["invalid_api_key"]
            return f"{prefix} {name}。{hint}"
    if error.code == 403:
        return f"{prefix} 未识别返回的错误类型。请在 Resend Logs 按运行时间查找 POST /emails 的拒绝详情。"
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

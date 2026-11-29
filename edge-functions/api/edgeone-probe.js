export async function onRequest() {
  const headers = { "Cache-Control": "no-store" };

  try {
    const upstream = await fetch(
      "https://ops.xiaofan3689.top/api/collaborator",
      { redirect: "manual" }
    );
    const upstreamStatus = upstream.status;
    const contentType = upstream.headers.get("content-type") || "";
    const ok = upstreamStatus === 200 && contentType.includes("application/json");

    return Response.json(
      { ok, upstreamStatus, contentType },
      { status: ok ? 200 : 502, headers }
    );
  } catch {
    return Response.json(
      { ok: false, error: "EdgeOne 请求 Cloudflare 失败" },
      { status: 502, headers }
    );
  }
}

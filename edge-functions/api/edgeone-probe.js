export async function onRequest() {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  };

  try {
    const upstream = await fetch(
      "https://ops.xiaofan3689.top/api/collaborator",
      { redirect: "manual" }
    );
    const contentType = upstream.headers.get("content-type") || "";
    const ok = upstream.status === 200 && contentType.includes("application/json");

    return new Response(JSON.stringify({
      ok,
      upstreamStatus: upstream.status,
      contentType
    }), { status: ok ? 200 : 502, headers });
  } catch (error) {
    return new Response(JSON.stringify({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    }), { status: 502, headers });
  }
}

export async function onRequest() {
  return new Response("edgeone-probe-ok", {
    headers: { "Cache-Control": "no-store" }
  });
}

// network first, so updates show at once; the cache is only an offline fallback. API calls are never cached.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !(url.pathname === "/" || url.pathname.startsWith("/static/")) || url.pathname.endsWith(".vrm")) return;
  e.respondWith((async () => {
    const cache = await caches.open("cutie-v1");
    try {
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    } catch { return (await cache.match(e.request)) ?? Response.error(); }
  })());
});

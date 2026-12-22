// In front of staging's files, for the pages with a layout in their address. Cloudflare sends an
// address with a colon, as a community layout's has, to the same one spelled `%3A`; the app takes
// one spelling of a public address, the one GitHub Pages serves in production. So the colon stays.
export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);
    const location = response.headers.get('Location');
    if (!location?.includes('%3A')) return response;
    const spelled = location.replaceAll('%3A', ':');
    const { pathname, search } = new URL(request.url);
    if (spelled === pathname + search)
      return env.ASSETS.fetch(new Request(new URL(location, request.url), request));
    const headers = new Headers(response.headers);
    headers.set('Location', spelled);
    return new Response(null, { status: response.status, headers });
  },
};

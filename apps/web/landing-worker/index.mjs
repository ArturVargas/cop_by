const modes = new Set(["home","spend","buy","sell","transfer","order","help","rate"]);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.hostname !== "copby.money") return new Response("Not found", { status: 404 });
    if (!["GET","HEAD"].includes(req.method)) return fetch(req);

    const home = url.pathname === "/";
    const chooser = ["/empezar","/empezar/"].includes(url.pathname);
    if (home && (req.headers.has("rsc") || url.searchParams.has("_rsc"))) return fetch(req);
    if (home || chooser) {
      if (/MiniPay/i.test(req.headers.get("user-agent") || "") || modes.has(url.searchParams.get("mode"))) {
        url.protocol = "https:";
        url.hostname = "celo.copby.money";
        url.pathname = "/";
        return new Response(null, {status:302, headers:{Location:url.href,"Cache-Control":"private, no-store"}});
      }
      const res = await env.ASSETS.fetch(req);
      if (home && res.status !== 200) return fetch(req);
      const headers = new Headers(res.headers);
      headers.set("Cache-Control","private, no-store");
      return new Response(res.body,{status:res.status,headers});
    }
    if (url.pathname.startsWith("/_copby/") || url.pathname === "/landing/barrio-copby.webp") {
      return env.ASSETS.fetch(req);
    }
    return fetch(req);
  }
};

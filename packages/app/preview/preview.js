// The Ivaldi CAD preview page (GitHub Pages): there is no server, so this answers the app's own requests in the page.
// The designs and templates come from preview-data.json (house templates only); anything that needs the desktop
// version (saving, shop files, renders, the sketch solver, compare, the timeline) is refused in plain words.
(function (g) {
  var real = g.fetch.bind(g);
  var data = null;
  var NOTE = "This is available in the desktop version of Ivaldi CAD. The preview runs in your browser with no server.";
  function load() {
    if (!data) data = real("preview-data.json").then(function (r) { return r.json(); });
    return data;
  }
  function reply(o) { return new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } }); }
  g.fetch = function (input, init) {
    var url = typeof input === "string" ? input : input && input.url ? input.url : String(input);
    var path = url.split("?")[0];
    if (path.indexOf("/api/") !== 0) return real(input, init);
    if (path === "/api/designs") return load().then(function (d) { return reply(d.designs); });
    if (path === "/api/templates") return load().then(function (d) { return reply(d.templates); });
    if (path === "/api/versions") return Promise.resolve(reply({ versions: [], said: "" }));
    return Promise.resolve(reply({ ok: false, refusal: NOTE }));
  };
  function banner() {
    if (!g.document || !g.document.body) return;
    var b = g.document.createElement("div");
    b.setAttribute("role", "note");
    b.style.cssText = "position:fixed;bottom:0;left:0;right:0;z-index:99;padding:6px 12px;font:13px system-ui,sans-serif;background:#222;color:#fff;text-align:center";
    b.textContent = "Ivaldi CAD preview: try the 3D view, settings, parts and cut list. Saving, shop files, renders and the sketch solver are in the desktop version.";
    g.document.body.appendChild(b);
  }
  if (g.document && g.document.addEventListener) g.document.addEventListener("DOMContentLoaded", banner);
})(globalThis);

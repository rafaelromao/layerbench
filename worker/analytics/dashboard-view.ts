// Standalone operator view. The private CLI ships the same HTML and script as offline assets.
// Each part is a String.raw template, as the page was before it was split: the script's regular
// expressions and strings keep their backslashes as written. A part moved out of String.raw, or
// reformatted, changes the page. dashboard-page.test.ts checks that the page is these parts
// in the shell below, and that the script parses.

// biome-ignore lint/complexity/noUselessStringRaw: a backslash added later must stay as written.
export const style = String.raw`:root {
  color-scheme: light dark;
  --bg: light-dark(oklch(97.6% .005 260),oklch(18% .012 260));
  --panel: light-dark(oklch(99.9% .001 260),oklch(23% .014 260));
  --edge: light-dark(oklch(90% .009 260),oklch(33% .016 260));
  --ink: light-dark(oklch(24% .03 260),oklch(96% .007 260));
  --sub: light-dark(oklch(48% .022 260),oklch(76% .019 260));
  --blue: light-dark(oklch(54% .211 264),oklch(73% .146 264));
  --green: light-dark(oklch(59% .122 177),oklch(75% .128 177));
  --soft: color-mix(in oklch,var(--blue) 9%,var(--panel));
  --warn: light-dark(oklch(48% .108 55),oklch(81% .125 69));
  --c1:var(--blue); --c2:var(--green); --c3:oklch(65% .17 304);
  --c4:oklch(76% .15 70); --c5:oklch(68% .173 12); --c6:oklch(72% .033 255);
  font:14px/1.45 system-ui,-apple-system,sans-serif;
  font-variant-numeric: tabular-nums;
  background:var(--bg);color:var(--ink)
}
*{box-sizing:border-box}
.grid[hidden]{display:none}
body,p,h1,h2,h3{margin:0}
body{display:grid;grid-template-columns:218px minmax(0,1fr)}
button,input,select,a,summary{font:inherit;color:inherit}
button,select,input,.button{background:var(--panel);border:1px solid var(--edge);border-radius:8px;padding:8px 12px;min-width:0}
button,a,summary,select{cursor:pointer;text-decoration:none}
button,.button,summary,.row,.brand,.tools,.legend,.key{display:flex;align-items:center;gap:9px}
button,.button,summary,select{font-size:13px;font-weight:550;white-space:nowrap;justify-content:center}
button:hover,.button:hover,summary:hover,select:hover{background:var(--soft);color:var(--blue)}
button:active{transform:translateY(1px)}
:focus-visible{outline:2px solid var(--blue);outline-offset:2px}
svg{display:block;flex:none}
.icon{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}
.plain{background:none;border:0;padding:6px}
aside{position:sticky;top:0;height:100dvh;overflow:auto;display:flex;flex-direction:column;gap:22px;background:var(--panel);border-inline-end:1px solid var(--edge);padding:28px 15px 20px}
.brand{font-size:19px;font-weight:720;letter-spacing:-.7px;padding:0 9px;gap:10px}
.brand svg{width:33px;height:33px}
.eyebrow{font-size:10.5px;text-transform:uppercase;letter-spacing:1.2px;font-weight:650;color:var(--sub);margin:18px 12px 10px}
.side-bottom button,.reports button{justify-content:flex-start;gap:12px;width:100%;padding:11px 13px;margin:3px 0;border:0;color:var(--sub);font-weight:500;font-size:14px}
#nav button[aria-selected=true]{background:var(--soft);color:var(--blue);font-weight:650}
.side-bottom{margin-top:auto;border-top:1px solid var(--edge);padding-top:13px}
.source{font-size:12px;color:var(--sub);padding:12px 13px 0}
.source strong{display:block;color:var(--ink);font-size:13px;margin-bottom:3px}
main{width:100%;max-width:1470px;margin:auto;padding:30px clamp(22px,3vw,54px);min-width:0;align-self:start;margin-block:0}
h1{font-size:27px;letter-spacing:-.85px;font-weight:690}
h2,h3{font-size:16px;letter-spacing:-.3px;font-weight:650}
.row{justify-content:space-between;flex-wrap:wrap}
.tools,.actions,.legend{flex-wrap:wrap}
.tools{gap:8px}
.muted,small,footer,#status,.legend,.empty{color:var(--sub);font-size:12.5px}
.muted{margin-top:3px}
.primary{background:light-dark(oklch(51% .208 264),oklch(49% .2 264));color:oklch(99% .003 260);border-color:transparent}
.primary:hover{background:oklch(44% .21 264);color:oklch(99% .003 260)}
.menu{position:relative}
summary::-webkit-details-marker{display:none}
.pop{position:absolute;right:0;top:calc(100% + 7px);z-index:4;background:var(--panel);box-shadow:0 8px 32px oklch(20% .05 255/.13);border:1px solid var(--edge);border-radius:12px;padding:14px;display:grid;gap:10px;min-width:160px}
.pop label{display:grid;gap:4px;font-size:12px;color:var(--sub)}
.pop input{color:var(--ink);width:100%;font-size:14px}
#range{width:min(304px,90vw)}
#quick{display:flex;gap:4px}
.quick button{flex:1;padding-inline:7px}
#status{margin:18px 0 12px;display:flex;align-items:center;flex-wrap:wrap;gap:7px}
#status .icon{color:var(--green);width:15px}
#status.warn,#status.warn .icon{color:var(--warn)}
.panel{background:var(--panel);border:1px solid var(--edge);border-radius:14px;min-width:0;padding:21px 23px;box-shadow:0 2px 3px oklch(22% .02 260/.018)}
.hero{padding:0;overflow:hidden}
#metrics{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1px solid var(--edge)}
.stat{border:0;border-radius:0;padding:19px 22px;text-align:left;display:block;position:relative;white-space:normal;font-weight:500;color:var(--sub)}
.stat+.stat{border-inline-start:1px solid var(--edge)}
.stat[aria-pressed=true]{background:color-mix(in oklch,var(--blue) 4%,var(--panel));box-shadow:inset 0 -3px var(--blue);color:var(--blue)}
.stat b{display:block;color:var(--ink);font-size:27px;line-height:1.25;margin:7px 0 5px;letter-spacing:-.65px;font-weight:660}
.stat small{font-size:12px;display:block}
.stat .spark{position:absolute;right:8%;width:30%;height:34px;top:42%;opacity:.9;color:var(--blue)}
.stat:disabled{cursor:default}
.up{color:light-dark(oklch(44% .1 168),oklch(76% .13 168))}
.down{color:light-dark(oklch(51% .18 22),oklch(76% .14 22))}
.trend{padding:20px 23px 15px}
.legend{gap:16px}
.key{gap:6px}
.dot{width:9px;height:9px;border-radius:3px;display:inline-block;background:currentColor;flex:none}
.c0{color:var(--c1)}.c1{color:var(--c2)}.c2{color:var(--c3)}.c3{color:var(--c4)}.c4{color:var(--c5)}.c5{color:var(--c6)}
.switch{display:flex;gap:2px;border:1px solid var(--edge);padding:3px;border-radius:8px;background:var(--bg)}
.switch button{border:0;background:transparent;padding:5px 8px;border-radius:5px;color:var(--sub)}
.switch button[aria-pressed=true]{background:var(--panel);box-shadow:0 1px 4px oklch(20% .05 260/.13);color:var(--blue)}
#chart{position:relative;margin:10px 0 4px;touch-action:pan-y;cursor:crosshair}
.plot>svg{display:block;width:100%;overflow:visible}
#chart text{fill:var(--sub);font:11px system-ui,sans-serif}
.tip{position:absolute;pointer-events:none;top:8px;background:var(--ink);color:var(--panel);padding:10px 14px;border-radius:8px;font-size:12px;box-shadow:0 4px 10px oklch(18% .03 260/.12)}
.tip b{display:block;margin-bottom:4px}
.tiny{font-size:12px;color:var(--sub)}
.text{background:none;padding:3px 0;border:0;color:var(--blue);font-size:12.5px}
.grid{display:grid;grid-template-columns:1.12fr 1fr;gap:18px;margin-top:18px}
.grid .wide{grid-column:1/-1}
.rank{display:grid;grid-template-columns:minmax(75px,1fr) 1.6fr auto;gap:14px;align-items:center;margin-top:16px;font-size:13px;overflow-wrap:anywhere}
.rank svg{width:100%;height:8px;color:var(--blue)}
.rank b{font-weight:600;min-width:48px;text-align:right}
.rank .text{justify-content:flex-start;padding:0;white-space:normal;text-align:left;color:var(--ink)}
.rank .text:hover{color:var(--blue);text-decoration:underline;background:none}
.ranking{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:12px}
.ranking button{font-size:12px}
.change b{min-width:82px}
.track{fill:var(--bg)}
.change .track{stroke:var(--edge)}
.change .up,.change .down{fill:currentColor}
.change small{display:block;font-weight:400}
.mix{display:flex;align-items:center;gap:7%;margin:22px 0 4px}
.ring{position:relative;width:39%;max-width:176px;flex:none}
.ring svg{width:100%}
.ring div{position:absolute;inset:0;display:grid;align-content:center;text-align:center}
.ring b{font-size:20px;letter-spacing:-.5px}
.mix-list{flex:1;min-width:0}
.mix-list .row{flex-wrap:nowrap;gap:6px;margin:11px 0;font-size:13px}
.mix-list b{font-size:12px;font-weight:600}
.mix-list .key{min-width:0;overflow-wrap:anywhere}
.empty{padding:24px 0}
.table-wrap{overflow:auto;max-height:430px;margin-top:12px}
table{width:100%;border-collapse:collapse;font-size:13px;text-align:left}
td,th{padding:11px 10px;border-bottom:1px solid var(--edge);overflow-wrap:anywhere}
th{font-size:12px;position:sticky;top:0;background:var(--panel);color:var(--sub);font-weight:550}
td:first-child,th:first-child{padding-left:0}
td:last-child,th:last-child{text-align:right;padding-right:0}
tbody tr:hover{background:var(--bg)}
.filter{margin-top:16px;display:grid;grid-template-columns:1fr 1fr auto;gap:8px}
.filter button{color:var(--blue)}
.filter input,.filter select{width:100%;font-size:13px}
footer{padding:20px 0;max-width:75ch}
#mobile,#close{display:none}
@media(max-width:1120px){
  body{grid-template-columns:182px minmax(0,1fr)}
  aside{padding-inline:9px}.brand{font-size:17px}
  .stat{padding:16px}.grid{gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}
  .panel:not(.hero),.trend{padding:17px}
  .mix{gap:4%}.mix-list .row{font-size:12px}
}
@media(max-width:940px){
  body{display:block}
  #mobile{display:flex;background:var(--panel);padding:10px 18px;border-bottom:1px solid var(--edge)}
  aside{display:none}
  aside.open{display:flex;position:fixed;inset:0 auto 0 0;width:240px;z-index:7;box-shadow:0 0 0 100vmax oklch(16% .015 260/.4)}
  #close{display:flex;margin-left:auto}
  main{padding-top:18px}
}
@media(max-width:760px){
.grid{grid-template-columns:minmax(0,1fr)}
  #metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
  main{padding:16px 12px}.stat b{font-size:23px}.stat{padding:12px 14px}
  .stat:nth-child(3){border-inline-start:0}.stat:nth-child(n+3){border-top:1px solid var(--edge)}
  h1{font-size:23px}.tools{width:100%;gap:5px}
  .tools .button,.tools select{padding:8px;font-size:12px;gap:4px}
  .tools .menu:nth-child(2){margin-left:auto}
  #range{position:absolute;right:0}
  .filter{grid-template-columns:minmax(0,1fr) auto}.filter input{grid-row:2;grid-column:1/-1}
  .trend .legend{gap:8px;font-size:12px}
  .ring b{font-size:16px}.mix-list .row{font-size:12px}
  .panel:not(.hero),.trend{padding:14px}
  td,th{padding:9px 5px;font-size:12px}
}
@media(max-width:520px){
  #range{position:fixed;top:170px;left:50%;transform:translateX(-50%);max-height:65dvh;overflow:auto}
  .tools .menu:last-child summary span{display:none}
  .stat small{font-size:11px}
  .stat .spark{display:none}
}
`;

// biome-ignore lint/complexity/noUselessStringRaw: a backslash added later must stay as written.
export const markup = String.raw`<div id="mobile" class="row"><button id="open" class="plain" type="button" aria-label="Open navigation" data-icon="menu"></button><strong>LayerBench Analytics</strong></div>
<aside id="side">
  <div class="brand">
    <svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="var(--blue)"/>
      <path d="M8 10h5m3 0h5m3 0h4M8 17h4m3 0h5m3 0h5M8 24h4m3 0h13" stroke="var(--panel)" stroke-width="4"/></svg>
    LayerBench<button id="close" type="button" class="plain" data-icon="close" aria-label="Close navigation"></button>
  </div>
  <nav id="nav" class="reports" aria-label="Reports"></nav>
  <div class="side-bottom">
    <button id="theme" type="button" data-icon="moon">Switch theme</button>
    <div class="source"><strong id="source"></strong>Daily aggregates · UTC</div>
  </div>
</aside>
<main id="main" aria-label="Private operator dashboard">
  <header class="row">
    <h1 id="title">Overview</h1>
    <div class="tools">
      <select id="site" aria-label="Site"></select>
      <details class="menu">
        <summary class="button" data-icon="calendar"><span id="period"></span></summary>
        <form id="range" class="pop">
          <div id="quick" class="quick"></div>
          <label>From (UTC)<input id="from" type="date" required></label>
          <label>Through (UTC)<input id="to" type="date" required></label>
          <button type="submit" class="primary">Apply dates</button>
          <button type="button" id="reset">Reset report</button>
        </form>
      </details>
      <details class="menu">
        <summary class="button primary" data-icon="download" aria-label="Export"><span>Export</span></summary>
        <div class="pop"><small>Selected dates and site</small><a class="button" href="#main" id="csv">Download CSV</a><a class="button" href="#main" id="json">Download JSON</a></div>
      </details>
    </div>
  </header>
  <div id="status" role="status"></div>
  <section class="panel hero" aria-label="Trends">
    <div id="metrics"></div>
    <div class="trend">
      <div class="row">
        <h2 id="chart-title">Daily activity</h2>
        <div class="legend">
          <span id="site-mix" class="legend"></span>
          <div class="switch">
            <button type="button" id="lines" data-icon="line" aria-label="Line chart"></button>
            <button type="button" id="bars" data-icon="bars" aria-label="Bar chart"></button>
          </div>
        </div>
      </div>
      <div id="chart" class="plot" tabindex="0" role="slider" aria-valuenow="1" aria-label="Daily counts. Use left and right arrows to inspect a day."></div>
      <div class="row"><span class="tiny" id="summary"></span><button type="button" class="text" id="show-days" aria-expanded="false" aria-controls="daily-table">Daily totals</button></div>
      <div id="daily-table" hidden></div>
    </div>
  </section>
  <div id="reports"></div>
  <footer>Event estimates count accepted events, not visitors. Optional events come from people who opted in. Page views and countries are Cloudflare Web Analytics estimates. Missing days are unknown, not zero.</footer>
</main>
`;

export const script = String.raw`(() => {
  const $ = (id) => document.getElementById(id);
  const snapshot = JSON.parse($('snapshot').textContent);
  const offline = !!snapshot.metadata;
  const meta = snapshot.metadata || snapshot.meta;
  const dayMs = 86400000;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const date = (day, year = false) =>
    new Date(day).toLocaleDateString('en-US', {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
      year: year ? 'numeric' : undefined,
    });
  const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const pct = (n, total) => (total ? Math.round((1000 * n) / total) / 10 : 0) + '%';
  const sum = (rows) => rows.reduce((n, r) => n + r.estimated_events, 0);
  const human = (text) => text.replaceAll('_', ' ').replace(/^./, (c) => c.toUpperCase());
  const node = (tag, cls = '', text = '') => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  };
  function svg(tag, attrs, parent) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.append(el);
    return el;
  }
  const paths = {
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    features: 'M4 3l6 17 2-7 7-2zM13 13l7 7',
    web: 'M3 5h18v14H3zM3 9h18M7 7h.1M10 7h.1M7 14h6M7 17h10',
    layouts:
      'M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
    languages: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
    sharing: 'M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4',
    performance: 'M2 17a10 10 0 1 1 20 0H2M12 14l5-6',
    reliability: 'M2 12h5l3-9 4 18 3-9h5',
    events: 'M4 5h16M4 12h16M4 19h16',
    calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    line: 'M3 18l6-8 5 4 7-10',
    bars: 'M5 20V9m7 11V4m7 16v-7',
    moon: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11',
    menu: 'M3 6h18M3 12h18M3 18h18',
    close: 'M5 5l14 14M5 19 19 5',
    check: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
    warn: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v6m0 3h.1',
  };
  function icon(el, name) {
    const root = svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': true }, el);
    svg('path', { d: paths[name] }, root);
    el.prepend(root);
  }
  for (const el of document.querySelectorAll('[data-icon]')) icon(el, el.dataset.icon);
  const pages = {
    overview: 'Overview',
    web: 'Web traffic',
    features: 'Features',
    layouts: 'Layouts',
    languages: 'Languages',
    sharing: 'Transfers',
    events: 'All events',
    performance: 'Performance',
    reliability: 'Reliability',
  };
  const allSites = ['app', 'landing'];
  const available = offline && meta.site !== 'both' ? [meta.site] : allSites;
  const details = (snapshot.data || snapshot.details).map((r) => {
    let dims;
    try {
      dims = JSON.parse(r.detail ?? r.dimensions);
    } catch {
      dims = null;
    }
    return {
      ...r,
      day: r.period ?? r.day,
      dims: dims || {},
      tier: r.tier || meta.tiers?.[r.event] || 'optional',
    };
  });
  const web = snapshot.web || {
    available: false,
    days: [],
    daily: [],
    breakdowns: [],
    truncated: false,
  };
  const webReady = new Set(web.days.map((r) => r.day + '|' + r.site));
  const regions = (() => {
    try {
      return new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      return null;
    }
  })();
  function countryName(code) {
    if (code === 'XX') return 'Unknown';
    if (code === 'T1') return 'Tor network';
    try {
      return regions?.of(code) || code;
    } catch {
      return code;
    }
  }
  let from = meta.from,
    to = meta.to,
    site = meta.site,
    metric = '',
    bars = false;
  let section = Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
  const panels = {};
  function navigate(id) {
    section = id;
    metric = '';
    search = eventFilter = '';
    if (!offline) history.replaceState(null, '', '#' + id);
    closeMenu();
    render();
    document.documentElement.scrollTop = 0;
  }
  function closeMenu() {
    $('side').classList.remove('open');
    $('main').inert = false;
  }
  const pageIds = Object.keys(pages);
  $('nav').setAttribute('role', 'tablist');
  $('nav').setAttribute('aria-orientation', 'vertical');
  for (const [id, label] of Object.entries(pages)) {
    if (id === 'overview' || id === 'performance')
      $('nav').append(node('p', 'eyebrow', id === 'overview' ? 'Analytics' : 'Monitoring'));
    const btn = node('button', '', label);
    btn.type = 'button';
    btn.id = 'tab-' + id;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-controls', 'panel-' + id);
    btn.onkeydown = (e) => {
      const i = pageIds.indexOf(id);
      const targets = {
        Home: 0,
        End: -1,
        ArrowUp: i - 1,
        ArrowLeft: i - 1,
        ArrowDown: i + 1,
        ArrowRight: i + 1,
      };
      if (!Object.hasOwn(targets, e.key)) return;
      e.preventDefault();
      const next = pageIds.at(targets[e.key] % pageIds.length);
      const drawer = $('side').classList.contains('open');
      navigate(next);
      if (drawer) $('open').click();
      $('tab-' + next).focus();
    };
    icon(btn, id);
    btn.onclick = () => navigate(id);
    $('nav').append(btn);
    const panel = node('section', 'grid');
    panel.id = 'panel-' + id;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', btn.id);
    panel.setAttribute('aria-label', label);
    panels[id] = panel;
    $('reports').append(panel);
  }
  $('open').onclick = () => {
    $('side').classList.add('open');
    $('main').inert = true;
    $('close').focus();
  };
  $('close').onclick = () => {
    closeMenu();
    $('open').focus();
  };
  $('theme').onclick = () => {
    const root = document.documentElement;
    const current =
      root.style.colorScheme ||
      (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
    root.style.colorScheme = current === 'dark' ? 'light' : 'dark';
  };
  $('source').textContent = offline ? 'Offline snapshot' : 'Private dashboard';
  function dismiss() {
    document.querySelectorAll('.menu').forEach((menu) => {
      menu.open = false;
    });
  }
  document.addEventListener('click', (e) => {
    document.querySelectorAll('.menu').forEach((menu) => {
      if (!menu.contains(e.target)) menu.open = false;
    });
    if (!e.target.closest('aside,#open')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      dismiss();
      closeMenu();
    }
  });
  if (available.length === 2) $('site').add(new Option('Both sites', 'both'));
  for (const s of available) $('site').add(new Option(human(s), s));
  $('site').value = site;
  function selectRange(start, end, s) {
    if (!offline) {
      location.assign(
        '/?' + new URLSearchParams({ from: start, to: end, site: s }) + '#' + section,
      );
      return;
    }
    from = start;
    to = end;
    site = s;
    $('site').value = s;
    dismiss();
    render();
  }
  $('site').onchange = () => selectRange(from, to, $('site').value);
  for (const input of [$('from'), $('to')]) {
    if (offline) input.min = meta.from;
    input.max = offline ? meta.to : meta.today;
    input.oninput = () => $('to').setCustomValidity('');
  }
  $('range').onsubmit = (e) => {
    e.preventDefault();
    const span = $('to').valueAsNumber - $('from').valueAsNumber;
    if (span < 0 || span >= 366 * dayMs) {
      $('to').setCustomValidity('Choose a range of 1 to 366 days.');
      $('to').reportValidity();
      return;
    }
    selectRange($('from').value, $('to').value, site);
  };
  for (const length of [7, 30, 90, 365]) {
    const end = offline ? Date.parse(meta.to) : Date.parse(meta.today) - dayMs;
    const start = iso(end - (length - 1) * dayMs);
    if (offline && start < meta.from) continue;
    const btn = node('button', '', length + 'd');
    btn.type = 'button';
    btn.onclick = () => selectRange(start, iso(end), site);
    $('quick').append(btn);
  }
  $('reset').onclick = () => {
    metric = '';
    search = '';
    eventFilter = '';
    if (offline) selectRange(meta.from, meta.to, meta.site);
    else location.assign('/');
  };
  function exportLinks(rows, webRows, webGaps) {
    const isWeb = section === 'web';
    for (const format of ['csv', 'json']) {
      const link = $(format);
      if (!offline) {
        link.href =
          '/export?' +
          new URLSearchParams({ format, from, to, site, ...(isWeb ? { dataset: 'web' } : {}) });
        continue;
      }
      link.onclick = () => {
        const subset = isWeb
          ? webRows
          : rows.map(({ day, site, event, detail, estimated_events, tier }) => ({
              period: day,
              site,
              event,
              detail,
              estimated_events,
              tier,
            }));
        const quote = (v) =>
          '"' + (/^\s*[=+@-]/.test(v) ? "'" : '') + String(v).replaceAll('"', '""') + '"';
        const missing = isWeb ? webGaps : meta.missing.filter((d) => d >= from && d <= to);
        const throttled = isWeb ? [] : meta.throttled.filter((t) => inRange(t));
        const partial = !!(missing.length || throttled.length || to === meta.today);
        const columns = isWeb
          ? 'period,site,kind,key,page_views,visits,partial,missing_days'
          : 'period,site,event,detail,estimated_events,tier,partial,missing_days,throttled_days';
        const body =
          format === 'json'
            ? JSON.stringify(
                {
                  metadata: isWeb
                    ? {
                        from,
                        to,
                        site,
                        missing,
                        partial,
                        available: web.available,
                        note: meta.note,
                      }
                    : { ...meta, from, to, site, missing, throttled, partial },
                  data: subset,
                },
                null,
                2,
              )
            : [
                columns,
                ...subset.map((r) =>
                  [
                    ...Object.values(r),
                    partial,
                    missing.join(';'),
                    ...(isWeb ? [] : [throttled.map((t) => t.site + ':' + t.day).join(';')]),
                  ]
                    .map(quote)
                    .join(','),
                ),
              ].join('\n');
        link.href = URL.createObjectURL(
          new Blob([body], { type: format === 'csv' ? 'text/csv' : 'application/json' }),
        );
        const url = link.href;
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      };
      link.href = '#main';
      link.download = 'layerbench-' + (isWeb ? 'web-' : '') + from + '-' + to + '.' + format;
    }
  }
  const inRange = (r) => r.day >= from && r.day <= to && (site === 'both' || r.site === site);
  function group(rows, key) {
    const map = new Map();
    for (const row of rows) {
      const label = key(row) || 'Unknown';
      map.set(label, (map.get(label) || 0) + row.estimated_events);
    }
    return [...map].sort((a, b) => b[1] - a[1]);
  }
  function table(host, headers, rows, empty = 'No matching events.') {
    host.replaceChildren();
    if (!rows.length) {
      host.append(node('p', 'empty', empty));
      return;
    }
    const wrap = node('div', 'table-wrap');
    const el = node('table');
    const head = el.createTHead().insertRow();
    for (const h of headers) head.append(node('th', '', h));
    const body = el.createTBody();
    for (const values of rows) {
      const tr = body.insertRow();
      for (const v of values) tr.insertCell().textContent = v;
    }
    wrap.append(el);
    host.append(wrap);
  }
  function block(page, id, title, link) {
    const el = node('article', 'panel');
    const head = node('div', 'row');
    head.append(node('h2', '', title));
    if (link) {
      const btn = node('button', 'text', 'View all →');
      btn.onclick = () => navigate(link);
      head.append(btn);
    }
    const host = node('div');
    host.id = id;
    el.append(head, host);
    panels[page].append(el);
    return host;
  }
  function ranks(host, items, explore, changes = false) {
    if (!items.length) {
      host.append(node('p', 'empty', 'No matching events. Try a wider date range.'));
      return;
    }
    for (const [label, n, before, after] of items) {
      const row = node('div', changes ? 'rank change' : 'rank');
      const name = node(explore ? 'button' : 'span', explore ? 'text' : '', label);
      if (explore) {
        name.onclick = () => explore(label);
        name.title = 'Show daily trend';
      }
      row.append(name);
      const plot = svg('svg', { 'aria-hidden': true }, row);
      if (changes) {
        const size = Math.abs(n / items[0][1]) * 50;
        const direction = n > 0 ? 'up' : 'down';
        svg('line', { x1: '50%', x2: '50%', y2: 8, class: 'track' }, plot);
        svg(
          'rect',
          {
            x: (n > 0 ? 50 : 50 - size) + '%',
            width: size + '%',
            height: 8,
            rx: 2,
            class: direction,
          },
          plot,
        );
        const value = node('b', direction, (n > 0 ? '+' : '') + fmt(n));
        value.prepend(node('small', '', fmt(before) + ' → ' + fmt(after) + '  '));
        row.append(value);
      } else {
        svg('rect', { width: '100%', height: 8, rx: 4, class: 'track' }, plot);
        svg('rect', { width: pct(n, items[0][1]), height: 8, rx: 4, fill: 'currentColor' }, plot);
        row.append(node('b', '', fmt(n)));
      }
      host.append(row);
    }
  }
  function key(label, index) {
    const el = node('span', 'key', label);
    el.prepend(node('i', 'dot c' + index));
    return el;
  }
  function donut(host, items, total, unit = 'Events') {
    if (!total) {
      host.append(node('p', 'empty', 'No activity recorded for this selection.'));
      return;
    }
    const list = items.slice(0, 5);
    if (items.length > 5) list.push(['Other', items.slice(5).reduce((n, r) => n + r[1], 0)]);
    const mix = node('div', 'mix'),
      legend = node('div', 'mix-list'),
      ring = node('div', 'ring');
    const plot = svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': true }, ring);
    let offset = 0;
    list.forEach(([label, n], i) => {
      const share = (100 * n) / total;
      const gap = list.length > 1 ? Math.min(0.65, share * 0.2) : 0;
      svg(
        'circle',
        {
          cx: 60,
          cy: 60,
          r: 52,
          fill: 'none',
          stroke: 'currentColor',
          class: 'c' + i,
          'stroke-width': 13,
          pathLength: 100,
          transform: 'rotate(-90 60 60)',
          'stroke-dasharray': share - gap + ' 100',
          'stroke-dashoffset': -offset,
        },
        plot,
      );
      offset += share;
      const row = node('div', 'row');
      row.title = fmt(n) + ' ' + unit.toLowerCase();
      row.append(key(label, i), node('b', '', pct(n, total)));
      legend.append(row);
    });
    const center = node('div');
    center.append(node('b', '', fmt(total)), node('small', '', unit));
    ring.append(center);
    mix.append(ring, legend);
    host.append(mix);
  }
  const labels = {
    app_opened: 'App opens',
    landing_opened: 'Landing opens',
    feature_opened: 'Feature opens',
    layout_opened: 'Layout opens',
    page_loaded: 'Page loads',
    analysis_completed: 'Analyses',
    share_created: 'Shares created',
    share_opened: 'Shares opened',
    operation_failed: 'Failures',
    landing_cta_clicked: 'Link clicks',
    page_views: 'Page views',
    visits: 'Visits',
  };
  const titleOf = (e) => labels[e] || human(e);
  const byEvent = (rows, event) => rows.filter((r) => r.event === event);
  let eventFilter = '',
    search = '';
  function reports(rows, totals, days, explore, webView) {
    const { parts: webParts, totals: webTotals, first: webFirst, gaps: webGaps } = webView;
    const webNote = !web.available
      ? 'Page-view tables are not set up yet. Apply the page-view migration to the analytics database.'
      : 'No page views reconciled for this selection yet. Each UTC day arrives about three hours after it ends.';
    function webRank(kind, labelOf, suffix) {
      const records = webParts.filter((r) => r.kind === kind);
      const list = group(records, (r) => labelOf(r.key));
      const inspect =
        explore &&
        ((label) =>
          explore(
            label + suffix,
            records.filter((r) => labelOf(r.key) === label),
          ));
      return (host, limit) => {
        if (!list.length) host.append(node('p', 'empty', webNote));
        else ranks(host, list.slice(0, limit), inspect);
      };
    }
    const referrerName = (k) =>
      k === 'direct' ? 'Direct' : k === '(other)' ? 'Other referrers' : k;
    for (const [id, panel] of Object.entries(panels)) {
      panel.replaceChildren();
      panel.hidden = id !== section;
      $('tab-' + id).setAttribute('aria-selected', String(id === section));
      $('tab-' + id).tabIndex = id === section ? 0 : -1;
    }
    $('title').textContent = pages[section];
    const grouped = group(totals, (r) => r.event);
    const span = meta.detailsTruncated ? 0 : comparisonSpan(days);
    function ranking(event, labelOf, suffix) {
      const records = byEvent(rows, event);
      const totals = group(records, labelOf);
      const inspect =
        explore &&
        ((label) =>
          explore(
            label + suffix,
            records.filter((r) => labelOf(r) === label),
          ));
      return (host, limit) => {
        if (!span || !totals.length) return ranks(host, totals.slice(0, limit), inspect);
        const start = days.at(-2 * span).day;
        const split = days.at(-span).day;
        const before = new Map(
          group(
            records.filter((r) => r.day >= start && r.day < split),
            labelOf,
          ),
        );
        const after = new Map(
          group(
            records.filter((r) => r.day >= split),
            labelOf,
          ),
        );
        const changes = totals
          .map(([label]) => {
            const a = before.get(label) || 0,
              b = after.get(label) || 0;
            return [label, b - a, a, b];
          })
          .filter((r) => r[1])
          .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
        if (!changes.length) return ranks(host, totals.slice(0, limit), inspect);
        const toolbar = node('div', 'ranking');
        const buttons = node('div', 'switch');
        const all = node('button', '', 'Totals'),
          movers = node('button', '', 'Biggest changes');
        const caption = node('small'),
          list = node('div');
        function show(compare) {
          all.setAttribute('aria-pressed', String(!compare));
          movers.setAttribute('aria-pressed', String(compare));
          caption.textContent = compare
            ? date(start) +
              ' – ' +
              date(days.at(-span - 1).day) +
              ' vs ' +
              date(split) +
              ' – ' +
              date(to)
            : '';
          list.replaceChildren();
          ranks(list, (compare ? changes : totals).slice(0, limit), inspect, compare);
        }
        all.onclick = () => show(false);
        movers.onclick = () => show(true);
        buttons.append(all, movers);
        toolbar.append(buttons, caption);
        host.append(toolbar, list);
        show(false);
      };
    }
    const features = ranking('feature_opened', (r) => human(r.dims.feature || 'unknown'), ' opens');
    const routes = ranking('app_opened', (r) => human(r.dims.route || 'other'), ' entries');
    const layouts = ranking(
      'layout_opened',
      ({ dims: d }) =>
        d.publicId
          ? d.publicId + ' (' + (d.layoutType || 'public') + ')'
          : d.layoutType || 'Unknown',
      ' opens',
    );
    const landing = site === 'landing';
    const sources = ranking('page_loaded', (r) => human(r.dims.source || 'unknown'), ' page loads');
    (landing ? sources : features)(
      block('overview', 'top', landing ? 'Traffic sources' : 'Top features', 'features'),
      6,
    );
    donut(
      block('overview', 'mix', 'Event mix', 'events'),
      grouped.map(([e, n]) => [titleOf(e), n]),
      sum(totals),
    );
    if (!landing) {
      layouts(block('overview', 'popular', 'Top layouts', 'layouts'), 5);
      routes(block('overview', 'routes', 'Entry routes', 'features'), 5);
    }
    webRank(
      'country',
      countryName,
      ' page views',
    )(block('overview', 'web-overview', 'Top countries', 'web'), 5);
    const tiers = group(totals, (r) => r.tier || meta.tiers?.[r.event] || 'optional');
    const tier = block('overview', 'tier-mix', 'Collection tiers');
    tier.parentElement.classList.add('wide');
    ranks(
      tier,
      ['essential', 'optional']
        .map((t) => [human(t), tiers.find((r) => r[0] === t)?.[1] || 0])
        .sort((a, b) => b[1] - a[1]),
    );
    features(block('features', 'features-opened', 'Features opened'));
    routes(block('features', 'app-opened', 'App opens by route'));
    sources(block('features', 'page-sources', 'Page loads by source'));
    layouts(block('layouts', 'layouts-opened', 'Layouts opened'));
    const pair = (a, b) => (a || 'unknown') + ' · ' + (b || 'unknown');
    for (const [page, id, title, events, describe] of [
      ['features', 'landing-cta', 'Landing links', 'landing_cta_clicked', (d) => d.cta],
      ['layouts', 'layouts-created', 'New layouts', 'layout_created', (d) => d.template],
      [
        'layouts',
        'comparisons',
        'Comparisons',
        'comparison_opened',
        (d) => (d.aPublicId || d.aType) + ' vs ' + (d.bPublicId || d.bType),
      ],
      ['layouts', 'layout-saved', 'Save destinations', 'layout_saved', (d) => d.destination],
      [
        'languages',
        'languages-analysis',
        'Measurements by language',
        'analysis_completed',
        (d) => d.language,
      ],
      [
        'languages',
        'languages-corpora',
        'Corpus selections',
        'corpus_selected',
        (d) => pair(d.language, d.corpusType),
      ],
      [
        'sharing',
        'shares-table',
        'Shared links',
        'share_created share_opened',
        (d, e) => pair(titleOf(e), pair(d.route, d.layoutType)),
      ],
      [
        'sharing',
        'transfers-table',
        'Imports and exports',
        'layout_imported layout_exported',
        (d, e) => pair(titleOf(e), d.format),
      ],
      [
        'performance',
        'page-performance',
        'Page loads by source and duration',
        'page_loaded',
        (d) => pair(d.source, d.duration),
      ],
      [
        'performance',
        'analysis-performance',
        'Analysis duration',
        'analysis_completed',
        (d) => d.duration,
      ],
      [
        'reliability',
        'failures-table',
        'Failures',
        'operation_failed',
        (d) => pair(d.operation, d.category),
      ],
    ]) {
      const names = events.split(' ');
      ranks(
        block(page, id, title),
        group(
          rows.filter((r) => names.includes(r.event)),
          (r) => describe(r.dims, r.event),
        ),
      );
    }
    ranks(
      block('sharing', 'account-events', 'Account and rules'),
      grouped.filter(([e]) =>
        ['github_signin_completed', 'community_layout_submitted', 'rules_customized'].includes(e),
      ),
    );
    webRank('country', countryName, ' page views')(block('web', 'web-countries', 'Countries'), 15);
    webRank('path', (k) => k, ' page views')(block('web', 'web-pages', 'Pages'), 15);
    webRank(
      'referrer',
      referrerName,
      ' page views',
    )(block('web', 'web-referrers', 'Referrers'), 15);
    const devices = group(
      webParts.filter((r) => r.kind === 'device'),
      (r) => human(r.key),
    );
    const deviceHost = block('web', 'web-devices', 'Devices');
    if (devices.length)
      donut(
        deviceHost,
        devices,
        devices.reduce((n, r) => n + r[1], 0),
        'Page views',
      );
    else deviceHost.append(node('p', 'empty', webNote));
    const about = block('web', 'web-about', 'About these numbers');
    about.parentElement.classList.add('wide');
    about.append(
      node(
        'p',
        'muted',
        'Counted by Cloudflare Web Analytics in browsers that run its script, with no cookies or visitor identifiers. Visitors who opt out of optional analytics or send Global Privacy Control are still included; only browsers that block or do not run the script are not counted, so page views will not match app opens. A visit is a page view that arrives from another site, not a unique person. Countries come from Cloudflare, never from LayerBench events. Counts are estimates.',
      ),
    );
    block('reliability', 'web-days', 'Web traffic days').textContent = !web.available
      ? 'Page-view tables are not set up yet.'
      : !webFirst
        ? 'No page-view day has been reconciled yet.'
        : 'Reconciled from ' +
          webFirst +
          '. ' +
          (webGaps.length ? 'Missing since: ' + webGaps.join(', ') : 'No gaps in this range.');
    const missing = days.filter((d) => d.missing);
    block('reliability', 'missing-days', 'Missing days').textContent = missing.length
      ? missing.map((d) => d.day).join(', ')
      : 'Every day in the range has a reconciliation.';
    table(
      block('reliability', 'throttle-table', 'Throttling'),
      ['Day', 'Site', 'Markers'],
      meta.throttled.filter(inRange).map((t) => [t.day, t.site, t.estimated_events ?? 'Detected']),
      'No throttle markers.',
    );
    if (!offline)
      table(
        block('reliability', 'budget-table', 'Ingestion budget · last 7 days'),
        ['Day', 'Site', 'Batches'],
        snapshot.budget.map((r) => [r.day, r.site, r.batches + ' / 1000']),
        'No reservations recorded.',
      );
    const events = block('events', 'events-table', 'Event totals');
    events.parentElement.classList.add('wide');
    table(
      events,
      ['Event', 'Tier', 'Share', 'Estimate'],
      grouped.map(([e, n]) => [
        e,
        meta.tiers?.[e] || rows.find((r) => r.event === e)?.tier,
        pct(n, sum(totals)),
        fmt(n),
      ]),
      'No accepted events in this range.',
    );
    const breakdown = block('events', 'breakdown', 'Explore dimensions');
    breakdown.parentElement.classList.add('wide');
    const controls = node('div', 'filter'),
      input = node('input'),
      select = node('select'),
      clear = node('button', '', 'Clear');
    input.type = 'search';
    input.placeholder = 'Search features, layouts, languages…';
    input.setAttribute('aria-label', 'Filter dimensions');
    input.id = 'search';
    select.setAttribute('aria-label', 'Event');
    select.id = 'event';
    select.add(new Option('All events', ''));
    for (const [e] of grouped) select.add(new Option(titleOf(e), e));
    select.value = eventFilter;
    input.value = search;
    if (!select.value) select.value = '';
    const output = node('div'),
      caption = node('p', 'muted');
    function filter() {
      eventFilter = select.value;
      search = input.value;
      const items = group(
        rows.filter(
          (r) =>
            (!eventFilter || r.event === eventFilter) &&
            JSON.stringify(r.dims).toLowerCase().includes(search.trim().toLowerCase()),
        ),
        (r) =>
          JSON.stringify([
            titleOf(r.event),
            Object.entries(r.dims)
              .map(([k, v]) => k + ': ' + v)
              .join(' · ') || 'None',
            r.site,
          ]),
      );
      caption.textContent = fmt(items.reduce((n, r) => n + r[1], 0)) + ' matching events';
      table(
        output,
        ['Event', 'Dimensions', 'Site', 'Estimate'],
        items.map(([k, n]) => [...JSON.parse(k), fmt(n)]),
      );
    }
    select.onchange = input.oninput = filter;
    clear.onclick = () => {
      select.value = input.value = '';
      filter();
    };
    controls.append(select, clear, input);
    breakdown.append(controls, caption, output);
    filter();
  }
  let redraw;
  function chart(days, series) {
    const host = $('chart');
    host.replaceChildren();
    const width = host.clientWidth || 800;
    const h = width < 540 ? 175 : 215;
    const step = days.length > 1 ? Math.ceil((days.length - 1) / (width < 540 ? 3 : 7)) : 1;
    const peak = Math.max(
      1,
      ...days.map((d) => (bars ? d.app + d.landing : Math.max(d.app, d.landing))),
    );
    const unit = 10 ** Math.floor(Math.log10(peak / 4)) / 5;
    const tick = Math.max(1, Math.ceil(peak / 4 / unit) * unit);
    const max = 4 * tick;
    const left = fmt(max).length * 7 + 9;
    const right = width - 9;
    const stride = (right - left) / days.length;
    const x = (i) => left + (i + 0.5) * stride;
    const y = (n) => h * (1 - n / max);
    const plot = svg('svg', { height: h + 33, 'aria-hidden': true }, host);
    const defs = svg('defs', {}, plot);
    const hatch = svg(
      'pattern',
      { id: 'gap', patternUnits: 'userSpaceOnUse', width: 6, height: 6 },
      defs,
    );
    svg('path', { d: 'M0 6L6 0', stroke: 'var(--edge)' }, hatch);
    for (let i = 0; i <= 4; i++) {
      const yy = y(tick * i) + 1;
      svg(
        'line',
        {
          x1: left,
          x2: right,
          y1: yy,
          y2: yy,
          stroke: 'var(--edge)',
          'stroke-dasharray': i ? '4 4' : 'none',
        },
        plot,
      );
      svg('text', { x: left - 8, y: yy + 4, 'text-anchor': 'end' }, plot).textContent = fmt(
        i * tick,
      );
    }
    days.forEach((d, i) => {
      const last = i === days.length - 1;
      if (last || (i % step === 0 && (days.length - 1 - i) * stride > 65)) {
        svg(
          'text',
          {
            x: days.length === 1 ? x(i) : last ? right : i ? x(i) : left,
            y: h + 23,
            'text-anchor': days.length === 1 ? 'middle' : last ? 'end' : i ? 'middle' : 'start',
          },
          plot,
        ).textContent = date(d.day);
      }
      if (d.missing)
        svg(
          'rect',
          {
            x: x(i) - stride / 2,
            width: stride,
            height: h,
            class: 'missing-mark',
            fill: 'url(#gap)',
          },
          plot,
        );
    });
    for (const s of series) {
      const color = s === 'app' ? 'var(--blue)' : 'var(--green)';
      const gradient = svg('linearGradient', { id: s, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
      for (const [offset, opacity] of [
        [0, 0.19],
        [1, 0.01],
      ])
        svg('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }, gradient);
      let start = 0;
      days.forEach((d, i) => {
        if (d.missing) {
          start = i + 1;
          return;
        }
        if (bars) {
          const w = Math.min(44, stride * 0.7);
          const base = s === 'landing' ? d.app : 0;
          if (d[s])
            svg(
              'rect',
              {
                class: 'bar',
                x: x(i) - w / 2,
                y: y(base + d[s]),
                width: w,
                height: h - y(d[s]),
                rx: Math.min(3, w / 5),
                fill: color,
              },
              plot,
            );
        } else if (!days[i + 1] || days[i + 1].missing) {
          const line =
            'M' +
            days
              .slice(start, i + 1)
              .map((v, k) => x(start + k) + ' ' + y(v[s]))
              .join(' L');
          svg(
            'path',
            {
              d: line + ' L' + x(i) + ' ' + h + ' L' + x(start) + ' ' + h + ' Z',
              fill: 'url(#' + s + ')',
            },
            plot,
          );
          svg(
            'path',
            {
              d: line,
              fill: 'none',
              stroke: color,
              'stroke-width': 2.5,
              'stroke-linejoin': 'round',
            },
            plot,
          );
          for (let j = start; j <= i; j++) {
            if (start !== i && stride < 13 && j !== i) continue;
            svg(
              'circle',
              {
                cx: x(j),
                cy: y(days[j][s]),
                r: stride > 35 || start === i ? 3.6 : 2.3,
                stroke: 'var(--panel)',
                'stroke-width': 1.5,
                fill: color,
              },
              plot,
            );
          }
        }
      });
    }
    const guide = svg(
      'line',
      { y1: 0, y2: h, stroke: 'var(--sub)', 'stroke-dasharray': '4 3', visibility: 'hidden' },
      plot,
    );
    const tip = node('div', 'tip');
    tip.hidden = true;
    tip.setAttribute('role', 'status');
    host.append(tip);
    let position = days.length - 1;
    host.setAttribute('aria-valuemin', '1');
    host.setAttribute('aria-valuemax', String(days.length));
    host.setAttribute('aria-valuenow', String(days.length));
    function inspect(idx) {
      position = Math.min(days.length - 1, Math.max(0, idx));
      const d = days[position];
      guide.setAttribute('x1', x(position));
      guide.setAttribute('x2', x(position));
      guide.setAttribute('visibility', 'visible');
      tip.replaceChildren(node('b', '', date(d.day, true)));
      if (d.missing) tip.append('Missing day');
      else {
        for (const s of series) tip.append(node('div', '', human(s) + '  ' + fmt(d[s])));
        if (series.length === 2) tip.append(node('div', '', 'Total  ' + fmt(d.app + d.landing)));
      }
      if (d.throttled) tip.append('Throttled');
      host.setAttribute('aria-valuenow', String(position + 1));
      host.setAttribute('aria-valuetext', tip.textContent);
      tip.hidden = false;
      tip.style.left =
        Math.max(
          0,
          Math.min(
            width - tip.offsetWidth,
            x(position) + (x(position) > width / 2 ? -tip.offsetWidth - 10 : 10),
          ),
        ) + 'px';
    }
    host.onpointermove = host.onpointerdown = (e) =>
      inspect(Math.floor((e.clientX - host.getBoundingClientRect().left - left) / stride));
    host.onfocus = () => inspect(position);
    host.onpointerleave = host.onblur = (e) => {
      if (e.pointerType === 'touch') return;
      tip.hidden = true;
      guide.setAttribute('visibility', 'hidden');
    };
    host.onkeydown = (e) => {
      if (e.key === 'Escape') host.blur();
      const positions = {
        Home: 0,
        End: days.length - 1,
        ArrowRight: position + 1,
        ArrowLeft: position - 1,
        ArrowUp: position + 1,
        ArrowDown: position - 1,
      };
      if (Object.hasOwn(positions, e.key)) {
        e.preventDefault();
        inspect(positions[e.key]);
      }
    };
  }
  function comparisonSpan(days) {
    const span = Math.min(7, Math.floor(days.length / 2));
    return span &&
      !days.slice(-2 * span).some((d) => d.missing || d.throttled || d.day === meta.today)
      ? span
      : 0;
  }
  function delta(days, key) {
    const span = comparisonSpan(days);
    if (!span) return null;
    const recent = days.slice(-2 * span);
    const total = (part) => part.reduce((n, d) => n + (d.counts.get(key) || 0), 0);
    const before = total(recent.slice(0, span)),
      after = total(recent.slice(span));
    const diff = after - before;
    return {
      diff,
      text:
        !before && after
          ? '+' + fmt(after)
          : diff === 0
            ? 'Flat'
            : (diff > 0 ? '↑ ' : '↓ ') + pct(Math.abs(diff), before),
      span,
    };
  }
  function sparkline(btn, days, key) {
    const values = days.slice(-30).map((d) => d.counts.get(key) || 0);
    const max = Math.max(...values);
    if (values.length < 5 || !max || days.slice(-30).some((d) => d.missing)) return;
    const plot = svg('svg', { class: 'spark', viewBox: '0 0 90 36', 'aria-hidden': true }, btn);
    const path =
      'M' +
      values
        .map((n, i) => 1 + (i * 88) / (values.length - 1) + ' ' + (35 - (n * 32) / max))
        .join(' L');
    svg('path', { d: path + 'L89 36H1Z', fill: 'currentColor', opacity: 0.08 }, plot);
    svg(
      'path',
      {
        d: path,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 1.6,
        'stroke-linejoin': 'round',
      },
      plot,
    );
  }
  function render() {
    $('period').textContent =
      date(from, from.slice(0, 4) !== to.slice(0, 4)) + ' – ' + date(to, true);
    $('from').value = from;
    $('to').value = to;
    $('to').setCustomValidity('');
    const series = site === 'both' ? allSites : [site];
    const rows = details.filter((r) => inRange(r) && !meta.missing.includes(r.day));
    const totals = offline ? rows : snapshot.events;
    const isWeb = section === 'web';
    const webTotals = [];
    const webParts = [];
    for (const r of web.daily) {
      if (!inRange(r)) continue;
      webTotals.push(
        { day: r.day, site: r.site, event: 'page_views', estimated_events: r.page_views },
        { day: r.day, site: r.site, event: 'visits', estimated_events: r.visits },
      );
    }
    for (const r of web.breakdowns) {
      if (inRange(r) && webReady.has(r.day + '|' + r.site))
        webParts.push({
          day: r.day,
          site: r.site,
          kind: r.kind,
          key: r.key,
          estimated_events: r.page_views,
        });
    }
    const webOf = (day) => series.every((s) => webReady.has(day + '|' + s));
    const webFirst = web.days
      .filter((r) => series.includes(r.site))
      .map((r) => r.day)
      .sort()[0];
    const webMissing = [];
    for (let ms = Date.parse(from); ms <= Date.parse(to); ms += dayMs)
      if (!webOf(iso(ms))) webMissing.push(iso(ms));
    const chartRows = isWeb ? webTotals : rows;
    const chartTotals = isWeb ? webTotals : totals;
    const byDay = new Map();
    for (let ms = Date.parse(from); ms <= Date.parse(to); ms += dayMs) {
      const day = iso(ms);
      byDay.set(day, {
        day,
        counts: new Map(),
        app: 0,
        landing: 0,
        missing: isWeb ? !webOf(day) : meta.missing.includes(day),
        throttled: !isWeb && meta.throttled.some((t) => inRange(t) && t.day === day),
      });
    }
    const days = [...byDay.values()];
    const missing = days.filter((d) => d.missing).length;
    const throttled = days.filter((d) => d.throttled).length;
    const known = days.length - missing;
    const warnings = [];
    const gaps = isWeb ? webMissing.filter((d) => webFirst && d > webFirst).length : missing;
    if (gaps) warnings.push(gaps + ' missing');
    if (throttled) warnings.push(throttled + ' throttled');
    if (to === meta.today) warnings.push('Includes today (partial)');
    if (isWeb && !web.available) warnings.push('Page-view tables not set up');
    else if (isWeb && web.truncated)
      warnings.push('Breakdowns limited to the first days. Shorten the range.');
    if (!isWeb && meta.detailsTruncated)
      warnings.push(
        'Breakdowns and exports limited to ' + fmt(meta.detailLimit) + ' rows. Shorten the range.',
      );
    $('status').className = warnings.length ? 'warn' : '';
    $('status').textContent = [
      isWeb
        ? webFirst
          ? known + ' days of page views since ' + date(webFirst, true)
          : 'No page-view days reconciled yet'
        : known + ' of ' + days.length + ' days reconciled',
      ...warnings,
      'UTC',
    ].join(' · ');
    icon($('status'), warnings.length ? 'warn' : 'check');
    for (const r of chartRows) {
      const counts = byDay.get(r.day)?.counts;
      if (counts) counts.set(r.event, (counts.get(r.event) || 0) + r.estimated_events);
    }
    for (const r of isWeb ? chartRows : offline ? rows : snapshot.daily) {
      const d = byDay.get(r.day);
      if (d) d.counts.set('', (d.counts.get('') || 0) + r.estimated_events);
    }
    const focus = {
      layouts: ['layout_opened', 'layout_created', 'layout_saved'],
      features: ['feature_opened', 'app_opened', 'landing_cta_clicked'],
      languages: ['analysis_completed', 'corpus_selected', 'comparison_opened'],
      sharing: ['share_created', 'layout_imported', 'layout_exported'],
      reliability: ['operation_failed', 'github_signin_completed', 'share_opened'],
      performance: ['page_loaded', 'analysis_completed', 'operation_failed'],
    };
    const choices = isWeb
      ? ['page_views', 'visits']
      : [
          '',
          ...(site === 'landing'
            ? ['landing_opened', 'page_loaded', 'landing_cta_clicked']
            : focus[section] || ['app_opened', 'feature_opened', 'layout_opened']),
        ];
    if (!metric && (isWeb || focus[section])) metric = isWeb ? choices[0] : choices[1];
    if (!choices.includes(metric) || (!isWeb && meta.detailsTruncated)) metric = '';
    let selection;
    $('metrics').replaceChildren();
    for (const k of choices) {
      const n = sum(k ? byEvent(chartTotals, k) : chartTotals);
      const btn = node('button', 'stat', k ? titleOf(k) : 'Estimated events');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(metric === k));
      btn.disabled = !!(!isWeb && meta.detailsTruncated && k);
      btn.append(node('b', '', known ? fmt(n) : 'N/A'));
      const change = btn.disabled ? null : delta(days, k);
      const sub = node('small');
      if (change) {
        sub.append(
          node('strong', change.diff > 0 ? 'up' : change.diff < 0 ? 'down' : '', change.text),
          ' last ' + change.span + 'd vs prior',
        );
        btn.title =
          'Last ' + change.span + ' days compared with the preceding ' + change.span + ' days';
      } else sub.textContent = known ? fmt(n / known) + ' per reported day' : 'Awaiting data';
      btn.append(sub);
      if (!btn.disabled) sparkline(btn, days, k);
      btn.onclick = () => {
        selection = undefined;
        metric = k;
        draw();
        for (const el of $('metrics').children) el.setAttribute('aria-pressed', String(el === btn));
      };
      $('metrics').append(btn);
    }
    if (isWeb) {
      const views = sum(byEvent(webTotals, 'page_views'));
      const visits = sum(byEvent(webTotals, 'visits'));
      const countries = group(
        webParts.filter((r) => r.kind === 'country'),
        (r) => r.key,
      );
      for (const [title, value, note] of [
        [
          'Countries',
          known ? fmt(countries.length) : 'N/A',
          countries.length
            ? 'Top: ' + countryName(countries[0][0]) + ' ' + pct(countries[0][1], views)
            : 'No countries yet',
        ],
        [
          'Pages per visit',
          known && visits ? (views / visits).toFixed(2) : 'N/A',
          'Page views ÷ visits',
        ],
      ]) {
        const btn = node('button', 'stat', title);
        btn.type = 'button';
        btn.disabled = true;
        btn.append(node('b', '', value), node('small', '', note));
        $('metrics').append(btn);
      }
    }
    function draw() {
      for (const d of days) {
        d.app = 0;
        d.landing = 0;
      }
      const source =
        selection?.records ??
        (metric ? byEvent(chartRows, metric) : offline ? rows : snapshot.daily);
      for (const r of source) {
        const d = byDay.get(r.day);
        if (d && !d.missing) d[r.site] += r.estimated_events;
      }
      $('chart-title').textContent = selection
        ? selection.label + ' by day'
        : metric
          ? titleOf(metric) + ' by day'
          : 'Daily activity';
      $('site-mix').replaceChildren(
        ...series.map((s) =>
          key(human(s) + ' ' + fmt(sum(source.filter((r) => r.site === s))), allSites.indexOf(s)),
        ),
      );
      const best = days
        .filter((d) => !d.missing)
        .sort((a, b) => b.app + b.landing - a.app - a.landing)[0];
      $('summary').textContent = !best
        ? 'No reconciled days. Try another range.'
        : best.app + best.landing
          ? (series.length === 2 ? 'Combined peak: ' : 'Peak: ') +
            fmt(best.app + best.landing) +
            ' on ' +
            date(best.day) +
            ' · ' +
            fmt(sum(source) / known) +
            ' per reported day'
          : 'No matching events in reported days.';
      $('bars').setAttribute('aria-pressed', String(bars));
      $('lines').setAttribute('aria-pressed', String(!bars));
      chart(days, series);
      table(
        $('daily-table'),
        ['UTC', ...series.map(human), 'Coverage'],
        days.map((d) => [
          d.day,
          ...series.map((s) => (d.missing ? '?' : fmt(d[s]))),
          (d.missing ? 'Missing' : 'Reconciled') + (d.throttled ? ' · Throttled' : ''),
        ]),
      );
    }
    bars = known < 5;
    $('lines').onclick = () => {
      bars = false;
      draw();
    };
    $('bars').onclick = () => {
      bars = true;
      draw();
    };
    redraw = () => chart(days, series);
    draw();
    reports(
      rows,
      totals,
      days,
      (isWeb ? web.truncated : meta.detailsTruncated)
        ? undefined
        : (label, records) => {
            selection = { label, records };
            metric = '';
            for (const el of $('metrics').children) el.setAttribute('aria-pressed', 'false');
            draw();
            $('chart-title').scrollIntoView?.({ block: 'center' });
          },
      {
        parts: webParts,
        totals: webTotals,
        first: webFirst,
        gaps: webMissing.filter((d) => webFirst && d > webFirst),
      },
    );
    exportLinks(
      rows,
      [
        ...web.daily
          .filter((r) => inRange(r))
          .map((r) => ({
            period: r.day,
            site: r.site,
            kind: 'total',
            key: '',
            page_views: r.page_views,
            visits: r.visits,
          })),
        ...web.breakdowns
          .filter((r) => inRange(r))
          .map((r) => ({
            period: r.day,
            site: r.site,
            kind: r.kind,
            key: r.key,
            page_views: r.page_views,
            visits: r.visits,
          })),
      ],
      webMissing,
    );
  }
  $('show-days').onclick = () => {
    $('daily-table').hidden = !$('daily-table').hidden;
    $('show-days').setAttribute('aria-expanded', String(!$('daily-table').hidden));
    $('show-days').textContent = $('daily-table').hidden ? 'Daily totals' : 'Hide totals';
  };
  window.addEventListener('resize', () => {
    closeMenu();
    redraw();
  });
  render();
})();
`;

// biome-ignore lint/complexity/noUselessStringRaw: a backslash added later must stay as written.
export const template = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>LayerBench Analytics</title>
<style nonce="NONCE">
${style}</style>
</head>
<body>
${markup}<script type="application/json" id="snapshot">"SNAPSHOT"</script>
<script nonce="NONCE">${script}</script>
</body>
</html>
`;

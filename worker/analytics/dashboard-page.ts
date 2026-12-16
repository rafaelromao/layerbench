import type { DashboardData } from './dashboard.js';

const CSS = `
:root {
  color-scheme: light dark;
  --bg: oklch(97.8% 0.004 250);
  --surface: oklch(99.2% 0.002 250);
  --surface-2: oklch(95.4% 0.006 250);
  --border: oklch(88.5% 0.009 250);
  --border-strong: oklch(80% 0.012 250);
  --text: oklch(24% 0.018 250);
  --muted: oklch(48% 0.018 250);
  --faint: oklch(62% 0.014 250);
  --link: oklch(49% 0.16 255);
  --accent: oklch(55% 0.17 255);
  --accent-soft: oklch(92% 0.035 255);
  --app: oklch(55% 0.17 255);
  --landing: oklch(63% 0.14 165);
  --warning: oklch(58% 0.15 65);
  --warning-bg: oklch(96% 0.035 80);
  --error: oklch(54% 0.19 25);
  --error-bg: oklch(96% 0.025 25);
  --track: oklch(90% 0.008 250);
  --missing: oklch(94% 0.018 25);
  --radius: 0.5rem;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: oklch(23% 0.015 252);
    --surface: oklch(27% 0.016 252);
    --surface-2: oklch(20% 0.014 252);
    --border: oklch(35% 0.018 252);
    --border-strong: oklch(43% 0.02 252);
    --text: oklch(94% 0.01 250);
    --muted: oklch(74% 0.016 250);
    --faint: oklch(60% 0.016 250);
    --link: oklch(78% 0.12 255);
    --accent: oklch(70% 0.15 255);
    --accent-soft: oklch(33% 0.055 255);
    --app: oklch(67% 0.15 255);
    --landing: oklch(72% 0.13 165);
    --warning: oklch(78% 0.14 75);
    --warning-bg: oklch(29% 0.045 75);
    --error: oklch(75% 0.14 25);
    --error-bg: oklch(29% 0.045 25);
    --track: oklch(34% 0.016 252);
    --missing: oklch(31% 0.03 25);
  }
}
* { box-sizing: border-box; }
html { background: var(--bg); color: var(--text); }
body { margin: 0; font-size: 15px; line-height: 1.45; font-variant-numeric: tabular-nums; }
a { color: var(--link); text-decoration-thickness: 1px; text-underline-offset: 2px; }
a:hover { text-decoration-thickness: 2px; }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}
.skip { position: absolute; left: -999px; top: 0; background: var(--surface); padding: 0.5rem 0.75rem; z-index: 10; }
.skip:focus { left: 0.75rem; top: 0.75rem; }
.topbar { border-bottom: 1px solid var(--border); background: var(--surface-2); }
.bar { max-width: 1320px; margin: 0 auto; padding: 0.9rem 1.5rem; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.5rem 1.5rem; }
.brand { display: flex; align-items: baseline; gap: 0.65rem; }
.brand strong { font-size: 1.05rem; letter-spacing: -0.01em; }
.brand span { color: var(--muted); font-size: 0.85rem; }
.top-links { display: flex; gap: 1rem; font-size: 0.85rem; }
main { max-width: 1320px; margin: 0 auto; padding: 1.25rem 1.5rem 3rem; }
h1, h2, h3 { margin: 0; font-weight: 650; letter-spacing: -0.01em; }
h2 { font-size: 1.05rem; }
h3 { font-size: 0.9rem; color: var(--muted); font-weight: 600; }
p { margin: 0; }
.filters { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid var(--border); }
.filter-form { display: flex; flex-wrap: wrap; align-items: end; gap: 0.65rem; }
.field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.78rem; color: var(--muted); }
input[type="date"], select { font: inherit; font-size: 0.85rem; color: var(--text); background: var(--surface); border: 1px solid var(--border-strong); border-radius: 0.3rem; padding: 0.38rem 0.5rem; min-height: 2rem; }
button, .button-link { font: inherit; font-size: 0.85rem; font-weight: 550; border: 1px solid var(--border-strong); border-radius: 0.3rem; padding: 0.42rem 0.7rem; background: var(--surface); color: var(--text); cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; min-height: 2rem; }
button:hover, .button-link:hover { background: var(--surface-2); }
button.primary { background: var(--accent); border-color: var(--accent); color: oklch(98% 0.01 255); }
button.primary:hover { filter: brightness(1.06); }
.quick { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; font-size: 0.82rem; }
.quick a { padding: 0.25rem 0.45rem; border-radius: 0.25rem; color: var(--muted); text-decoration: none; }
.quick a:hover { background: var(--surface-2); color: var(--text); }
.quick a[aria-current="true"] { background: var(--accent-soft); color: var(--text); font-weight: 600; }
.export-links { display: flex; align-items: center; gap: 0.45rem; }
.notices { display: grid; gap: 0.5rem; margin-top: 1rem; }
.notice { border: 1px solid var(--warning); background: var(--warning-bg); border-radius: var(--radius); padding: 0.55rem 0.7rem; font-size: 0.84rem; }
.notice.error { border-color: var(--error); background: var(--error-bg); }
.stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin: 1.15rem 0 0; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
.stat { padding: 0.85rem 1rem 0.8rem 0; }
.stat + .stat { padding-left: 1rem; border-left: 1px solid var(--border); }
.stat dt { color: var(--muted); font-size: 0.78rem; }
.stat dd { margin: 0.1rem 0 0; font-size: 1.65rem; font-weight: 650; letter-spacing: -0.025em; line-height: 1.15; }
.stat small { display: block; margin-top: 0.18rem; color: var(--muted); font-size: 0.75rem; }
.chart-panel { margin-top: 1.25rem; }
.section-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.5rem 1rem; margin-bottom: 0.45rem; }
.legend { display: flex; flex-wrap: wrap; gap: 0.85rem; color: var(--muted); font-size: 0.78rem; }
.legend span { display: inline-flex; align-items: center; gap: 0.3rem; }
.swatch { width: 0.65rem; height: 0.65rem; border-radius: 2px; display: inline-block; background: var(--app); }
.swatch.landing { background: var(--landing); }
.swatch.missing { background: var(--missing); }
.stack { margin-top: 1rem; }
.note-text { margin-top: 0.75rem; }
.chart-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
svg.chart { display: block; width: 100%; min-width: 760px; height: auto; }
.chart text { fill: var(--muted); font-size: 10px; }
.chart .grid { stroke: var(--border); stroke-width: 1; }
.chart .baseline { stroke: var(--border-strong); stroke-width: 1; }
.chart .bar-app { fill: var(--app); }
.chart .bar-landing { fill: var(--landing); }
.chart rect.bar:hover { opacity: 0.78; }
.chart .missing-mark { fill: var(--missing); }
.chart .missing-label { fill: var(--error); font-size: 9px; }
.tabs { display: flex; flex-wrap: wrap; gap: 0.15rem; margin-top: 1.35rem; border-bottom: 1px solid var(--border); }
.tabs button { border: 0; border-bottom: 2px solid transparent; border-radius: 0; background: transparent; color: var(--muted); padding: 0.55rem 0.75rem; margin-bottom: -1px; }
.tabs button:hover { color: var(--text); background: var(--surface-2); }
.tabs button[aria-selected="true"] { color: var(--text); border-bottom-color: var(--accent); font-weight: 650; }
.tab-panel { padding-top: 1.1rem; }
.tab-panel[hidden] { display: none; }
.two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.1rem 1.4rem; }
.block { min-width: 0; padding-top: 0.9rem; border-top: 1px solid var(--border); }
.block:first-child { padding-top: 0; border-top: 0; }
.block > h3 { margin-bottom: 0.45rem; }
.table-wrap { overflow-x: auto; }
.data-table { width: 100%; min-width: 34rem; border-collapse: collapse; font-size: 0.85rem; }
.data-table th { text-align: left; color: var(--muted); font-weight: 550; font-size: 0.78rem; padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--border-strong); white-space: nowrap; }
.data-table td { padding: 0.38rem 0.5rem; border-bottom: 1px solid var(--border); vertical-align: top; overflow-wrap: anywhere; }
.data-table tr:last-child td { border-bottom: 0; }
.data-table th.num, .data-table td.num { text-align: right; white-space: nowrap; }
.data-table td.bar-cell { min-width: 8.5rem; }
.bar-cell progress { display: block; width: 100%; height: 0.38rem; margin-top: 0.2rem; accent-color: var(--accent); }
.bar-cell .bar-value { display: block; text-align: right; }
.tag { display: inline-block; font-size: 0.72rem; border: 1px solid var(--border-strong); border-radius: 999px; padding: 0 0.4rem; color: var(--muted); white-space: nowrap; }
.empty { color: var(--muted); font-size: 0.84rem; padding: 0.5rem 0 0.2rem; }
.mix-list { display: grid; gap: 0.45rem; }
.mix-row { display: grid; grid-template-columns: 7rem 1fr 5.5rem; align-items: center; gap: 0.55rem; font-size: 0.84rem; }
.mix-row progress { width: 100%; height: 0.42rem; accent-color: var(--accent); }
.mix-row .num { text-align: right; }
.days-list { font-size: 0.84rem; color: var(--muted); }
.day-chip { display: inline-block; margin: 0 0.25rem 0.25rem 0; padding: 0.05rem 0.35rem; border: 1px solid var(--border); border-radius: 0.25rem; background: var(--surface); color: var(--text); }
details.daily-details { margin-top: 0.45rem; font-size: 0.84rem; color: var(--muted); }
details.daily-details summary { cursor: pointer; width: fit-content; }
details.daily-details .data-table { margin-top: 0.4rem; }
footer { margin-top: 1.6rem; padding-top: 0.8rem; border-top: 1px solid var(--border); color: var(--muted); font-size: 0.78rem; }
footer p + p { margin-top: 0.25rem; }
@media (max-width: 800px) {
  .bar, main { padding-left: 1rem; padding-right: 1rem; }
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stat:nth-child(3) { padding-left: 0; border-left: 0; }
  .stat:nth-child(n+3) { border-top: 1px solid var(--border); }
  .two-col { grid-template-columns: 1fr; }
  .mix-row { grid-template-columns: 5.5rem 1fr 4.5rem; }
}
@media print {
  .filters, .top-links, .export-links { display: none; }
  body { background: white; color: black; }
}
`;

const CLIENT = `
(function () {
  'use strict';
  var DATA = JSON.parse(document.getElementById('dashboard-data').textContent);
  var SVG = 'http://www.w3.org/2000/svg';
  function $(id) { return document.getElementById(id); }
  function fmt(value) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '0';
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function svg(tag, attrs) {
    var node = document.createElementNS(SVG, tag);
    if (attrs) for (var key in attrs) node.setAttribute(key, String(attrs[key]));
    return node;
  }
  function parseDimensions(row) {
    try {
      var value = JSON.parse(row.dimensions);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (_) {
      return {};
    }
  }
  function tierOf(event) {
    return DATA.meta.tiers[event] || 'optional';
  }
  function dataRows(events) {
    var wanted = new Set(events);
    return DATA.details.filter(function (row) { return wanted.has(row.event); });
  }
  function group(events, keyFn) {
    var map = new Map();
    dataRows(events).forEach(function (row) {
      var key = keyFn(row, parseDimensions(row));
      if (key === null || key === undefined || key === '') return;
      map.set(key, (map.get(key) || 0) + row.estimated_events);
    });
    return Array.from(map.entries())
      .map(function (entry) { return { label: String(entry[0]), value: entry[1] }; })
      .sort(function (a, b) { return b.value - a.value || a.label.localeCompare(b.label); });
  }
  function renderTable(hostId, headers, rows, options) {
    options = options || {};
    var host = $(hostId);
    if (!host) return;
    host.replaceChildren();
    if (!rows.length) {
      host.appendChild(make('p', 'empty', options.empty || 'No matching events in this range.'));
      return;
    }
    var wrap = make('div', 'table-wrap');
    var table = make('table', 'data-table');
    var head = make('thead');
    var tr = make('tr');
    headers.forEach(function (header, index) {
      var th = make('th', index > 0 && options.numFrom && index >= options.numFrom ? 'num' : '', header);
      tr.appendChild(th);
    });
    head.appendChild(tr);
    table.appendChild(head);
    var body = make('tbody');
    var max = 0;
    if (options.barColumn !== undefined) {
      rows.forEach(function (row) { max = Math.max(max, Number(row[options.barColumn]) || 0); });
    }
    rows.forEach(function (row) {
      var line = make('tr');
      row.forEach(function (cell, index) {
        var isNum = typeof cell === 'number';
        if (options.barColumn === index) {
          var td = make('td', 'num bar-cell');
          td.appendChild(make('span', 'bar-value', fmt(cell)));
          var progress = document.createElement('progress');
          progress.max = max || 1;
          progress.value = Number(cell) || 0;
          if (max <= 0) progress.value = 0;
          td.appendChild(progress);
          line.appendChild(td);
        } else {
          var cellNode = make('td', isNum && options.numFrom && index >= options.numFrom ? 'num' : '');
          if (isNum) cellNode.textContent = fmt(cell);
          else if (cell && typeof cell === 'object' && cell.tag) {
            var tag = make('span', 'tag', cell.text);
            cellNode.appendChild(tag);
          } else cellNode.textContent = String(cell);
          line.appendChild(cellNode);
        }
      });
      body.appendChild(line);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    host.appendChild(wrap);
  }
  function renderGroups(hostId, events, keyFn, label, empty) {
    var rows = group(events, keyFn).map(function (row) { return [row.label, row.value]; });
    renderTable(hostId, [label, 'Estimated events'], rows, { numFrom: 1, barColumn: 1, empty: empty });
  }
  function renderEventsTable() {
    var map = new Map();
    DATA.events.forEach(function (row) {
      var item = map.get(row.event) || { app: 0, landing: 0 };
      item[row.site] += row.estimated_events;
      map.set(row.event, item);
    });
    var headers = ['Event'];
    var showBoth = DATA.meta.site === 'both';
    if (showBoth) headers.push('App', 'Landing');
    else headers.push(DATA.meta.site === 'app' ? 'App' : 'Landing');
    headers.push('Total', 'Tier');
    var rows = Array.from(map.entries()).map(function (entry) {
      var name = entry[0];
      var item = entry[1];
      var total = item.app + item.landing;
      var row = [name];
      if (showBoth) row.push(item.app, item.landing);
      else row.push(DATA.meta.site === 'app' ? item.app : item.landing);
      row.push(total, { tag: true, text: tierOf(name) });
      return row;
    }).sort(function (a, b) {
      return Number(b[b.length - 2]) - Number(a[a.length - 2]);
    });
    renderTable('events-table', headers, rows, { numFrom: 1, empty: 'No accepted events in this range.' });
  }
  function renderMix(hostId, items, total) {
    var host = $(hostId);
    if (!host) return;
    host.replaceChildren();
    if (!items.length || total <= 0) {
      host.appendChild(make('p', 'empty', 'No events in this range.'));
      return;
    }
    var max = Math.max.apply(null, items.map(function (item) { return item.value; }));
    var list = make('div', 'mix-list');
    items.forEach(function (item) {
      var row = make('div', 'mix-row');
      row.appendChild(make('span', '', item.label));
      var progress = document.createElement('progress');
      progress.max = max || 1;
      progress.value = item.value;
      row.appendChild(progress);
      row.appendChild(make('span', 'num', fmt(item.value) + ' · ' + Math.round(item.value / total * 100) + '%'));
      list.appendChild(row);
    });
    host.appendChild(list);
  }
  function renderOverview() {
    renderEventsTable();
    var siteTotals = { app: 0, landing: 0 };
    DATA.events.forEach(function (row) { siteTotals[row.site] += row.estimated_events; });
    var total = siteTotals.app + siteTotals.landing;
    var siteItems = [];
    if (DATA.meta.site === 'both' || DATA.meta.site === 'app') siteItems.push({ label: 'App', value: siteTotals.app });
    if (DATA.meta.site === 'both' || DATA.meta.site === 'landing') siteItems.push({ label: 'Landing', value: siteTotals.landing });
    renderMix('site-mix', siteItems, total);
    var tierTotals = { essential: 0, optional: 0 };
    DATA.events.forEach(function (row) {
      var tier = tierOf(row.event) === 'essential' ? 'essential' : 'optional';
      tierTotals[tier] += row.estimated_events;
    });
    renderMix('tier-mix', [
      { label: 'Essential', value: tierTotals.essential },
      { label: 'Optional', value: tierTotals.optional }
    ], total);
  }
  function renderFeatures() {
    renderGroups('features-opened', ['feature_opened'], function (row, dims) { return dims.feature; }, 'Feature', 'No feature openings recorded.');
    renderGroups('app-opened', ['app_opened'], function (row, dims) { return dims.route; }, 'Route', 'No app opens recorded.');
    renderGroups('landing-cta', ['landing_cta_clicked'], function (row, dims) { return dims.cta; }, 'CTA', 'No landing CTA clicks recorded.');
    renderGroups('page-sources', ['page_loaded'], function (row, dims) { return dims.source; }, 'Source', 'No page load events recorded.');
  }
  function renderLayouts() {
    renderGroups('layouts-opened', ['layout_opened'], function (row, dims) {
      if (dims.publicId) return dims.publicId + ' (' + (dims.layoutType || 'public') + ')';
      return dims.layoutType || 'unknown';
    }, 'Layout', 'No layout openings recorded.');
    renderGroups('layouts-created', ['layout_created'], function (row, dims) { return dims.template; }, 'Template', 'No layout creations recorded.');
    renderGroups('comparisons', ['comparison_opened'], function (row, dims) {
      var a = dims.aPublicId || dims.aType || 'unknown';
      var b = dims.bPublicId || dims.bType || 'unknown';
      return a + ' vs ' + b;
    }, 'Comparison', 'No comparisons recorded.');
    renderGroups('layout-saved', ['layout_saved'], function (row, dims) { return dims.destination; }, 'Destination', 'No saves recorded.');
  }
  function renderLanguages() {
    renderGroups('languages-analysis', ['analysis_completed'], function (row, dims) { return dims.language; }, 'Language', 'No language measurements recorded.');
    renderGroups('languages-corpora', ['corpus_selected'], function (row, dims) {
      return (dims.language || 'unknown') + ' · ' + (dims.corpusType || 'unknown');
    }, 'Language and corpus', 'No corpus selections recorded.');
  }
  function renderSharing() {
    var shareRows = group(['share_created', 'share_opened'], function (row, dims) {
      return row.event + ' · ' + (dims.route || 'unknown') + ' · ' + (dims.layoutType || 'unknown');
    }).map(function (row) { return [row.label, row.value]; });
    renderTable('shares-table', ['Share event', 'Estimated events'], shareRows, { numFrom: 1, barColumn: 1, empty: 'No share events recorded.' });
    var transferRows = group(['layout_imported', 'layout_exported'], function (row, dims) {
      return row.event + ' · ' + (dims.format || 'unknown');
    }).map(function (row) { return [row.label, row.value]; });
    renderTable('transfers-table', ['Transfer event', 'Estimated events'], transferRows, { numFrom: 1, barColumn: 1, empty: 'No import or export events recorded.' });
    var map = new Map();
    DATA.events.forEach(function (row) { map.set(row.event, (map.get(row.event) || 0) + row.estimated_events); });
    var accountEvents = ['github_signin_completed', 'community_layout_submitted', 'rules_customized'];
    var accountRows = accountEvents.map(function (name) { return [name, map.get(name) || 0]; });
    renderTable('account-events', ['Event', 'Estimated events'], accountRows, { numFrom: 1, barColumn: 1, empty: 'No account events recorded.' });
  }
  function renderPerformance() {
    renderGroups('page-performance', ['page_loaded'], function (row, dims) {
      return (dims.source || 'unknown') + ' · ' + (dims.duration || 'unknown');
    }, 'Source and duration', 'No page load events recorded.');
    renderGroups('analysis-performance', ['analysis_completed'], function (row, dims) { return dims.duration; }, 'Duration', 'No language measurements recorded.');
  }
  function renderReliability() {
    renderGroups('failures-table', ['operation_failed'], function (row, dims) {
      return (dims.operation || 'unknown') + ' · ' + (dims.category || 'unknown');
    }, 'Operation and category', 'No failures recorded.');
    var throttleRows = DATA.meta.throttled.map(function (row) { return [row.day, row.site, row.estimated_events]; });
    renderTable('throttle-table', ['Day', 'Site', 'Markers'], throttleRows, { numFrom: 2, empty: 'No throttle markers in this range.' });
    var missingHost = $('missing-days');
    if (missingHost) {
      missingHost.replaceChildren();
      if (!DATA.meta.missing.length) {
        missingHost.appendChild(make('p', 'empty', 'Every day in the range has a reconciliation.'));
      } else {
        var list = make('div', 'days-list');
        DATA.meta.missing.forEach(function (day) {
          list.appendChild(make('span', 'day-chip', day));
        });
        missingHost.appendChild(list);
      }
    }
    var budgetRows = DATA.budget.map(function (row) { return [row.day, row.site, row.batches + ' / 1000']; });
    renderTable('budget-table', ['Day', 'Site', 'Reserved slots'], budgetRows, { empty: 'No budget reservations recorded in the last seven days of the range.' });
  }
  function renderChart() {
    var host = $('chart');
    if (!host) return;
    host.replaceChildren();
    var days = [];
    var byKey = new Map();
    DATA.daily.forEach(function (row) { byKey.set(row.day + ':' + row.site, row.estimated_events); });
    var start = Date.parse(DATA.meta.from + 'T00:00:00Z');
    var end = Date.parse(DATA.meta.to + 'T00:00:00Z');
    for (var ms = start; ms <= end; ms += 86400000) days.push(new Date(ms).toISOString().slice(0, 10));
    var missing = new Set(DATA.meta.missing);
    var sites = DATA.meta.site === 'both' ? ['app', 'landing'] : [DATA.meta.site];
    var totals = days.map(function (day) {
      return sites.reduce(function (sum, site) { return sum + (byKey.get(day + ':' + site) || 0); }, 0);
    });
    var max = Math.max.apply(null, totals.concat([1]));
    var width = 920;
    var height = 270;
    var left = 46;
    var right = 12;
    var top = 12;
    var bottom = 30;
    var plotW = width - left - right;
    var plotH = height - top - bottom;
    var chart = svg('svg', { viewBox: '0 0 ' + width + ' ' + height, class: 'chart', role: 'img', 'aria-label': 'Daily estimated events from ' + DATA.meta.from + ' to ' + DATA.meta.to });
    for (var t = 0; t <= 4; t++) {
      var value = max * t / 4;
      var y = top + plotH - (value / max) * plotH;
      chart.appendChild(svg('line', { x1: left, x2: width - right, y1: y, y2: y, class: t === 0 ? 'baseline' : 'grid' }));
      var label = svg('text', { x: left - 6, y: y + 3, 'text-anchor': 'end' });
      label.textContent = fmt(Math.round(value * 100) / 100);
      chart.appendChild(label);
    }
    var slot = plotW / days.length;
    var barW = Math.max(1, slot * 0.72);
    var labelEvery = Math.max(1, Math.ceil(days.length / 7));
    days.forEach(function (day, index) {
      var x = left + index * slot + (slot - barW) / 2;
      if (missing.has(day)) {
        var mark = svg('rect', { x: left + index * slot, y: top, width: slot, height: plotH, class: 'missing-mark' });
        var markTitle = svg('title');
        markTitle.textContent = day + ': missing reconciliation';
        mark.appendChild(markTitle);
        chart.appendChild(mark);
      }
      var total = totals[index];
      var stack = 0;
      sites.forEach(function (site) {
        var value = byKey.get(day + ':' + site) || 0;
        if (value <= 0) return;
        var h = value / max * plotH;
        var y = top + plotH - (stack + value) / max * plotH;
        var rect = svg('rect', { x: x, y: y, width: barW, height: Math.max(h, 0.5), class: 'bar bar-' + site, rx: Math.min(1.5, barW / 3) });
        var title = svg('title');
        title.textContent = day + ' · ' + site + ': ' + fmt(value) + ' estimated events';
        rect.appendChild(title);
        chart.appendChild(rect);
        stack += value;
      });
      if (index % labelEvery === 0 || index === days.length - 1) {
        var text = svg('text', { x: left + index * slot + slot / 2, y: height - 9, 'text-anchor': 'middle' });
        text.textContent = day.slice(5);
        chart.appendChild(text);
      }
      if (total > 0) {
        var topRect = svg('rect', { x: x, y: top + plotH - (total / max) * plotH, width: barW, height: 0, fill: 'transparent' });
        var topTitle = svg('title');
        topTitle.textContent = day + ': ' + fmt(total) + ' estimated events';
        topRect.appendChild(topTitle);
        chart.appendChild(topRect);
      }
    });
    host.appendChild(chart);
    var dailyHost = $('daily-table');
    if (dailyHost) {
      var daySet = new Set(DATA.days.map(function (row) { return row.day; }));
      var dailyRows = days.map(function (day) {
        var values = sites.map(function (site) { return byKey.get(day + ':' + site) || 0; });
        var total = values.reduce(function (a, b) { return a + b; }, 0);
        var status = !daySet.has(day) ? 'Missing' : (total > 0 ? 'Reconciled' : 'Reconciled (zero)');
        return [day].concat(values.map(function (value) { return fmt(value); }), [fmt(total), status]);
      });
      var headers = ['Day'].concat(sites.map(function (site) { return site === 'app' ? 'App' : 'Landing'; }), ['Total', 'Status']);
      renderTable('daily-table', headers, dailyRows, { numFrom: 1 });
    }
  }
  function setupTabs() {
    var buttons = Array.from(document.querySelectorAll('.tabs [role="tab"]'));
    function activate(name, focus) {
      buttons.forEach(function (button) {
        var active = button.getAttribute('data-tab') === name;
        button.setAttribute('aria-selected', active ? 'true' : 'false');
        button.tabIndex = active ? 0 : -1;
        var panel = $('panel-' + button.getAttribute('data-tab'));
        if (panel) panel.hidden = !active;
        if (active && focus) button.focus();
      });
      if (location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
    }
    buttons.forEach(function (button, index) {
      button.addEventListener('click', function () { activate(button.getAttribute('data-tab'), false); });
      button.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
        event.preventDefault();
        var next = index;
        if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
        if (event.key === 'ArrowLeft') next = (index - 1 + buttons.length) % buttons.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = buttons.length - 1;
        activate(buttons[next].getAttribute('data-tab'), true);
      });
    });
    var initial = location.hash.slice(1);
    if (buttons.some(function (button) { return button.getAttribute('data-tab') === initial; })) activate(initial, false);
  }
  renderChart();
  renderOverview();
  renderFeatures();
  renderLayouts();
  renderLanguages();
  renderSharing();
  renderPerformance();
  renderReliability();
  setupTabs();
})();
`;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function formatCount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const [whole, fraction] = String(rounded).split('.');
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${withCommas}.${fraction}` : withCommas;
}

export function renderDashboardPage(data: DashboardData, nonce: string): string {
  const total = data.events.reduce((sum, row) => sum + row.estimated_events, 0);
  const rangeDays =
    Math.round(
      (Date.parse(`${data.meta.to}T00:00:00Z`) - Date.parse(`${data.meta.from}T00:00:00Z`)) /
        86_400_000,
    ) + 1;
  const reconciled = data.days.length;
  const throttleTotal = data.meta.throttled.reduce((sum, row) => sum + row.estimated_events, 0);
  const average = reconciled > 0 ? total / reconciled : 0;
  const siteParam = data.meta.site === 'both' ? '' : `&site=${data.meta.site}`;
  const siteSelect = (value: string, label: string) =>
    `<option value="${value}"${data.meta.site === value ? ' selected' : ''}>${label}</option>`;
  const quick = (days: string, label: string) => {
    const href = `/?last=${days}${siteParam}`;
    const current = data.meta.preset === days ? ' aria-current="true"' : '';
    return `<a href="${href}"${current}>${label}</a>`;
  };
  const exportHref = (format: 'csv' | 'json') =>
    `/export?format=${format}&from=${escapeHtml(data.meta.from)}&to=${escapeHtml(data.meta.to)}&site=${data.meta.site}`;
  const missingPreview = data.meta.missing.slice(0, 6).join(', ');
  const notices: string[] = [];
  if (data.meta.to === data.meta.today)
    notices.push('The range includes today, which may not be reconciled yet.');
  if (data.meta.missing.length)
    notices.push(
      `Missing reconciliation for ${data.meta.missing.length} day${data.meta.missing.length === 1 ? '' : 's'}: ${escapeHtml(missingPreview)}${data.meta.missing.length > 6 ? `, and ${data.meta.missing.length - 6} more` : ''}. Missing days are unknown, not zero.`,
    );
  if (data.meta.throttled.length)
    notices.push(
      `Throttle markers were observed on ${data.meta.throttled.length} site-day${data.meta.throttled.length === 1 ? '' : 's'}; counts may be incomplete.`,
    );
  if (data.meta.detailsTruncated)
    notices.push(
      `Breakdowns and exports are limited to ${data.meta.detailLimit} rows. Shorten the date range for complete details.`,
    );
  const noticeHtml = notices.length
    ? `<div class="notices">${notices.map((notice) => `<p class="notice" role="note">${notice}</p>`).join('')}</div>`
    : '';
  const siteOptions = [
    siteSelect('both', 'Both sites'),
    siteSelect('app', 'App'),
    siteSelect('landing', 'Landing'),
  ].join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>LayerBench analytics</title>
<style nonce="${nonce}">${CSS}</style>
</head>
<body>
<a class="skip" href="#main">Skip to dashboard</a>
<header class="topbar">
  <div class="bar">
    <div class="brand"><strong>LayerBench analytics</strong><span>Private operator dashboard</span></div>
    <nav class="top-links" aria-label="Dashboard links">
      <a href="/">Reset</a>
      <a href="${exportHref('csv')}">Download CSV</a>
      <a href="${exportHref('json')}">JSON</a>
    </nav>
  </div>
</header>
<main id="main">
  <form class="filters" method="get" action="/">
    <div class="filter-form">
      <label class="field">From <input type="date" name="from" value="${escapeHtml(data.meta.from)}" max="${escapeHtml(data.meta.today)}" required></label>
      <label class="field">To <input type="date" name="to" value="${escapeHtml(data.meta.to)}" max="${escapeHtml(data.meta.today)}" required></label>
      <label class="field">Site <select name="site">${siteOptions}</select></label>
      <button class="primary" type="submit">Apply</button>
    </div>
    <div class="quick" aria-label="Quick ranges">
      <span class="field">Quick range</span>
      ${quick('7d', '7d')}${quick('30d', '30d')}${quick('90d', '90d')}${quick('365d', '365d')}
    </div>
  </form>
  ${noticeHtml}
  <dl class="stats" aria-label="Report summary">
    <div class="stat"><dt>Estimated events</dt><dd>${formatCount(total)}</dd><small>accepted events, not visitors</small></div>
    <div class="stat"><dt>Average per reconciled day</dt><dd>${formatCount(average)}</dd><small>${reconciled} reconciled day${reconciled === 1 ? '' : 's'}</small></div>
    <div class="stat"><dt>Reconciled days</dt><dd>${reconciled} <span class="tag">/ ${rangeDays}</span></dd><small>${data.meta.missing.length ? `${data.meta.missing.length} missing` : 'no gaps in range'}</small></div>
    <div class="stat"><dt>Throttle markers</dt><dd>${formatCount(throttleTotal)}</dd><small>may indicate undercounts</small></div>
  </dl>
  <section class="chart-panel" aria-labelledby="chart-title">
    <div class="section-head">
      <h2 id="chart-title">Daily estimated events</h2>
      <div class="legend" aria-label="Chart legend">
        ${data.meta.site === 'both' || data.meta.site === 'app' ? '<span><i class="swatch"></i>App</span>' : ''}
        ${data.meta.site === 'both' || data.meta.site === 'landing' ? '<span><i class="swatch landing"></i>Landing</span>' : ''}
        <span><i class="swatch missing"></i>Missing</span>
      </div>
    </div>
    <div class="chart-wrap" id="chart"></div>
    <details class="daily-details">
      <summary>Daily totals</summary>
      <div id="daily-table"></div>
    </details>
  </section>
  <nav class="tabs" role="tablist" aria-label="Analytics sections">
    <button type="button" role="tab" id="tab-overview" data-tab="overview" aria-controls="panel-overview" aria-selected="true" tabindex="0">Overview</button>
    <button type="button" role="tab" id="tab-features" data-tab="features" aria-controls="panel-features" aria-selected="false" tabindex="-1">Features &amp; routes</button>
    <button type="button" role="tab" id="tab-layouts" data-tab="layouts" aria-controls="panel-layouts" aria-selected="false" tabindex="-1">Layouts</button>
    <button type="button" role="tab" id="tab-languages" data-tab="languages" aria-controls="panel-languages" aria-selected="false" tabindex="-1">Languages</button>
    <button type="button" role="tab" id="tab-sharing" data-tab="sharing" aria-controls="panel-sharing" aria-selected="false" tabindex="-1">Sharing &amp; transfers</button>
    <button type="button" role="tab" id="tab-performance" data-tab="performance" aria-controls="panel-performance" aria-selected="false" tabindex="-1">Performance</button>
    <button type="button" role="tab" id="tab-reliability" data-tab="reliability" aria-controls="panel-reliability" aria-selected="false" tabindex="-1">Reliability</button>
  </nav>
  <section class="tab-panel" id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
    <div class="two-col">
      <section class="block"><h3>Event totals</h3><div id="events-table"></div></section>
      <div>
        <section class="block"><h3>Site mix</h3><div id="site-mix"></div></section>
        <section class="block stack"><h3>Consent tiers</h3><div id="tier-mix"></div></section>
        <p class="empty note-text">Essential events include visitors who have not objected. Optional events are self-selected. Counts are sampling-weighted estimates, not visitor totals.</p>
      </div>
    </div>
  </section>
  <section class="tab-panel" id="panel-features" role="tabpanel" aria-labelledby="tab-features" hidden>
    <div class="two-col">
      <section class="block"><h3>Features opened</h3><div id="features-opened"></div></section>
      <section class="block"><h3>App opens by route</h3><div id="app-opened"></div></section>
      <section class="block"><h3>Landing CTA clicks</h3><div id="landing-cta"></div></section>
      <section class="block"><h3>Page loads by source</h3><div id="page-sources"></div></section>
    </div>
  </section>
  <section class="tab-panel" id="panel-layouts" role="tabpanel" aria-labelledby="tab-layouts" hidden>
    <div class="two-col">
      <section class="block"><h3>Layouts opened</h3><div id="layouts-opened"></div></section>
      <section class="block"><h3>Layouts created</h3><div id="layouts-created"></div></section>
      <section class="block"><h3>Comparisons opened</h3><div id="comparisons"></div></section>
      <section class="block"><h3>Saves by destination</h3><div id="layout-saved"></div></section>
    </div>
  </section>
  <section class="tab-panel" id="panel-languages" role="tabpanel" aria-labelledby="tab-languages" hidden>
    <div class="two-col">
      <section class="block"><h3>Language measurements</h3><div id="languages-analysis"></div></section>
      <section class="block"><h3>Corpora selected</h3><div id="languages-corpora"></div></section>
    </div>
  </section>
  <section class="tab-panel" id="panel-sharing" role="tabpanel" aria-labelledby="tab-sharing" hidden>
    <div class="two-col">
      <section class="block"><h3>Shares created and opened</h3><div id="shares-table"></div></section>
      <section class="block"><h3>Imports and exports</h3><div id="transfers-table"></div></section>
      <section class="block"><h3>Account events</h3><div id="account-events"></div></section>
    </div>
  </section>
  <section class="tab-panel" id="panel-performance" role="tabpanel" aria-labelledby="tab-performance" hidden>
    <div class="two-col">
      <section class="block"><h3>Page loads by source and duration</h3><div id="page-performance"></div></section>
      <section class="block"><h3>Language measurement duration</h3><div id="analysis-performance"></div></section>
    </div>
  </section>
  <section class="tab-panel" id="panel-reliability" role="tabpanel" aria-labelledby="tab-reliability" hidden>
    <div class="two-col">
      <section class="block"><h3>Failures by operation and category</h3><div id="failures-table"></div></section>
      <section class="block"><h3>Throttle markers</h3><div id="throttle-table"></div></section>
      <section class="block"><h3>Missing days</h3><div id="missing-days"></div></section>
      <section class="block"><h3>Daily ingestion budget</h3><div id="budget-table"></div></section>
    </div>
  </section>
  <footer>
    <p>${escapeHtml(data.meta.note)}</p>
    <p>UTC ${escapeHtml(data.meta.from)} through ${escapeHtml(data.meta.to)} · site: ${escapeHtml(data.meta.site)} · read-only daily aggregates.</p>
  </footer>
</main>
<script id="dashboard-data" type="application/json" nonce="${nonce}">${scriptJson(data)}</script>
<script nonce="${nonce}">${CLIENT}</script>
</body>
</html>`;
}

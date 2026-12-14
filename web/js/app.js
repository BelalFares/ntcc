/* NTCC PoC — UI. Hash router, one map-centred shell, seven views, assistant dock. */
(function () {
  const N = window.NTCC;
  const A = N.algo;
  const CFG = N.CONFIG;
  const db = N.data.generate(2030);
  const S = N.createServices(db);

  /* ---------------- State ---------------- */
  const saved = JSON.parse(localStorage.getItem('ntcc.prefs.v2') || '{}');
  const state = {
    lang: saved.lang || 'ar', theme: saved.theme || 'light', role: saved.role || 'national_ops', digits: saved.digits || 'latn',
    hajj: false, sessions: [], extraKpi: { teleDone: 0, kmDone: 0 }, chatOpen: false, messages: [], tourOpen: false, alertKind: '',
  };
  const savePrefs = () => localStorage.setItem('ntcc.prefs.v2', JSON.stringify({ lang: state.lang, theme: state.theme, role: state.role, digits: state.digits }));
  const DEFAULT_LAYERS = { regions: true, facilities: true, links: true, waitlist: false, coverage: false, hajj: false };
  let mapState = { center: null, zoom: null, highlight: [], layers: { ...DEFAULT_LAYERS }, metric: 'coverage_200km', route: null, panel: null };

  /* Map actions: one shared schema with the assistant (pure reducer). */
  function applyMapAction(ms, a) {
    switch (a.type) {
      case 'fly_to': return { ...ms, center: a.center, zoom: a.zoom };
      case 'set_filters': return { ...ms, filters: { ...(ms.filters || {}), ...a.filters } };
      case 'highlight': return { ...ms, highlight: [...a.facility_ids] };
      case 'show_layer': return { ...ms, layers: { ...ms.layers, [a.layer]: a.visible } };
      case 'open_panel': return { ...ms, panel: { panel: a.panel, id: a.id } };
      case 'show_route': return { ...ms, route: { ...a } };
      case 'set_metric': return { ...ms, metric: a.metric };
      default: throw new Error('unknown map action: ' + a.type);
    }
  }
  N.applyMapAction = applyMapAction;

  /* ---------------- Helpers ---------------- */
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const ar = () => state.lang === 'ar';
  function t(path, vars) {
    let v = path.split('.').reduce((o, k) => (o ? o[k] : undefined), N.STR[state.lang]);
    if (v === undefined) v = path;
    if (vars && typeof v === 'string') for (const k of Object.keys(vars)) v = v.replace('{' + k + '}', vars[k]);
    return v;
  }
  const locale = () => (ar() ? (state.digits === 'arab' ? 'ar-SA' : 'ar-SA-u-nu-latn') : 'en-US');
  const fmt = (n, d = 0) => (n === null || n === undefined || Number.isNaN(n) ? '—' : n === Infinity ? '> 60' : new Intl.NumberFormat(locale(), { maximumFractionDigits: d, minimumFractionDigits: d }).format(n));
  const pctSign = () => (ar() ? '٪' : '%');
  const fmtPct = (v, d = 0) => (v === null || v === undefined ? '—' : fmt(v * 100, d) + pctSign());
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const nm = (o) => (o ? (ar() ? o.name_ar || o.ar : o.name_en || o.en) : '—');
  const fname = (id) => nm(db.facById[id]);
  const rname = (code) => nm(db.regionByCode[code]);
  const cname = (id) => nm(db.cityById[id]);
  const pname = (code) => nm(db.procByCode[code]);
  const sname = (id) => nm(db.staffById[id]);
  const dateOf = (day) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', timeZone: 'Asia/Riyadh' }).format(N.data.dayDate(day));
  /* Counted noun: Arabic grammar for numbers, plain plural in English. */
  const EN_UNITS = { day: ['day', 'days'], case: ['case', 'cases'], hour: ['hour', 'hours'], patient: ['patient', 'patients'], use: ['use', 'uses'] };
  const cnt = (n, unit) => (ar() ? A.arCount(n, unit, (x) => fmt(x, Number.isInteger(x) ? 0 : 1)) : `${fmt(n, Number.isInteger(n) ? 0 : 1)} ${EN_UNITS[unit][n === 1 ? 0 : 1]}`);
  const ICON = { green: '✔', amber: '▲', red: '✖', grey: '○' };
  const st = (band, label) => `<span class="st ${band || 'grey'}">${ICON[band || 'grey']} ${esc(label)}</span>`;
  const bandOf = (v, good, warn, higherIsBetter = true) => (higherIsBetter ? (v >= good ? 'green' : v >= warn ? 'amber' : 'red') : v <= good ? 'green' : v <= warn ? 'amber' : 'red');
  const info = (key) => `<button class="info" data-explain="${key}" title="${esc(t('how'))}">i</button>`;
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const inScope = (fid) => state.role !== 'facility_director' || fid === 'F-004';
  const canAct = () => ['national_ops', 'demo_admin'].includes(state.role);

  /* ---------------- Router ---------------- */
  function route() {
    const h = location.hash.slice(1) || '/';
    const [path, qs] = h.split('?');
    return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(qs || '') };
  }
  function setParams(obj) {
    const r = route();
    for (const [k, v] of Object.entries(obj)) (v === null || v === '' || v === undefined ? r.params.delete(k) : r.params.set(k, v));
    const qs = r.params.toString();
    history.replaceState(null, '', '#/' + r.parts.join('/') + (qs ? '?' + qs : ''));
  }
  let current = { cleanup: [] };
  function cleanupView() {
    for (const fn of current.cleanup) try { fn(); } catch (e) { /* ignore */ }
    current = { cleanup: [] };
  }
  const later = (fn, ms) => { const id = setInterval(fn, ms); current.cleanup.push(() => clearInterval(id)); return id; };
  function chart(el, option) {
    el.setAttribute('dir', 'ltr');
    const c = echarts.init(el, null, { renderer: 'canvas' });
    c.setOption(option);
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el);
    current.cleanup.push(() => { ro.disconnect(); c.dispose(); });
    return c;
  }
  const axisStyle = () => ({ axisLine: { lineStyle: { color: css('--border') } }, axisLabel: { color: css('--muted'), fontFamily: 'Plex Arabic' }, splitLine: { lineStyle: { color: css('--border'), opacity: 0.5 } }, nameTextStyle: { color: css('--muted') } });

  /* ---------------- Shell ---------------- */
  const NAV = [
    ['home', '', '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>'],
    ['routing', 'routing', '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8 17c6-1 2-9 8-10"/>'],
    ['telesurgery', 'telesurgery', '<path d="M3 12h4l3-7 4 14 3-7h4"/>'],
    ['planning', 'planning', '<circle cx="12" cy="11" r="7"/><circle cx="12" cy="11" r="2.5"/><path d="M12 18v4"/>'],
    ['quality', 'quality', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
    ['executive', 'executive', '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'],
  ];
  function renderShell() {
    document.documentElement.lang = state.lang;
    document.documentElement.dir = ar() ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = state.theme;
    document.title = t('product') + ' — NTCC';
    const now = N.data.NOW;
    const greg = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' }).format(now);
    const hijri = new Intl.DateTimeFormat((ar() ? 'ar-SA' : 'en') + '-u-ca-islamic-umalqura' + (ar() && state.digits === 'latn' ? '-nu-latn' : ''), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' }).format(now);
    const time = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(now);
    $('#root').innerHTML = `
      <div class="app">
        <header class="topbar">
          <a class="brand" href="#/" title="${esc(t('ministry'))}"><img src="${logoSrc()}" alt="${esc(t('ministry'))}"><span class="divider"></span><div style="min-inline-size:0"><div class="t1">${esc(t('product'))}</div><div class="t2">${esc(t('product_short'))}</div></div></a>
          <div class="spacer"></div>
          <div class="dates"><div><b>${esc(greg)}</b> · <span class="num">${esc(time)}</span></div><div>${esc(hijri)}</div></div>
          <div class="ctl"><select id="roleSel" title="${esc(t('role'))}" aria-label="${esc(t('role'))}">${Object.keys(N.STR.ar.roles).map((r) => `<option value="${r}" ${r === state.role ? 'selected' : ''}>${esc(t('roles.' + r))}</option>`).join('')}</select></div>
          <button class="btn ${state.hajj ? 'on' : ''}" id="hajjBtn" title="${esc(t('hajj'))}"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="14" rx="1"/><path d="M5 10h14M10 20v-5h4v5"/></svg> ${esc(t('hajj'))}</button>
          <div class="seg" role="group" aria-label="language"><button id="langAr" class="${ar() ? 'on' : ''}">ع</button><button id="langEn" class="${ar() ? '' : 'on'}">EN</button></div>
          ${ar() ? `<button class="btn icon" id="digBtn" title="${esc(t('digits'))}">${state.digits === 'latn' ? '123' : '١٢٣'}</button>` : ''}
          <button class="btn icon" id="themeBtn" title="${esc(t('theme'))}">${state.theme === 'dark' ? '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' : '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/></svg>'}</button>
          <button class="btn primary" id="chatBtn"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg> ${esc(t('chat'))}</button>
        </header>
        <nav class="sidenav">${NAV.map(([k, path, svg]) => `<a href="#/${path}" data-nav="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>${esc(t('nav.' + k))}</a>`).join('')}
          <span class="navsep"></span><a href="javascript:void 0" id="tourBtn" class="${state.tourOpen ? 'active' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M10 8.5l5 3.5-5 3.5z"/></svg>${esc(t('tour'))}</a></nav>
        <main class="main" id="main"></main>
        <footer class="footer"><span></span><span class="small">${esc(t('readonly_note'))}</span>${state.role === 'demo_admin' ? `<button class="btn small" id="resetBtn">${esc(t('reset'))}</button>` : '<span></span>'}</footer>
      </div>
      <div id="chatRoot"></div><div id="tourRoot"></div><div class="toasts" id="toasts"></div>`;
    $('#roleSel').onchange = (e) => { state.role = e.target.value; savePrefs(); renderShell(); render(); };
    const setLang = (l) => { if (state.lang === l) return; state.lang = l; savePrefs(); renderShell(); render(); };
    $('#langAr').onclick = () => setLang('ar');
    $('#langEn').onclick = () => setLang('en');
    $('#tourBtn').onclick = () => { state.tourOpen = !state.tourOpen; $('#tourBtn').classList.toggle('active', state.tourOpen); renderTour(); };
    $('#themeBtn').onclick = () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; savePrefs(); renderShell(); render(); };
    if ($('#digBtn')) $('#digBtn').onclick = () => { state.digits = state.digits === 'latn' ? 'arab' : 'latn'; savePrefs(); renderShell(); render(); };
    $('#hajjBtn').onclick = () => {
      state.hajj = !state.hajj;
      mapState = { ...mapState, layers: { ...mapState.layers, hajj: state.hajj }, center: null, highlight: [] };
      renderShell();
      if (route().parts[0]) location.hash = '#/'; else render();
    };
    $('#chatBtn').onclick = () => { state.chatOpen = !state.chatOpen; renderChat(); };
    if ($('#resetBtn')) $('#resetBtn').onclick = () => { state.sessions = []; state.extraKpi = { teleDone: 0, kmDone: 0 }; state.messages = []; mapState = { ...mapState, highlight: [], route: null, center: null, layers: { ...DEFAULT_LAYERS } }; state.hajj = false; renderShell(); location.hash = '#/'; render(); };
    renderChat();
    renderTour();
  }

  const logoSrc = () => (state.theme === 'dark' ? 'img/logo-dark.svg' : 'img/logo.svg');
  function toast(msg) {
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<i>✔</i>${esc(msg)}`;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
  function renderTour() {
    const root = $('#tourRoot');
    if (!root) return;
    if (!state.tourOpen) { root.innerHTML = ''; return; }
    root.innerHTML = `<div class="tour"><div class="th"><b>${esc(t('tour'))}<div class="small" style="font-weight:400;opacity:.85">${esc(t('tour_sub'))}</div></b><button id="tourX">✕</button></div>
      <ol>${t('tour_steps').map(([a, b, h]) => `<li><a href="${h === 'chat' ? 'javascript:void 0' : h}" ${h === 'chat' ? 'data-tchat' : ''}><span><b>${esc(a)}</b><span class="w">${esc(b)}</span></span></a></li>`).join('')}</ol></div>`;
    $('#tourX').onclick = () => { state.tourOpen = false; $('#tourBtn')?.classList.remove('active'); renderTour(); };
    $$('[data-tchat]', root).forEach((a) => (a.onclick = () => { state.chatOpen = true; renderChat(); }));
  }

  // Re-rendering the same page (a filter or dropdown change) keeps the scroll position.
  let lastPage = null;
  function render() {
    const r = route();
    const page = r.parts.join('/');
    const prevScroll = page === lastPage ? $('#main .scroll')?.scrollTop || 0 : 0;
    lastPage = page;
    cleanupView();
    document.body.classList.remove('wall');
    const view = r.parts[0] || 'home';
    $$('.sidenav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === view));
    const main = $('#main');
    main.innerHTML = '';
    const views = { home: renderHome, routing: renderRouting, telesurgery: renderTelesurgery, planning: renderPlanning, quality: renderQuality, executive: renderExecutive, facility: renderFacilityPage };
    (views[view] || renderHome)(main, r);
    if (prevScroll) { const sc = $('#main .scroll'); if (sc) sc.scrollTop = prevScroll; }
  }

  function viewHead(qKey, extra = '') {
    const nav = NAV.find((n) => n[0] === qKey) || NAV[0];
    const label = N.STR[state.lang].nav[qKey] || t('readiness');
    return `<div class="viewhead"><div class="qmark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${nav[2]}</svg></div><div><h1>${esc(t('q.' + qKey))}</h1><div class="sub"><span>${esc(label)}</span><span class="pill">${esc(t('as_of'))} ${esc(dateOf(0))}</span></div></div><div class="spacer"></div>${extra}</div>`;
  }

  /* ---------------- Explanations ---------------- */
  function modal(html) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal">${html}<div class="row" style="margin-block-start:14px"><span class="sep"></span><button class="btn" data-close>${esc(t('close'))}</button></div></div>`;
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.hasAttribute('data-close')) bg.remove(); });
    document.body.appendChild(bg);
    return bg;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-explain]');
    if (!b) return;
    e.stopPropagation();
    modal(`<h2>${esc(t('how'))}</h2><p>${esc(t('explain.' + b.dataset.explain))}</p><p class="muted small">${esc(t('as_of'))} ${esc(dateOf(0))} · ${esc(t('synthetic'))}</p>`);
  });

  /* ---------------- Map ---------------- */
  const KSA_BOUNDS = [[16.4, 35.2], [32.1, 55.4]];
  const HAJJ_BOUNDS = [[20.95, 38.7], [24.75, 40.5]];
  function makeMap(el, bounds = KSA_BOUNDS, opts = {}) {
    const map = L.map(el, { zoomControl: false, attributionControl: false, zoomSnap: 0.25, minZoom: 3, maxZoom: 11 });
    L.control.zoom({ position: ar() ? 'topleft' : 'topright' }).addTo(map);
    map.fitBounds(bounds, { padding: [10, 10], ...opts });
    // Containers get their final size after layout: refit once they do.
    const ro = new ResizeObserver(() => { map.invalidateSize(); if (!map._userMoved) map.fitBounds(map._fit || bounds, { padding: [10, 10], ...opts }); });
    ro.observe(el);
    map.on('dragstart zoomstart', (e) => { if (e.hard !== false && map._ready) map._userMoved = true; });
    setTimeout(() => { map._ready = true; }, 600);
    current.cleanup.push(() => { ro.disconnect(); map.remove(); });
    return map;
  }
  // Sequential ramps built from the brand green (#008755).
  // Kept muted so the status markers (green/amber/red) stay readable on top.
  const SEQ = ['#0c1c16', '#11291f', '#16392b', '#1c4a38', '#245e47'];
  const SEQ_LIGHT = ['#f1f5ef', '#dde9df', '#c3dccb', '#a2c9b0', '#7fb393'];
  const metricHigherIsBetter = { coverage_200km: true, robotic_rate: true, median_travel_km: false, waitlist: false };
  function metricFmt(metric, v) {
    if (metric === 'coverage_200km') return fmtPct(v);
    if (metric === 'median_travel_km') return fmt(v) + (ar() ? ' كم' : ' km');
    return fmt(v, 1);
  }
  function regionLayer(map, metric, onClick) {
    const vals = S.equity(metric);
    const byCode = Object.fromEntries(vals.map((v) => [v.region, v]));
    const xs = vals.map((v) => v.value);
    const lo = Math.min(...xs), hi = Math.max(...xs);
    const pal = state.theme === 'dark' ? SEQ : SEQ_LIGHT;
    const color = (v) => pal[Math.min(4, Math.floor(((v - lo) / (hi - lo || 1)) * 5))];
    const layer = L.geoJSON(window.NTCC_REGIONS_GEO, {
      style: (f) => ({ fillColor: color(byCode[f.properties.code].value), fillOpacity: 0.85, color: css('--bg2'), weight: 1.2 }),
      onEachFeature: (f, l) => {
        const v = byCode[f.properties.code];
        l.bindTooltip(`<b>${esc(rname(f.properties.code))}</b><br>${esc(t('metric.' + metric))}: <b class="num">${esc(metricFmt(metric, v.value))}</b>`, { sticky: true, direction: 'top' });
        l.on('mouseover', () => { l.setStyle({ weight: 3, color: css('--gold') }); l.bringToFront(); });
        l.on('mouseout', () => l.setStyle({ weight: 1.2, color: css('--bg2') }));
        if (onClick) l.on('click', () => onClick(f.properties.code));
      },
    }).addTo(map);
    return { layer, lo, hi, pal };
  }
  function cityLabels(map) {
    const g = L.layerGroup();
    for (const c of db.cities) {
      if (c.pop < 400000 && !['JZN', 'NJN', 'HAL', 'TBK', 'NBR', 'JWF', 'BAH'].includes(c.region)) continue;
      L.marker([c.lat, c.lon], { interactive: false, icon: L.divIcon({ className: 'map-label', html: esc(cname(c.id)), iconSize: [90, 14], iconAnchor: [45, -10] }) }).addTo(g);
    }
    return g.addTo(map);
  }
  function facilityIcon(f, hl) {
    const rs = db.robots.filter((r) => r.facility === f.id);
    const rd = S.readiness(f.id);
    const col = { green: css('--green'), amber: css('--amber'), red: css('--red') }[rd.band] || css('--faint');
    const size = 16 + Math.min(4, rs.length) * 4;
    const hub = f.telesurgery_role === 'console_hub';
    const remote = f.telesurgery_role === 'remote_site';
    const radius = hub ? '6px' : remote ? '3px' : '50%';
    const rot = remote ? 'transform:rotate(45deg);' : '';
    const inner = remote ? `<span style="transform:rotate(-45deg)">${rs.length}</span>` : rs.length;
    return L.divIcon({ className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2],
      html: `<div class="fac-dot ${hl ? 'hl' : ''}" style="width:${size}px;height:${size}px;border-radius:${radius};${rot}background:${col};border-color:${css('--bg2')}">${inner}</div>` });
  }
  function facilityLayer(map, { highlight = [], onClick } = {}) {
    const g = L.layerGroup();
    for (const f of db.facilities) {
      if (!inScope(f.id)) continue;
      const hasRobots = db.robots.some((r) => r.facility === f.id);
      const hl = highlight.includes(f.id);
      let m;
      if (!hasRobots) m = L.circleMarker([f.lat, f.lon], { radius: hl ? 7 : 3, color: hl ? css('--accent') : css('--faint'), weight: hl ? 3 : 1, fillColor: css('--faint'), fillOpacity: 0.8 });
      else m = L.marker([f.lat, f.lon], { icon: facilityIcon(f, hl), zIndexOffset: hl ? 1000 : 0 });
      const rd = S.readiness(f.id);
      m.bindTooltip(`<b>${esc(nm(f))}</b><br>${esc(t('readiness'))}: ${rd.score === null ? esc(t('band.none')) : `<b class="num">${fmt(rd.score)}</b> · ${esc(t('band.' + rd.band))}`}<br><span class="muted">${esc(nm(db.sectors[f.sector]))} · ${esc(rname(f.region))}</span>`, { direction: 'top' });
      if (onClick) m.on('click', () => onClick(f.id));
      m.addTo(g);
    }
    return g.addTo(map);
  }
  function curve(a, b, bend = 0.18) {
    const pts = [];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const cx = mx - dy * bend, cy = my + dx * bend;
    for (let i = 0; i <= 32; i++) {
      const u = i / 32;
      pts.push([(1 - u) ** 2 * a[0] + 2 * (1 - u) * u * cx + u ** 2 * b[0], (1 - u) ** 2 * a[1] + 2 * (1 - u) * u * cy + u ** 2 * b[1]]);
    }
    return pts;
  }
  const linkColor = (g) => (g >= 0.98 ? css('--green') : g >= 0.9 ? css('--amber') : css('--red'));
  function linkLayer(map, { live = null } = {}) {
    const g = L.layerGroup();
    for (const l of db.links) {
      if (!inScope(l.console_facility) && !inScope(l.remote_facility)) continue;
      const a = db.facById[l.console_facility], b = db.facById[l.remote_facility];
      const isLive = live && live === l.id;
      const pl = L.polyline(curve([a.lat, a.lon], [b.lat, b.lon]), { color: isLive ? css('--accent') : linkColor(l.greenShare24h), weight: isLive ? 4 : 2, opacity: 0.9, className: isLive ? 'link-live' : '', dashArray: l.backup_provider ? null : '4 6' });
      pl.bindTooltip(`<b>${l.id}</b> · ${esc(fname(l.console_facility))} → ${esc(fname(l.remote_facility))}<br>${fmtPct(l.greenShare24h, 1)} ${esc(t('green24'))}${l.backup_provider ? '' : ' · ' + esc(t('check.backup')) + ' ✖'}`, { sticky: true });
      pl.addTo(g);
    }
    return g.addTo(map);
  }
  function waitlistLayer(map) {
    const g = L.layerGroup();
    const counts = {};
    for (const w of db.waitlist) counts[w.home] = (counts[w.home] || 0) + 1;
    for (const c of db.cities) {
      const n = counts[c.id] || 0;
      if (!n) continue;
      L.circle([c.lat, c.lon], { radius: Math.sqrt(n) * 9000, color: css('--violet'), weight: 1, fillColor: css('--violet'), fillOpacity: 0.28 })
        .bindTooltip(`${esc(cname(c.id))}: <b class="num">${fmt(n)}</b> ${esc(t('kpi.waitlist'))}`).addTo(g);
    }
    return g.addTo(map);
  }
  function coverageLayer(map, sites, color, dash) {
    const g = L.layerGroup();
    for (const f of sites) L.circle([f.lat, f.lon], { radius: CFG.planning.radius_km * 1000, color, weight: 1.2, fill: true, fillOpacity: 0.05, dashArray: dash, interactive: false }).addTo(g);
    return g.addTo(map);
  }
  const HAJJ_ZONES = [['المسجد الحرام', 'Masjid al-Haram', 21.4225, 39.8262, 2500], ['منى', 'Mina', 21.4133, 39.8933, 3000], ['مزدلفة', 'Muzdalifah', 21.3939, 39.9367, 2500], ['عرفات', 'Arafat', 21.3549, 39.9841, 3500], ['المسجد النبوي', 'Prophet’s Mosque', 24.4672, 39.6111, 2500]];
  function hajjLayer(map) {
    const g = L.layerGroup();
    for (const [a, e, lat, lon, r] of HAJJ_ZONES) L.circle([lat, lon], { radius: r, color: css('--amber'), weight: 2, fillOpacity: 0.12 }).bindTooltip(`${esc(ar() ? a : e)} (${ar() ? 'تقريبي' : 'approx.'})`, { permanent: false }).addTo(g);
    return g.addTo(map);
  }

  /* ---------------- KPI strip ---------------- */
  let kpiCache = null;
  const kpis = () => (kpiCache && kpiCache.key === JSON.stringify(state.extraKpi) ? kpiCache.v : (kpiCache = { key: JSON.stringify(state.extraKpi), v: S.kpis(state.extraKpi) }).v);
  const KPI_ICON = {
    transfers_avoided: '<path d="M4 12h12M12 6l6 6-6 6"/><circle cx="4" cy="12" r="1.5"/>',
    km_avoided: '<path d="M12 21s-6-5.5-6-10a6 6 0 0112 0c0 4.5-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>',
    median_days_to_surgery: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    robot_utilization: '<path d="M4 18a8 8 0 1116 0"/><path d="M12 18l4-5"/>',
    access_gap: '<path d="M12 4v16M5 8h14M7 8l-3 6h6zM17 8l-3 6h6z"/>',
    generic: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  };
  const kpiIcon = (k) => `<span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${KPI_ICON[k] || KPI_ICON.generic}</svg></span>`;
  const LOWER_IS_BETTER = { median_days_to_surgery: true, access_gap: true };
  function kpiValue(k, v) {
    if (k === 'robot_utilization') return fmtPct(v);
    if (k === 'access_gap') return fmt(v, 1) + '×';
    return fmt(v);
  }
  function kpiStrip(el, { large = false } = {}) {
    if (state.role === 'facility_director') {
      const f = db.facById['F-004'];
      const rd = S.readiness(f.id);
      const items = [
        [t('readiness'), `${fmt(rd.score)} ${''}`, 'readiness'],
        [t('kpi.robots'), fmt(db.robots.filter((r) => r.facility === f.id).length), null],
        [t('util90'), fmtPct(S.facilityUtilization(f.id, -90, -1)), 'robot_utilization'],
        [t('schedule'), fmt(db.surgeries.filter((x) => x.f === f.id && x.status === 'planned' && x.day <= 14).length), null],
        [t('alerts'), fmt(S.alerts().filter((a) => a.facility === f.id).length), null],
      ];
      el.innerHTML = items.map(([l, v, ex]) => `<div class="kpi"><div class="lbl">${kpiIcon(ex || 'generic')}<span class="t">${esc(l)}</span>${ex ? info(ex) : ''}</div><div class="val num">${esc(v)}</div></div>`).join('') + `<div class="scope-note">${esc(t('scope_note'))}</div>`;
      return;
    }
    if (state.hajj) {
      const mkMdn = db.facilities.filter((f) => ['MKA', 'MDN'].includes(f.region) && db.robots.some((r) => r.facility === f.id));
      const free = mkMdn.reduce((s, f) => {
        const rs = db.robots.filter((r) => r.facility === f.id && r.status !== 'down').length;
        const booked = db.surgeries.filter((x) => x.f === f.id && x.status === 'planned' && x.day >= 1 && x.day <= 14).reduce((a, x) => a + x.dur + 30, 0);
        return s + Math.max(0, rs * 600 * 10 - booked) / 60;
      }, 0);
      const items = [
        ['hubs_standby', db.facilities.filter((f) => f.telesurgery_role === 'console_hub' && ['RYD', 'MKA'].includes(f.region)).length],
        ['proctors_on_call', db.staff.filter((s) => s.level === 'proctor' && ['F-001', 'F-002', 'F-004'].includes(s.facility)).length],
        ['surge_hours', Math.round(free)],
        ['remote_ready', db.facilities.filter((f) => f.telesurgery_role === 'remote_site' && ['MKA', 'MDN'].includes(f.region) && S.readiness(f.id).band === 'green').length],
      ];
      el.innerHTML = items.map(([k, v]) => `<div class="kpi hajj"><div class="lbl"><span class="ic"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="6" width="14" height="14" rx="1"/><path d="M5 10h14M10 20v-5h4v5"/></svg></span><span class="t">${esc(t('hajj_kpi.' + k))}</span></div><div class="val num">${fmt(v)}</div></div>`).join('') +
        `<div class="kpi"><div class="lbl">${kpiIcon('transfers_avoided')}<span class="t">${esc(t('kpi.transfers_avoided'))}</span></div><div class="val num">${fmt(kpis().transfers_avoided.value)}</div></div>`;
      return;
    }
    const K = kpis();
    const keys = ['transfers_avoided', 'km_avoided', 'median_days_to_surgery', 'robot_utilization', 'access_gap'];
    const delta = (k) => {
      const sr = K[k].series || [];
      if (sr.length < 2) return '';
      const a = sr[sr.length - 2], b = sr[sr.length - 1];
      if (!a) return '';
      const ch = (b - a) / Math.abs(a);
      if (Math.abs(ch) < 0.005) return `<span class="delta flat num" title="${esc(t('vs_prev'))}">0%</span>`;
      const good = (ch > 0) !== !!LOWER_IS_BETTER[k];
      return `<span class="delta ${good ? 'good' : 'bad'} num" title="${esc(t('vs_prev'))}">${ch > 0 ? '▲' : '▼'} ${fmt(Math.abs(ch) * 100, 0)}%</span>`;
    };
    el.innerHTML = keys.map((k) => `<div class="kpi" data-kpi="${k}"><div class="lbl">${kpiIcon(k)}<span class="t">${esc(t('kpi.' + k))}</span>${info(k)}</div><div class="vrow"><div class="val num">${esc(kpiValue(k, K[k].value))}</div>${delta(k)}</div><div class="spark"></div></div>`).join('');
    for (const k of keys) {
      const sp = $(`[data-kpi="${k}"] .spark`, el);
      chart(sp, {
        animation: false, grid: { left: 2, right: 2, top: 4, bottom: 2 }, xAxis: { type: 'category', show: false, data: K[k].series.map((_, i) => i) }, yAxis: { type: 'value', show: false, scale: true },
        series: [{ type: 'line', data: K[k].series, smooth: true, symbol: 'none', lineStyle: { color: css('--brand'), width: large ? 3 : 2 }, areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: css('--brand') + '55' }, { offset: 1, color: css('--brand') + '00' }]) } }],
      });
    }
  }

  /* ---------------- Home: national map ---------------- */
  function renderHome(main) {
    main.innerHTML = viewHead('home') + '<div class="kpis" id="kpis"></div>' + `
      <div class="mapwrap" style="margin-block-start:12px">
        <div class="map" id="map"></div>
        <div class="ov-stack"><div class="overlay" id="layersBox"></div><div class="overlay" id="legendBox"></div></div>
        <aside class="mapside" id="side"></aside>
      </div>`;
    kpiStrip($('#kpis'));
    const map = makeMap($('#map'));
    let groups = [];
    function draw() {
      groups.forEach((g) => map.removeLayer(g));
      groups = [];
      const L_ = mapState.layers;
      let reg = null;
      if (L_.regions) { reg = regionLayer(map, mapState.metric); groups.push(reg.layer); }
      groups.push(cityLabels(map));
      if (L_.coverage) groups.push(coverageLayer(map, S.activeSites(), css('--accent'), '4 6'));
      if (L_.waitlist) groups.push(waitlistLayer(map));
      if (L_.links) groups.push(linkLayer(map, { live: state.sessions.find((s) => s.state !== 'completed' && s.state !== 'scheduled')?.option.link }));
      if (L_.hajj) groups.push(hajjLayer(map));
      if (mapState.route) {
        const r = mapState.route;
        const c = db.cityById[r.from_city], f = db.facById[r.to_facility];
        const g = L.layerGroup().addTo(map);
        L.polyline(curve([c.lat, c.lon], [f.lat, f.lon], 0.1), { color: css('--green'), weight: 3, dashArray: '2 6' }).addTo(g);
        if (r.console_facility) { const h = db.facById[r.console_facility]; L.polyline(curve([h.lat, h.lon], [f.lat, f.lon]), { color: css('--accent'), weight: 4, className: 'link-live' }).addTo(g); }
        groups.push(g);
      }
      if (L_.facilities) groups.push(facilityLayer(map, { highlight: mapState.highlight, onClick: openFacility }));
      // Layers box
      $('#layersBox').innerHTML = `<b class="small">${esc(t('layers.title'))}</b>` + Object.keys(DEFAULT_LAYERS).map((k) => `<label><input type="checkbox" data-layer="${k}" ${L_[k] ? 'checked' : ''}> ${esc(t('layers.' + k))}</label>`).join('') +
        `<div style="margin-block-start:8px"><b class="small">${esc(t('metric.title'))}</b> ${info(mapState.metric)}</div><select id="metricSel" style="inline-size:100%;margin-block-start:4px">${['coverage_200km', 'robotic_rate', 'median_travel_km', 'waitlist'].map((m) => `<option value="${m}" ${m === mapState.metric ? 'selected' : ''}>${esc(t('metric.' + m))}</option>`).join('')}</select>`;
      $$('[data-layer]').forEach((cb) => (cb.onchange = () => { mapState = applyMapAction(mapState, { type: 'show_layer', layer: cb.dataset.layer, visible: cb.checked }); setParams({ layers: Object.keys(mapState.layers).filter((k) => mapState.layers[k]).join(',') }); draw(); }));
      $('#metricSel').onchange = (e) => { mapState = applyMapAction(mapState, { type: 'set_metric', metric: e.target.value }); setParams({ metric: e.target.value }); draw(); };
      // Legend
      const sym = (shape, label) => `<div class="row small" style="gap:6px;margin-block:2px">${shape}<span>${esc(label)}</span></div>`;
      $('#legendBox').innerHTML = (reg ? `<b class="small">${esc(t('metric.' + mapState.metric))}</b><div class="legend-steps">${reg.pal.map((c) => `<i style="background:${c}"></i>`).join('')}</div><div class="legend-ends"><span class="num">${esc(metricFmt(mapState.metric, reg.lo))}</span><span class="num">${esc(metricFmt(mapState.metric, reg.hi))}</span></div>` : '') +
        `<div style="margin-block-start:8px">` +
        sym(`<span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:var(--muted)"></span>`, ar() ? 'مركز تحكم (موقع الجراح)' : 'Console hub') +
        sym(`<span style="display:inline-block;width:10px;height:10px;transform:rotate(45deg);background:var(--muted)"></span>`, ar() ? 'مستشفى يستقبل الجراحة عن بُعد' : 'Telesurgery remote site') +
        sym(`<span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--muted)"></span>`, ar() ? 'مستشفى لديه جراحة روبوتية' : 'Robotic program') +
        `<div class="row small" style="gap:8px;margin-block-start:4px">${st('green', t('band.green'))}${st('amber', t('band.amber'))}${st('red', t('band.red'))}</div></div>`;
      if (mapState.center || state.hajj || state.role === 'facility_director') map._userMoved = true;
      if (mapState.center) { map.flyTo([mapState.center[1], mapState.center[0]], mapState.zoom || 6, { duration: 1.2 }); mapState = { ...mapState, center: null }; }
      else if (state.hajj) map.flyToBounds(HAJJ_BOUNDS, { duration: 1.2 });
      else if (state.role === 'facility_director') map.flyTo([db.facById['F-004'].lat, db.facById['F-004'].lon], 7);
    }
    // URL → state (shareable filters)
    const p = route().params;
    if (p.get('metric')) mapState.metric = p.get('metric');
    if (p.get('layers')) { const on = p.get('layers').split(','); mapState.layers = Object.fromEntries(Object.keys(DEFAULT_LAYERS).map((k) => [k, on.includes(k)])); }
    draw();
    current.refresh = () => { draw(); };
    // Side: alerts
    const all = S.alerts().filter((a) => inScope(a.facility));
    const kinds = [...new Set(all.map((a) => a.kind))];
    const paintSide = () => {
      const al = state.alertKind ? all.filter((a) => a.kind === state.alertKind) : all;
      const reds = all.filter((a) => a.severity === 'red').length;
      $('#side').innerHTML = `<h2>${esc(t('alerts'))} <span class="st red num">✖ ${fmt(reds)}</span><span class="st amber num">▲ ${fmt(all.length - reds)}</span></h2>
        <div class="tabs"><button class="${state.alertKind ? '' : 'on'}" data-k="">${esc(t('all_alerts'))} <span class="num">${fmt(all.length)}</span></button>${kinds.map((k) => `<button class="${state.alertKind === k ? 'on' : ''}" data-k="${k}">${esc(t('alert_kind.' + k))} <span class="num">${fmt(all.filter((a) => a.kind === k).length)}</span></button>`).join('')}</div>` +
        (al.length ? al.slice(0, 40).map((a) => alertRow(a)).join('') : `<div class="empty"><div class="big">✔</div>${esc(t('no_alerts'))}</div>`);
      $$('#side [data-fac]').forEach((el) => (el.onclick = () => openFacility(el.dataset.fac)));
      $$('#side [data-k]').forEach((b) => (b.onclick = () => { state.alertKind = b.dataset.k; paintSide(); }));
    };
    paintSide();
  }
  function alertText(a) {
    const d = a.data;
    switch (a.kind) {
      case 'instrument': return ar() ? `${d.kind_ar}: بقي ${cnt(d.uses, 'use')} فقط، والروبوت ${a.robot} عليه ${cnt(d.booked, 'case')} خلال اليومين القادمين` : `${d.kind}: ${fmt(d.uses)} use left, robot ${a.robot} booked (${fmt(d.booked)} cases in 2 days)`;
      case 'consumable': return ar() ? `${d.name_ar}: المخزون يكفي ${cnt(d.days, 'day')} فقط` : `${d.name_en}: ${fmt(d.days, 1)} days of cover`;
      case 'maintenance': return ar() ? `${a.robot}: ${t('status.' + d.status)} · احتمال العطل ${fmtPct(d.risk)}${d.due <= 7 ? ' · الصيانة بعد ' + cnt(d.due, 'day') : ''}` : `${a.robot}: ${t('status.' + d.status)} · risk ${fmt(d.risk, 2)}${d.due <= 7 ? ' · service in ' + fmt(d.due) + ' days' : ''}`;
      case 'licence': return ar() ? `${sname(a.staff)}: ينتهي ترخيصه المهني بعد ${cnt(d.days, 'day')}، ولديه ${cnt(d.planned_after, 'case')} مجدولة بعد ذلك` : `${sname(a.staff)}: licence expires in ${fmt(d.days)} days · ${fmt(d.planned_after)} planned cases after`;
      case 'privilege': return ar() ? `${sname(a.staff)}: ينتهي امتيازه السريري لإجراء ${pname(d.procedure)} بعد ${cnt(d.days, 'day')}` : `${sname(a.staff)}: ${pname(d.procedure)} privilege expires in ${fmt(d.days)} days`;
      default: return a.kind;
    }
  }
  function alertRow(a) {
    return `<div class="alert ${a.severity}" data-fac="${a.facility}"><span class="ic">${ICON[a.severity]}</span><div><div class="small"><b>${esc(t('alert_kind.' + a.kind))}</b> · ${esc(fname(a.facility))}</div><div class="small">${esc(alertText(a))}</div></div></div>`;
  }

  /* ---------------- Facility drawer ---------------- */
  function openFacility(fid) {
    const main = $('#main');
    $('.drawer', main)?.remove();
    const d = document.createElement('div');
    d.className = 'drawer';
    main.appendChild(d);
    const charts = [];
    const close = () => { charts.forEach((c) => c.dispose()); d.remove(); };
    current.cleanup.push(close);
    if (!db.facById[fid] || !inScope(fid)) {
      d.innerHTML = `<div class="dh"><h2>${esc(t('not_found'))}</h2><span class="sep"></span><button class="btn" data-x>✕</button></div>`;
      $('[data-x]', d).onclick = close;
      return;
    }
    d.innerHTML = facilityHTML(fid, true);
    $('[data-x]', d).onclick = close;
    wireFacility(d, fid, charts);
  }
  function renderFacilityPage(main, r) {
    const fid = r.parts[1];
    if (!db.facById[fid] || !inScope(fid)) { main.innerHTML = viewHead('facility') + `<div class="scroll"><div class="panel">${esc(t('not_found'))}</div></div>`; return; }
    main.innerHTML = viewHead('facility') + `<div class="scroll">${facilityHTML(fid, false)}</div>`;
    const charts = [];
    current.cleanup.push(() => charts.forEach((c) => c.dispose()));
    wireFacility(main, fid, charts);
  }
  function facilityHTML(fid, drawer) {
    const f = db.facById[fid];
    const rd = S.readiness(fid);
    const rs = db.robots.filter((r) => r.facility === fid);
    const head = `<div class="${drawer ? 'dh' : 'row'}"><div><div class="muted small">${esc(t('q.facility'))}</div><h2>${esc(nm(f))}</h2>
      <div class="row small muted">${esc(nm(db.sectors[f.sector]))} · ${esc(rname(f.region))} · ${fmt(f.beds)} ${ar() ? 'سرير' : 'beds'} · ${f.id}${f.telesurgery_role !== 'none' ? ' · ' + esc(f.telesurgery_role === 'console_hub' ? (ar() ? 'مركز تحكم (موقع الجراح)' : 'console hub') : ar() ? 'مستشفى يستقبل الجراحة عن بُعد' : 'remote site') : ''}</div></div><span class="sep"></span>${drawer ? `<a class="btn small" href="#/facility/${fid}">↗</a><button class="btn" data-x>✕</button>` : ''}</div>`;
    if (rd.score === null) return head + `<div class="${drawer ? 'db' : ''}"><div class="panel">${st('grey', t('band.none'))}<p class="muted">${esc(t('no_program'))}</p></div></div>`;
    const comps = Object.entries(rd.components);
    const sum = comps.reduce((s, [, c]) => s + c.contribution, 0);
    const readiness = `<div class="panel"><h2>${esc(t('readiness'))} ${info('readiness')}</h2>
      <div class="row" style="gap:16px;align-items:flex-end"><div class="score-big num">${fmt(rd.score)}</div>${st(rd.band, t('band.' + rd.band))}<span class="small muted num">Σ = ${fmt(sum, 1)}</span></div>
      <table style="margin-block-start:8px"><tr><th></th><th>${ar() ? 'القيمة' : 'Value'}</th><th>${ar() ? 'الوزن' : 'Weight'}</th><th>${ar() ? 'النقاط' : 'Points'}</th></tr>
      ${comps.map(([k, c]) => `<tr><td>${esc(t('comp.' + k))}</td><td style="min-inline-size:140px"><div class="row"><div class="bar" style="flex:1"><i style="inline-size:${(c.value * 100).toFixed(0)}%;background:${c.value >= 0.8 ? 'var(--green)' : c.value >= 0.6 ? 'var(--amber)' : 'var(--red)'}"></i></div><span class="num small">${fmtPct(c.value)}</span></div></td><td class="num">${fmt(c.weight)}</td><td class="num">${fmt(c.contribution, 1)}</td></tr>`).join('')}
      </table></div>`;
    const robots = `<div class="panel"><h2>${esc(t('robots'))}</h2><table><tr><th>ID</th><th>${ar() ? 'المنصة' : 'Platform'}</th><th>${ar() ? 'الحالة' : 'Status'}</th><th>${esc(t('util90'))}</th><th>${esc(t('risk'))}</th><th>${esc(t('next_service'))}</th></tr>
      ${rs.map((r) => { const u = S.robotUtilization(r.id, -90, -1); const risk = S.maintenanceRisk(r); return `<tr><td class="num">${r.id}</td><td>${esc(r.platform)}</td><td>${st(r.status === 'down' ? 'red' : r.status === 'maintenance' ? 'amber' : 'green', t('status.' + r.status))}</td><td class="num">${fmtPct(u)} ${u < CFG.assets.idle_max ? st('amber', t('idle')) : u > CFG.assets.overloaded_min ? st('red', t('overloaded')) : ''}</td><td class="num">${fmt(risk, 2)}</td><td class="num">${esc((ar() ? 'بعد ' + cnt(r.next_service_day, 'day') : t('in_days', { n: fmt(r.next_service_day) })))}</td></tr>`; }).join('')}</table>
      <h3>${esc(t('instruments'))}</h3><table>${db.instruments.filter((i) => rs.some((r) => r.id === i.robot)).sort((a, b) => a.uses_remaining - b.uses_remaining).slice(0, 5).map((i) => `<tr><td class="num">${i.robot}</td><td>${esc(ar() ? i.kind_ar : i.kind)}</td><td>${st(i.uses_remaining <= 1 ? 'red' : i.uses_remaining <= 3 ? 'amber' : 'green', fmt(i.uses_remaining) + ' / ' + fmt(i.max_uses) + ' ' + t('uses_left'))}</td></tr>`).join('')}</table>
      <h3>${esc(t('consumables'))}</h3><table>${db.consumables.filter((c) => c.facility === fid).map((c) => { const dc = S.daysOfCover(fid, c.sku); return `<tr><td class="num">${c.sku}</td><td>${esc(ar() ? c.name_ar : c.name_en)}${c.critical ? ' <span class="muted small">(' + (ar() ? 'أساسي' : 'critical') + ')</span>' : ''}</td><td>${st(dc <= 7 ? 'red' : dc <= 14 ? 'amber' : 'green', fmt(dc, 1) + ' ' + t('days_cover'))}</td></tr>`; }).join('')}</table></div>`;
    const surgeons = db.staff.filter((s) => s.facility === fid && s.role === 'surgeon');
    const counts = ['anesthetist', 'bedside_assistant', 'nurse', 'technician'].map((r) => [r, db.staff.filter((s) => s.facility === fid && s.role === r).length]);
    const team = `<div class="panel"><h2>${esc(t('team'))}</h2><table><tr><th>${ar() ? 'الجراح' : 'Surgeon'}</th><th>${ar() ? 'التخصص' : 'Specialty'}</th><th>${ar() ? 'المستوى' : 'Level'}</th><th>${esc(t('cases'))}</th><th>${esc(t('licence'))}</th></tr>
      ${surgeons.map((s) => `<tr><td>${esc(nm(s))}</td><td class="small">${esc(nm(db.specialties[s.specialty]))}</td><td>${esc(t('level.' + s.level))}</td><td class="num">${fmt(S.surgeonVolume(s.id))}</td><td>${s.licence_expires_day <= 60 ? st(s.licence_expires_day <= 30 ? 'red' : 'amber', (ar() ? 'بعد ' + cnt(s.licence_expires_day, 'day') : t('in_days', { n: fmt(s.licence_expires_day) }))) : st('green', ar() ? 'ساري' : 'valid')}</td></tr>`).join('')}</table>
      <div class="row small muted" style="margin-block-start:8px">${counts.map(([r, n]) => `<span>${esc({ anesthetist: ar() ? 'تخدير' : 'Anesthetists', bedside_assistant: ar() ? 'مساعدو الجراحة' : 'Bedside assistants', nurse: ar() ? 'تمريض' : 'Nurses', technician: ar() ? 'فنيون' : 'Technicians' }[r])}: <b class="num">${fmt(n)}</b></span>`).join(' · ')}</div></div>`;
    const fo = S.facilityOutcome(fid);
    const nat = S.nationalRate();
    const outcomes = `<div class="panel"><h2>${esc(t('outcomes'))}</h2><div class="grid g3"><div><div class="muted small">${esc(t('cases'))}</div><div class="num" style="font-size:22px;font-weight:700">${fmt(fo.n)}</div></div>
      <div><div class="muted small">${esc(t('cd3'))}</div><div class="num" style="font-size:22px;font-weight:700">${fo.n ? fmtPct(fo.events / fo.n, 1) : '—'}</div></div><div><div class="muted small">${esc(t('national'))}</div><div class="num" style="font-size:22px;font-weight:700">${fmtPct(nat, 1)}</div></div></div></div>`;
    const sched = `<div class="panel"><h2>${esc(t('schedule'))}</h2><div class="chart" data-gantt style="block-size:${80 + rs.length * 46}px"></div></div>`;
    return head + `<div class="${drawer ? 'db' : ''}"><div class="grid">${readiness}${sched}${robots}${team}${outcomes}</div></div>`;
  }
  function wireFacility(root, fid, charts) {
    const el = $('[data-gantt]', root);
    if (!el) return;
    const rs = db.robots.filter((r) => r.facility === fid);
    const cases = db.surgeries.filter((x) => x.f === fid && x.status === 'planned' && x.day >= 1 && x.day <= 14);
    // Specialty palette led by the brand green and gold, with distinct supporting hues.
    const specCol = { URO: '#008755', GEN: '#9B945F', CRS: '#2f6db5', HPB: '#b4547a', GYN: '#d0803a', THX: '#5aa3a0', CAR: '#c0392b', HNS: '#6b8e23', TRN: '#7a5ea8' };
    const base = N.data.DAY0 + 4 * 3600000; // 07:00 Riyadh
    const data = cases.map((x) => ({ value: [rs.findIndex((r) => r.id === x.r), base + x.day * 86400000 + x.start * 60000, base + x.day * 86400000 + (x.start + x.dur) * 60000, x.p, x.mode], itemStyle: { color: specCol[x.p.split('-')[0]] } }));
    el.setAttribute('dir', 'ltr');
    const c = echarts.init(el);
    charts.push(c);
    c.setOption({
      animation: false, grid: { left: 60, right: 14, top: 10, bottom: 30 },
      tooltip: { formatter: (p) => `${esc(pname(p.value[3]))}<br>${new Date(p.value[1]).toLocaleString(locale(), { timeZone: 'Asia/Riyadh', weekday: 'short', hour: '2-digit', minute: '2-digit' })}${p.value[4] === 'telesurgery' ? ' · ' + esc(t('mode.telesurgery')) : ''}` },
      xAxis: { type: 'time', min: base + 86400000 - 4 * 3600000, max: base + 15 * 86400000 - 4 * 3600000, ...axisStyle(), axisLabel: { color: css('--muted'), formatter: (v) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'numeric', timeZone: 'Asia/Riyadh' }).format(v) } },
      yAxis: { type: 'category', data: rs.map((r) => r.id), ...axisStyle() },
      series: [{ type: 'custom', encode: { x: [1, 2], y: 0 }, data,
        renderItem: (params, api) => {
          const s = api.coord([api.value(1), api.value(0)]), e = api.coord([api.value(2), api.value(0)]);
          const h = api.size([0, 1])[1] * 0.6;
          return { type: 'rect', shape: { x: s[0], y: s[1] - h / 2, width: Math.max(2, e[0] - s[0]), height: h }, style: api.style() };
        } }],
    });
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el);
    current.cleanup.push(() => ro.disconnect());
  }

  /* ---------------- Routing ---------------- */
  function renderRouting(main, r) {
    const wlId = r.params.get('wl') || 'WL-JZN-0001';
    const reg = r.params.get('region') || '';
    const pri = r.params.get('priority') || '';
    main.innerHTML = viewHead('routing') + `<div class="scroll"><div class="grid" style="grid-template-columns:minmax(330px,0.8fr) 1.6fr;align-items:start">
      <div class="panel" style="position:sticky;inset-block-start:0"><h2>${esc(t('waitlist'))}</h2>
        <div class="row"><select id="fReg"><option value="">${esc(t('region'))}: ${esc(t('all'))}</option>${db.regions.map((x) => `<option value="${x.code}" ${x.code === reg ? 'selected' : ''}>${esc(nm(x))}</option>`).join('')}</select>
        <select id="fPri"><option value="">${esc(t('priority'))}: ${esc(t('all'))}</option>${['P1', 'P2', 'P3', 'P4'].map((p) => `<option ${p === pri ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
        <div style="max-block-size:calc(100vh - 290px);overflow:auto;margin-block-start:8px"><table id="wlTable"></table></div></div>
      <div id="optsCol"></div></div></div>`;
    $('#fReg').onchange = (e) => { setParams({ region: e.target.value }); renderRouting(main, route()); };
    $('#fPri').onchange = (e) => { setParams({ priority: e.target.value }); renderRouting(main, route()); };
    const list = db.waitlist.filter((w) => (!reg || db.cityById[w.home].region === reg) && (!pri || w.priority === pri) && (state.role !== 'facility_director' || w.referring === 'F-004'))
      .sort((a, b) => (a.id === 'WL-JZN-0001' ? -1 : b.id === 'WL-JZN-0001' ? 1 : a.priority.localeCompare(b.priority) || a.referred_day - b.referred_day)).slice(0, 120);
    $('#wlTable').innerHTML = `<tr><th>ID</th><th>${esc(t('procedure'))}</th><th>${esc(t('home_city'))}</th><th>${esc(t('priority'))}</th><th>${esc(t('referred'))}</th></tr>` +
      list.map((w) => `<tr class="click ${w.id === wlId ? 'sel' : ''}" data-wl="${w.id}"><td class="num small" style="white-space:nowrap">${w.id}</td><td class="small">${esc(pname(w.procedure))}</td><td class="small">${esc(cname(w.home))}</td><td>${st(w.priority === 'P1' ? 'red' : w.priority === 'P2' ? 'amber' : 'grey', w.priority)}</td><td class="num">${fmt(-w.referred_day)}</td></tr>`).join('');
    $$('#wlTable [data-wl]').forEach((tr) => (tr.onclick = () => { setParams({ wl: tr.dataset.wl }); renderRouting(main, route()); }));
    renderOptions($('#optsCol'), wlId);
  }
  function renderOptions(col, wlId) {
    const w = db.waitlist.find((x) => x.id === wlId);
    if (!w) { col.innerHTML = `<div class="panel">${esc(t('not_found'))}</div>`; return; }
    const res = S.recommend(wlId);
    const p = db.procByCode[w.procedure];
    const patient = `<div class="panel"><div class="row"><div><div class="muted small">${esc(t('options_for'))}</div><h2 style="margin:0">${w.id} · ${esc(pname(w.procedure))} ${p.telesurgery_eligible ? `<span class="st grey">${ar() ? 'يمكن إجراؤها عن بُعد' : 'telesurgery-eligible'}</span>` : ''}</h2>
      <div class="small muted">${ar() ? 'رمز المريض' : 'Pseudonym'} ${w.patient} · ${w.age_band} · ${w.sex === 'F' ? (ar() ? 'أنثى' : 'female') : ar() ? 'ذكر' : 'male'} · ${esc(cname(w.home))} · ${esc(t('priority'))} ${w.priority} · ${esc(t('referred'))} <span class="num">${fmt(-w.referred_day)}</span></div></div><span class="sep"></span>${info('routing')}</div>
      <div class="map" id="rmap" style="block-size:260px;border-radius:10px;margin-block-start:10px"></div>
      <div class="small muted" style="margin-block-start:6px">${esc(t('human_decides'))}</div></div>`;
    if (!res.options.length) { col.innerHTML = patient + `<div class="panel">${st('red', t('no_provider'))}</div>`; drawRouteMap(w, []); return; }
    col.innerHTML = patient + res.options.map((o, i) => optionCard(o, i, w)).join('');
    drawRouteMap(w, res.options);
    $$('[data-accept]', col).forEach((b) => (b.onclick = () => acceptOption(w, res.options.find((o) => o.id === b.dataset.accept))));
  }
  function optionCard(o, i, w) {
    const s = o.surgeon ? db.staffById[o.surgeon] : null;
    const modeBand = { telesurgery: 'green', travel: 'amber', local: 'grey' }[o.mode];
    const factors = Object.entries(o.factors).map(([k, f]) => `<div class="fac" title="${esc(ar() ? f.explanation_ar : f.explanation_en)}"><span>${esc(t('factor.' + k))}</span><div><div class="bar"><i style="inline-size:${(f.value * 100).toFixed(0)}%"></i></div><div class="muted" style="font-size:11px">${esc(ar() ? f.explanation_ar : f.explanation_en)}</div></div><span class="num muted">${fmt(f.contribution * 100, 1)}</span></div>`).join('');
    return `<div class="opt ${i === 0 ? 'first' : ''}">${i === 0 ? `<span class="reco">${esc(t('recommended'))}</span>` : ''}<div class="head"><span class="rank num">${fmt(i + 1)}</span><div style="flex:1;min-inline-size:0">
        <div class="row">${st(modeBand, t('mode.' + o.mode))}<b>${esc(fname(o.patient_facility))}</b>${o.flags.map((fl) => st('amber', t('flag.' + fl))).join('')}</div>
        <div class="small muted">${o.console_facility ? `${esc(t('console_from'))} ${esc(fname(o.console_facility))} · ${o.link} · ` : ''}${s ? `${esc(t('surgeon'))}: ${esc(nm(s))} (${esc(t('level.' + s.level))}, <span class="num">${esc(cnt(o.n, 'case'))}</span>)` : ''}</div></div>
        <div class="score"><div class="muted small">${esc(t('score'))}</div><div class="n num">${fmt(o.score * 100)}</div></div></div>
      <div class="facts"><span class="fact">${esc(t('earliest'))}: <b>${esc(dateOf(o.days))}</b> (<span class="num">${esc(ar() ? 'بعد ' + cnt(o.days, 'day') : cnt(o.days, 'day'))}</span>)</span><span class="fact"><span class="num">${fmt(o.distance_km)}</span> ${ar() ? 'كم (مسافة مباشرة)' : 'km (straight line)'}</span>
        ${o.savings && o.savings.km_avoided_round_trip > 0 ? `<span class="savings">↓ <span class="num">${fmt(o.savings.km_avoided_round_trip)}</span> ${esc(t('savings_km'))}${o.savings.days_saved > 0 ? ` · <span class="num">${fmt(o.savings.days_saved)}</span> ${esc(t('savings_days'))}` : ''}</span>` : ''}</div>
      <details ${i === 0 ? 'open' : ''}><summary>${esc(t('why'))}</summary>${factors}</details>
      ${o.mode !== 'local' ? `<div class="row" style="margin-block-start:8px"><span class="sep"></span><button class="btn ${i === 0 ? 'primary' : ''}" data-accept="${o.id}" ${canAct() ? '' : 'disabled title="' + esc(ar() ? 'غير متاح بصلاحياتك الحالية' : 'Not available for this role') + '"'}>${esc(t('accept'))}</button></div>` : ''}</div>`;
  }
  function drawRouteMap(w, options) {
    const el = $('#rmap');
    if (!el) return;
    const map = makeMap(el);
    regionLayer(map, 'coverage_200km');
    const c = db.cityById[w.home];
    const pts = [[c.lat, c.lon]];
    L.circleMarker([c.lat, c.lon], { radius: 8, color: '#fff', weight: 2, fillColor: css('--gold'), fillOpacity: 1 }).bindTooltip(`${esc(cname(c.id))} · ${w.id}`, { permanent: true, direction: 'top' }).addTo(map);
    options.filter((o) => o.mode !== 'local').forEach((o, i) => {
      const f = db.facById[o.patient_facility];
      pts.push([f.lat, f.lon]);
      L.polyline(curve([c.lat, c.lon], [f.lat, f.lon], 0.12), { color: i === 0 ? css('--green') : css('--faint'), weight: i === 0 ? 3 : 2, dashArray: '3 6' }).addTo(map);
      if (o.console_facility) { const h = db.facById[o.console_facility]; pts.push([h.lat, h.lon]); L.polyline(curve([h.lat, h.lon], [f.lat, f.lon]), { color: i === 0 ? css('--accent') : css('--faint'), weight: i === 0 ? 3 : 1.5, className: i === 0 ? 'link-live' : '' }).addTo(map); L.marker([h.lat, h.lon], { icon: facilityIcon(h, false) }).addTo(map); }
      L.marker([f.lat, f.lon], { icon: facilityIcon(f, i === 0) }).bindTooltip(`${fmt(i + 1)}. ${esc(fname(f.id))}`).addTo(map);
    });
    map._fit = L.latLngBounds(pts);
    map.fitBounds(map._fit, { padding: [30, 30], maxZoom: 7 });
  }
  function referralText(w, o, lang) {
    const L_ = lang === 'ar';
    const p = db.procByCode[w.procedure];
    const s = db.staffById[o.surgeon];
    const f = (id) => (L_ ? db.facById[id].name_ar : db.facById[id].name_en);
    const d = new Intl.DateTimeFormat(L_ ? 'ar-SA-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' }).format(N.data.dayDate(o.days));
    const lines = Object.values(o.factors).map((x) => '  - ' + (L_ ? x.explanation_ar : x.explanation_en));
    return L_
      ? [`# مسودة إحالة — ${w.id}`, '', `- رمز المريض: ${w.patient} · الفئة العمرية ${w.age_band}`, `- الإجراء: ${p.ar} (${p.code}) · الأولوية ${w.priority}`, `- نوع الجراحة: ${o.mode === 'telesurgery' ? 'جراحة روبوتية عن بُعد' : 'جراحة روبوتية حضورية'}`, `- مستشفى المريض: ${f(o.patient_facility)}`, o.console_facility ? `- يجري الجراح العملية من: ${f(o.console_facility)} · خط الاتصال ${o.link}` : null, `- الجراح: ${s.name_ar} (${N.STR.ar.level[s.level]})`, `- أقرب موعد: ${d}`, o.savings ? `- يوفّر على المريض: ${Math.round(o.savings.km_avoided_round_trip)} كم ذهابًا وإيابًا، والعملية أبكر بـ ${o.savings.days_saved} يوم` : null, '- أسباب التوصية:', ...lines, '', 'القرار النهائي للطبيب المعالج. هذه مسودة مبنية على بيانات تجريبية.'].filter((x) => x !== null).join('\n')
      : [`# Referral draft — ${w.id}`, '', `- Patient (pseudonym): ${w.patient} · age band ${w.age_band}`, `- Procedure: ${p.en} (${p.code}) · priority ${w.priority}`, `- Mode: ${o.mode === 'telesurgery' ? 'remote robotic surgery' : 'onsite robotic surgery'}`, `- Patient site: ${f(o.patient_facility)}`, o.console_facility ? `- Console: ${f(o.console_facility)} · link ${o.link}` : null, `- Surgeon: ${s.name_en} (${N.STR.en.level[s.level]})`, `- Earliest slot: ${d}`, o.savings ? `- Travel avoided: ${Math.round(o.savings.km_avoided_round_trip)} km round trip · ${o.savings.days_saved} days sooner` : null, '- Why this option:', ...lines, '', 'The treating clinician decides. Demo draft on synthetic data.'].filter((x) => x !== null).join('\n');
  }
  function acceptOption(w, o) {
    let session = null;
    if (o.mode === 'telesurgery') {
      session = state.sessions.find((s) => s.wl === w.id && s.option.id === o.id) || createSession(w, o);
      toast(t('toast_session') + ' · ' + session.id);
    }
    const bg = modal(`<h2>${esc(t('referral'))}</h2><div class="row"><button class="btn on" data-lang="ar">العربية</button><button class="btn" data-lang="en">English</button></div><div class="md" id="refText" style="margin-block-start:8px"></div>
      ${session ? `<div class="row" style="margin-block-start:12px">${st('green', ar() ? 'تمت جدولة العملية ' + session.id : 'Session ' + session.id + ' scheduled')}<span class="sep"></span><a class="btn primary" href="#/telesurgery/${session.id}" data-close>${esc(t('open_session'))}</a></div>` : ''}`);
    const show = (lang) => { $('#refText', bg).textContent = referralText(w, o, lang); $$('[data-lang]', bg).forEach((b) => b.classList.toggle('on', b.dataset.lang === lang)); $('#refText', bg).dir = lang === 'ar' ? 'rtl' : 'ltr'; };
    $$('[data-lang]', bg).forEach((b) => (b.onclick = () => show(b.dataset.lang)));
    show(state.lang);
  }

  /* ---------------- Telesurgery ---------------- */
  function createSession(w, o) {
    const s = { id: 'TS-' + String(state.sessions.length + 1).padStart(4, '0'), wl: w.id, procedure: w.procedure, option: o, state: 'scheduled', consent: true, approver: '', events: [], frames: [] };
    state.sessions.push(s);
    return s;
  }
  function demoSession() {
    const w = db.waitlist.find((x) => x.id === 'WL-JZN-0001');
    const o = S.recommend(w.id).options.find((x) => x.mode === 'telesurgery');
    return state.sessions.find((s) => s.wl === w.id) || createSession(w, o);
  }
  function Telemetry(link, seed) {
    const rnd = A.mulberry32(seed);
    let mode = 'normal', since = 0, gapUntil = 0;
    const noise = (a) => (rnd() - 0.5) * 2 * a;
    return {
      inject(name, t0) { if (name === 'gap') gapUntil = t0 + 3000; else { mode = name === 'recover' ? 'normal' : name; since = t0; } },
      frame(tms) {
        if (tms < gapUntil) return null;
        const norm = (k) => ({ rtt_ms: Math.max(5, link.baseRtt * k + noise(3) + (rnd() < 0.02 ? 15 : 0)), jitter_ms: Math.max(0.3, link.baseJitter + noise(1)), loss_pct: Math.max(0, link.baseLoss * rnd() * 2) });
        let primary = norm(1), backup = norm(1.12);
        const ramp = Math.min(1, (tms - since) / 1500);
        if (mode === 'link_degradation') primary = { rtt_ms: link.baseRtt + ramp * (215 - link.baseRtt) + noise(8), jitter_ms: 4 + ramp * 22 + noise(2), loss_pct: 0.2 + ramp * 0.5 };
        if (mode === 'link_loss') { primary = { rtt_ms: 420 + noise(30), jitter_ms: 60, loss_pct: 6 }; backup = tms - since > 400 ? { rtt_ms: 330 + noise(30), jitter_ms: 45, loss_pct: 4 } : backup; }
        return { t: tms, primary, backup };
      },
    };
  }
  const stateBand = { live: 'green', scheduled: 'grey', completed: 'grey', degraded: 'amber', failover: 'amber', unknown: 'amber', local_takeover: 'red' };
  function renderTelesurgery(main, r) {
    let sid = r.parts[1];
    if (sid === 'demo') { sid = demoSession().id; history.replaceState(null, '', '#/telesurgery/' + sid); }
    const s = state.sessions.find((x) => x.id === sid);
    if (!s) {
      main.innerHTML = viewHead('telesurgery') + `<div class="scroll"><div class="grid ts-list"><div class="panel"><h2>${esc(t('sessions'))}</h2>
        ${state.sessions.length ? `<table>${state.sessions.map((x) => `<tr class="click" data-s="${x.id}"><td class="num">${x.id}</td><td>${esc(pname(x.procedure))}</td><td>${esc(fname(x.option.patient_facility))}</td><td>${st(stateBand[x.state], t('state.' + x.state))}</td></tr>`).join('')}</table>` : `<p class="muted">${esc(t('no_session'))}</p>`}
        <a class="btn primary" href="#/telesurgery/demo">${esc(t('demo_session'))}</a></div>
        <div class="panel"><h2>${esc(t('links'))}</h2><div class="tbl-x"><table class="nowrap"><tr><th>ID</th><th>${ar() ? 'من' : 'From'}</th><th>${ar() ? 'إلى' : 'To'}</th><th>${esc(t('green24'))}</th><th>${esc(t('check.backup'))}</th></tr>
        ${db.links.filter((l) => inScope(l.console_facility) || inScope(l.remote_facility)).map((l) => `<tr><td class="num">${l.id}</td><td class="small">${esc(fname(l.console_facility))}</td><td class="small">${esc(fname(l.remote_facility))}</td><td>${st(l.greenShare24h >= 0.98 ? 'green' : l.greenShare24h >= 0.9 ? 'amber' : 'red', fmtPct(l.greenShare24h, 1))}</td><td>${l.backup_provider ? st('green', l.backup_provider) : st('red', '—')}</td></tr>`).join('')}</table></div></div></div></div>`;
      $$('[data-s]').forEach((tr) => (tr.onclick = () => (location.hash = '#/telesurgery/' + tr.dataset.s)));
      return;
    }
    const o = s.option;
    const surgeon = db.staffById[o.surgeon];
    main.innerHTML = viewHead('telesurgery') + `<div class="scroll">
      <div class="panel"><div class="row"><b class="num">${s.id}</b><span>·</span><span>${esc(pname(s.procedure))}</span><span>·</span><span class="small">${esc(t('patient_site'))}: <b>${esc(fname(o.patient_facility))}</b></span><span>·</span><span class="small">${esc(t('console_from'))}: <b>${esc(fname(o.console_facility))}</b></span><span>·</span><span class="small">${esc(nm(surgeon))}</span><span>·</span><span class="num small">${o.link}</span><span>·</span><span class="small">${s.wl}</span></div></div>
      <div id="tsBody" style="margin-block-start:14px"></div></div>`;
    if (s.state === 'scheduled') renderPreflight(s); else renderLive(s);
  }
  function renderPreflight(s) {
    const body = $('#tsBody');
    const pf = S.preflight(s.option, { consent: s.consent, procedure: s.procedure });
    const vb = { GO: 'green', CONDITIONAL: 'amber', NO_GO: 'red' }[pf.verdict];
    body.innerHTML = `<div class="grid g2" style="align-items:start"><div class="panel"><h2>${esc(t('preflight'))}</h2><table><tr><th></th><th>${ar() ? 'القيمة' : 'Value'}</th><th>${ar() ? 'المطلوب' : 'Threshold'}</th><th></th></tr>
      ${pf.checks.map((c) => `<tr><td>${esc(t('check.' + c.name))}</td><td class="num">${esc(pfText(c, 'value'))}</td><td class="num muted small">${esc(pfText(c, 'threshold'))}</td><td>${st(c.status, t('band.' + c.status))}</td></tr>`).join('')}</table>
      <label class="row small" style="margin-block-start:10px"><input type="checkbox" id="consent" ${s.consent ? 'checked' : ''}> ${esc(t('consent_recorded'))}</label></div>
      <div class="panel"><div class="banner ${vb}"><span class="verdict">${ICON[vb]} ${esc(t('verdict.' + pf.verdict))}</span></div>
        ${pf.verdict === 'CONDITIONAL' ? `<div style="margin-block-start:10px"><label class="small">${esc(t('approver'))}</label><input id="approver" class="btn" style="inline-size:100%;cursor:text" value="${esc(s.approver)}"></div>` : ''}
        <div class="row" style="margin-block-start:12px"><button class="btn primary" id="startBtn">${esc(t('start'))}</button></div>
        <p class="small muted">${esc(t('readonly_note'))}</p>
        <h3>${ar() ? 'المرجع' : 'Reference'}</h3><button class="cite" data-doc="SOP" data-idx="0">${esc(ar() ? N.DOCS[0].title_ar + ' › ' + N.DOCS[0].sections[0].ar : N.DOCS[0].title_en + ' › ' + N.DOCS[0].sections[0].en)}</button></div></div>`;
    const canStart = () => pf.verdict === 'GO' || (pf.verdict === 'CONDITIONAL' && ($('#approver')?.value || '').trim().length > 1);
    const upd = () => { $('#startBtn').disabled = !canStart(); };
    upd();
    $('#approver')?.addEventListener('input', (e) => { s.approver = e.target.value; upd(); });
    $('#consent').onchange = (e) => { s.consent = e.target.checked; renderPreflight(s); };
    $('#startBtn').onclick = () => { s.state = 'live'; s.events.push({ to: 'live', reason: 'session_started', t: 0, at: Date.now() }); toast(t('toast_started')); renderLive(s); };
  }
  function renderLive(s) {
    const body = $('#tsBody');
    const link = db.links.find((l) => l.id === s.option.link);
    const admin = state.role === 'demo_admin';
    body.innerHTML = `<div id="banner"></div>
      <div class="grid" style="grid-template-columns:2fr 1fr;margin-block-start:12px;align-items:start">
        <div class="grid">
          <div class="panel"><div class="pathind" id="pathInd"></div></div>
          <div class="panel"><h2>RTT (ms)</h2><div class="chart" id="cRtt"></div></div>
          <div class="grid g2"><div class="panel"><h2>${ar() ? 'ثبات الاتصال' : 'Jitter'} (ms)</h2><div class="chart" id="cJit"></div></div><div class="panel"><h2>${ar() ? 'فقدان البيانات' : 'Packet loss'} (%)</h2><div class="chart" id="cLoss"></div></div></div>
        </div>
        <div class="grid">
          <div class="panel" id="localBox" style="display:none"><h2>${esc(t('local_checklist'))}</h2><ol class="small">${t('local_steps').map((x) => `<li><label><input type="checkbox"> ${esc(x)}</label></li>`).join('')}</ol>
            <button class="cite" data-doc="SOP" data-idx="2">${esc(ar() ? 'دليل الإجراءات › انقطاع الخط الرئيسي' : 'SOP › Link loss')}</button></div>
          ${admin ? `<div class="panel"><h2>${esc(t('scenarios'))}</h2><div class="row">${['link_degradation', 'link_loss', 'gap', 'recover'].map((k) => `<button class="btn small" data-sc="${k}">${esc(t('sc.' + k))}</button>`).join('')}</div><div class="small muted" style="margin-block-start:6px">Ctrl+Shift+D / L / G / R</div></div>` : ''}
          <div class="panel"><h2>${esc(t('timeline'))}</h2><ul class="timeline" id="tl"></ul></div>
          <div class="panel"><button class="btn" id="doneBtn" style="inline-size:100%">■ ${esc(t('complete'))}</button></div>
        </div></div>`;
    const sm = new A.SessionStateMachine();
    if (s.state !== 'live' && s.state !== 'completed') sm.state = s.state;
    const sim = Telemetry(link, 2030 + state.sessions.indexOf(s));
    const t0 = performance.now();
    const now = () => Math.round(performance.now() - t0);
    const frames = [];
    const mk = (id, key, thr) => chart($(id), {
      animation: false, grid: { left: 42, right: 12, top: 18, bottom: 24 }, legend: { top: 0, right: 0, textStyle: { color: css('--muted') }, itemHeight: 8 },
      xAxis: { type: 'value', min: -60, max: 0, ...axisStyle(), axisLabel: { color: css('--muted'), formatter: (v) => v + 's' } },
      yAxis: { type: 'value', ...axisStyle(), min: 0 },
      series: [
        { name: t('path.primary'), type: 'line', showSymbol: false, data: [], lineStyle: { color: css('--brand'), width: 2 }, itemStyle: { color: css('--brand') },
          markLine: { silent: true, symbol: 'none', data: [{ yAxis: thr.green_max, lineStyle: { color: css('--green'), type: 'dashed' } }, { yAxis: thr.amber_max, lineStyle: { color: css('--red'), type: 'dashed' } }], label: { show: false } } },
        { name: t('path.backup'), type: 'line', showSymbol: false, data: [], lineStyle: { color: css('--gold'), width: 2, type: [6, 3] }, itemStyle: { color: css('--gold') } },
      ],
    });
    const cR = mk('#cRtt', 'rtt_ms', CFG.preflight.rtt_ms), cJ = mk('#cJit', 'jitter_ms', CFG.preflight.jitter_ms), cL = mk('#cLoss', 'loss_pct', CFG.preflight.loss_pct);
    const clock = (ms) => { const sec = Math.floor(ms / 1000); return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`; };
    function pushEvents(evs) {
      for (const e of evs) { s.events.push({ ...e, at: Date.now() }); s.state = e.to; }
      if (evs.length) paintStatus();
    }
    function paintStatus() {
      const band = stateBand[s.state];
      $('#banner').innerHTML = `<div class="banner ${band}">${ICON[band]} ${esc(t('state.' + s.state))}<span class="sep"></span><span class="small" style="font-weight:600">${esc(t('active_path'))}: ${esc(t('path.' + sm.activePath))}</span></div>`;
      $('#pathInd').innerHTML = ['primary', 'backup'].map((p) => { const last = frames[frames.length - 1]; const m = last && last[p]; const ps = m ? A.pathStatus(m) : 'grey'; return `<div class="${sm.activePath === p ? 'active' : ''}"><div class="row"><b>${esc(t('path.' + p))}</b><span class="sep"></span>${st(ps, ps === 'grey' ? '—' : t('band.' + ps))}</div><div class="small muted ltr num">${m ? `RTT ${m.rtt_ms.toFixed(0)} ms · jitter ${m.jitter_ms.toFixed(1)} ms · loss ${m.loss_pct.toFixed(2)}%` : '—'}</div><div class="small muted">${p === 'primary' ? esc(link.primary_provider) : esc(link.backup_provider || '—')}</div></div>`; }).join('');
      $('#tl').innerHTML = s.events.map((e) => `<li><span class="num muted">${clock(e.t)}</span>${st(stateBand[e.to] || 'grey', t('state.' + e.to))}<span class="small muted">${esc(e.reason)}</span></li>`).join('');
      $('#localBox').style.display = ['degraded', 'local_takeover', 'failover'].includes(s.state) ? '' : 'none';
    }
    paintStatus();
    if (s.state === 'completed') { $('#doneBtn').disabled = true; return; }
    later(() => {
      const tt = now();
      const f = sim.frame(tt);
      if (f) { frames.push(f); if (frames.length > 600) frames.shift(); pushEvents(sm.onFrame(f)); }
    }, 100);
    later(() => pushEvents(sm.tick(now())), 250);
    later(() => {
      const tt = now();
      for (const [c, k] of [[cR, 'rtt_ms'], [cJ, 'jitter_ms'], [cL, 'loss_pct']]) {
        c.setOption({ series: [{ data: frames.map((f) => [(f.t - tt) / 1000, f.primary[k]]) }, { data: frames.map((f) => [(f.t - tt) / 1000, f.backup[k]]) }] });
      }
      if (frames.length % 5 === 0) paintStatus();
    }, 300);
    const inject = (name) => { sim.inject(name, now()); s.events.push({ to: s.state, reason: 'scenario:' + name, t: now(), at: Date.now() }); toast(t('toast_scenario')); paintStatus(); };
    $$('[data-sc]').forEach((b) => (b.onclick = () => inject(b.dataset.sc)));
    const keys = (e) => {
      if (!(e.ctrlKey && e.shiftKey) || state.role !== 'demo_admin') return;
      const m = { KeyD: 'link_degradation', KeyL: 'link_loss', KeyG: 'gap', KeyR: 'recover' }[e.code];
      if (m) { e.preventDefault(); inject(m); }
    };
    window.addEventListener('keydown', keys);
    current.cleanup.push(() => window.removeEventListener('keydown', keys));
    $('#doneBtn').onclick = () => {
      s.state = 'completed';
      s.events.push({ to: 'completed', reason: 'session_completed', t: now(), at: Date.now() });
      toast(t('toast_done'));
      state.extraKpi = { teleDone: state.extraKpi.teleDone + 1, kmDone: state.extraKpi.kmDone + Math.round(s.option.savings?.km_avoided_round_trip || 0) };
      render();
      $('#tsBody').insertAdjacentHTML('afterbegin', `<div class="panel" style="margin-block-end:12px">${st('green', ar() ? 'اكتملت العملية وأُضيفت إلى المؤشرات الوطنية' : 'Session complete and added to the national KPIs')} <a class="btn primary" href="#/executive" style="margin-inline-start:10px">${esc(t('nav.executive'))} →</a></div>`);
    };
  }

  /* ---------------- Planning ---------------- */
  function renderPlanning(main) {
    main.innerHTML = viewHead('planning') + `<div class="mapwrap"><div class="map" id="map"></div>
      <div class="ov-stack"><div class="overlay" id="legendBox"></div></div>
      <aside class="mapside" style="inline-size:440px" id="side"></aside></div>`;
    const map = makeMap($('#map'));
    const reg = regionLayer(map, 'coverage_200km');
    cityLabels(map);
    const active = S.activeSites();
    coverageLayer(map, active, css('--faint'), '3 6');
    let pickLayer = L.layerGroup().addTo(map);
    facilityLayer(map, { onClick: openFacility });
    $('#legendBox').innerHTML = `<b class="small">${esc(t('metric.coverage_200km'))}</b> ${info('coverage_200km')}<div class="legend-steps">${reg.pal.map((c) => `<i style="background:${c}"></i>`).join('')}</div><div class="legend-ends"><span>${esc(fmtPct(reg.lo))}</span><span>${esc(fmtPct(reg.hi))}</span></div><div class="small muted" style="margin-block-start:6px">◌ ${esc(t('layers.coverage'))}</div>`;
    const eq = S.equity('coverage_200km');
    const rr = Object.fromEntries(S.equity('robotic_rate').map((x) => [x.region, x.value]));
    const mt = Object.fromEntries(S.equity('median_travel_km').map((x) => [x.region, x.value]));
    const progRobots = db.robots.filter((r) => db.facById[r.facility].telesurgery_role !== 'remote_site' && inScope(r.facility));
    $('#side').innerHTML = `<div class="panel"><h2>${esc(t('equity'))}</h2><table><tr><th>${esc(t('region'))}</th><th>${esc(t('metric.coverage_200km'))} ${info('coverage_200km')}</th><th>${esc(t('metric.robotic_rate'))}</th><th>${esc(t('metric.median_travel_km'))}</th></tr>
      ${eq.sort((a, b) => a.value - b.value).map((x) => `<tr><td>${esc(rname(x.region))}</td><td>${st(bandOf(x.value, 0.8, 0.4), fmtPct(x.value))}</td><td class="num">${fmt(rr[x.region], 1)}</td><td class="num">${fmt(mt[x.region])}</td></tr>`).join('')}</table></div>
      <div class="panel" style="margin-block-start:12px"><h2>${esc(t('next_robot'))} ${info('placement')}</h2><div class="row small"><label>${ar() ? 'النطاق (كم)' : 'Radius (km)'} <input id="rad" type="number" value="200" style="inline-size:70px" class="btn"></label><label>${ar() ? 'عدد المقترحات' : 'Top N'} <input id="topn" type="number" value="3" style="inline-size:56px" class="btn"></label><button class="btn primary" id="runNR">${esc(t('run'))}</button></div><div id="nrOut" style="margin-block-start:8px"></div></div>
      <div class="panel" style="margin-block-start:12px"><h2>${esc(t('robot_down'))}</h2><div class="row small"><select id="rdR">${progRobots.map((r) => `<option value="${r.id}">${r.id} · ${esc(fname(r.facility))}</option>`).join('')}</select><label>${esc(t('for_days'))} <input id="rdD" type="number" value="7" style="inline-size:56px" class="btn"></label><button class="btn primary" id="runRD">${esc(t('run'))}</button></div><div id="rdOut" style="margin-block-start:8px"></div></div>`;
    function runNR() {
      const res = S.nextRobot(+$('#rad').value || 200, +$('#topn').value || 3);
      map.removeLayer(pickLayer);
      pickLayer = L.layerGroup().addTo(map);
      res.forEach((p, i) => {
        const f = db.facById[p.facility];
        L.circle([f.lat, f.lon], { radius: (+$('#rad').value || 200) * 1000, color: css('--accent'), weight: 2, dashArray: '6 6', fillOpacity: 0.08 }).addTo(pickLayer);
        L.marker([f.lat, f.lon], { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: `<div class="fac-dot hl" style="width:30px;height:30px;background:var(--brand);border-color:#fff;color:#fff;font-size:13px">${i + 1}</div>` }) }).bindTooltip(esc(fname(f.id))).addTo(pickLayer);
      });
      if (res[0]) { const f = db.facById[res[0].facility]; map.flyTo([f.lat, f.lon], 6, { duration: 1 }); }
      $('#nrOut').innerHTML = res.length ? `<table><tr><th>#</th><th>${ar() ? 'المستشفى' : 'Facility'}</th><th>${esc(t('pop_covered'))}</th><th>${esc(t('wl_covered'))}</th><th>${esc(t('demand'))}</th><th>${esc(t('km_saved'))}</th></tr>${res.map((p, i) => `<tr data-region="${p.region}"><td class="num">${fmt(i + 1)}</td><td>${esc(fname(p.facility))}<div class="small muted">${esc(rname(p.region))} · ${esc(t('gain'))} <span class="num">${fmt(p.gain)}</span></div></td><td class="num">${fmt(p.population_covered)}</td><td class="num">${fmt(p.waitlist_covered)}</td><td class="num">${fmt(p.yearly_demand_est)}</td><td class="num">${fmt(p.km_avoided)}</td></tr>`).join('')}</table>` : `<p class="muted">—</p>`;
    }
    function runRD() {
      const r = S.robotDown($('#rdR').value, +$('#rdD').value || 7);
      $('#rdOut').innerHTML = `<div class="grid g3 small"><div>${esc(t('affected'))}<div class="num" style="font-size:20px;font-weight:700">${fmt(r.affected)}</div></div><div>${esc(t('added_km'))}<div class="num" style="font-size:20px;font-weight:700">${fmt(r.added_km)}</div></div><div>${esc(t('added_delay'))}<div class="num" style="font-size:20px;font-weight:700">${fmt(r.added_delay_days)}</div></div></div>
        <div class="row small" style="margin-block:6px">${st('green', t('reassigned') + ': ' + fmt(r.reassignments.length))}${st(r.unplaceable.length ? 'red' : 'grey', t('unplaceable') + ': ' + fmt(r.unplaceable.length))}</div>
        <table class="small">${r.reassignments.slice(0, 8).map((x) => `<tr><td class="num">${x.surgery}</td><td>${esc(pname(x.procedure))}</td><td>→ ${esc(fname(x.to_facility))}</td><td class="num">+${fmt(x.added_km)} km</td><td class="num">+${esc(cnt(x.delay_days, 'day'))}</td></tr>`).join('')}${r.unplaceable.slice(0, 5).map((x) => `<tr><td class="num">${x.surgery}</td><td>${esc(pname(x.procedure))}</td><td colspan="3">${st('red', t('unplaceable'))}</td></tr>`).join('')}</table>`;
    }
    $('#runNR').onclick = runNR;
    $('#runRD').onclick = runRD;
    runNR();
  }

  /* ---------------- Quality & workforce ---------------- */
  function renderQuality(main, r) {
    const proc = r.params.get('procedure') || 'GEN-SLV';
    const uf = r.params.get('uf') || (r.params.get('idle') === '1' ? 'idle' : 'all');
    const Q = (k) => t('ql.' + k);
    const IC = {
      outcome: '<path d="M4 19h16M7 16V9M12 16V5M17 16v-4"/>',
      robot: '<rect x="5" y="8" width="14" height="10" rx="2"/><path d="M12 4v4M9 13h.01M15 13h.01"/>',
      load: '<path d="M4 18a8 8 0 1116 0"/><path d="M12 18l5-6"/>',
      badge: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 10h8M8 14h5"/>',
    };
    const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

    // Data for the summary strip
    const outAll = [];
    for (const p of db.procedures) for (const pt of S.funnel(p.code).points) if (pt.outlier && inScope(pt.facility)) outAll.push({ ...pt, procedure: p.code });
    const robotsAll = db.robots.filter((x) => db.facById[x.facility].telesurgery_role !== 'remote_site' && inScope(x.facility)).map((x) => ({ r: x, u: S.robotUtilization(x.id, -90, -1) }));
    const idleN = robotsAll.filter((x) => x.u < CFG.assets.idle_max).length;
    const overN = robotsAll.filter((x) => x.u > CFG.assets.overloaded_min).length;
    const exp = S.alerts().filter((a) => (a.kind === 'licence' || a.kind === 'privilege') && inScope(a.facility)).sort((a, b) => a.data.days - b.data.days);
    const tile = (target, cls, icon, val, label) => `<button class="qtile ${cls}" data-jump="${target}"><span class="ic">${svg(icon)}</span><span><span class="v num">${fmt(val)}</span><span class="l">${esc(label)}</span></span></button>`;

    main.innerHTML = viewHead('quality') + `<div class="scroll">
      <div class="qtiles">
        ${tile('qOutcome', outAll.length ? 'red' : 'ok', IC.outcome, outAll.length, Q('t_outliers'))}
        ${tile('qRobots', idleN ? 'amber' : 'ok', IC.robot, idleN, Q('t_idle'))}
        ${tile('qRobots', overN ? 'red' : 'ok', IC.load, overN, Q('t_over'))}
        ${tile('qExpiry', exp.length ? 'amber' : 'ok', IC.badge, exp.length, Q('t_expiry'))}
      </div>
      <div class="qgrid">
        <section class="panel qpanel" id="qOutcome">
          <div class="qhead"><h2>${esc(Q('outcome_title'))}</h2>${info('funnel')}</div>
          <p class="qsub">${esc(Q('outcome_sub'))}</p>
          <div class="qbar"><label>${esc(Q('procedure'))}</label><select id="procSel">${db.procedures.map((p) => `<option value="${p.code}" ${p.code === proc ? 'selected' : ''}>${esc(nm(p))}</option>`).join('')}</select></div>
          <div class="chart" id="funnel" style="block-size:300px"></div>
          <div class="qlegend">
            <span><i class="dot" style="background:var(--gold-strong)"></i>${esc(Q('lg_hosp'))}</span>
            <span><i class="ln" style="border-color:var(--muted);border-style:solid"></i>${esc(t('national_rate'))}</span>
            <span><i class="ln" style="border-color:var(--amber)"></i>${esc(Q('lg_95'))}</span>
            <span><i class="ln" style="border-color:var(--red)"></i>${esc(Q('lg_998'))}</span>
            <span><i class="dot" style="background:var(--red)"></i>${esc(Q('lg_out'))}</span>
          </div>
          <div id="outl"></div>
        </section>

        <section class="panel qpanel" id="qRobots">
          <div class="qhead"><h2>${esc(t('idle_robots'))}</h2>${info('robot_utilization')}</div>
          <p class="qsub">${esc(Q('util_sub'))}</p>
          <div class="qbar"><div class="seg" id="ufSeg">${[['all', Q('f_all'), robotsAll.length], ['idle', Q('f_idle'), idleN], ['over', Q('f_over'), overN]].map(([k, l, n]) => `<button data-uf="${k}" class="${uf === k ? 'on' : ''}">${esc(l)} <span class="num">(${fmt(n)})</span></button>`).join('')}</div></div>
          <div class="qlist" id="utilT"></div>
          <div class="qlegend"><span><i class="sq" style="background:var(--amber)"></i>${esc(t('idle'))}</span><span><i class="sq" style="background:var(--green)"></i>${esc(Q('normal'))}</span><span><i class="sq" style="background:var(--red)"></i>${esc(t('overloaded'))}</span></div>
        </section>

        <section class="panel qpanel" id="qLearning">
          <div class="qhead"><h2>${esc(t('learning'))}</h2>${info('learning')}</div>
          <p class="qsub">${esc(Q('lc_sub'))}</p>
          <div class="qbar"><label>${esc(Q('surgeon_proc'))}</label><select id="lcSel"></select></div>
          <div class="chart" id="lc" style="block-size:260px"></div>
          <div class="qfacts" id="lcNote"></div>
        </section>

        <section class="panel qpanel" id="qExpiry">
          <div class="qhead"><h2>${esc(t('expiry'))}</h2></div>
          <p class="qsub">${esc(Q('exp_sub'))}</p>
          <div class="qlist" id="expT"></div>
        </section>
      </div></div>`;

    $$('.qtile', main).forEach((b) => (b.onclick = () => $('#' + b.dataset.jump).scrollIntoView({ behavior: 'smooth', block: 'start' })));
    $('#procSel').onchange = (e) => { setParams({ procedure: e.target.value }); render(); };
    $$('#ufSeg [data-uf]').forEach((b) => (b.onclick = () => { setParams({ uf: b.dataset.uf === 'all' ? '' : b.dataset.uf, idle: '' }); render(); }));

    // 1) Outcomes funnel
    const F = S.funnel(proc);
    const pts = F.points.filter((p) => inScope(p.facility));
    chart($('#funnel'), {
      animation: false, grid: { left: 44, right: 18, top: 34, bottom: 44 },
      tooltip: { trigger: 'item', formatter: (p) => (p.data && p.data.fid ? `<b>${esc(fname(p.data.fid))}</b><br>${esc(cnt(p.data.value[0], 'case'))} · ${esc(Q('compl'))} ${fmt(p.data.value[1], 1)}%` : '') },
      xAxis: { type: 'value', name: Q('x_cases'), nameLocation: 'middle', nameGap: 28, ...axisStyle() },
      yAxis: { type: 'value', name: Q('y_rate'), nameLocation: 'end', nameGap: 12, ...axisStyle(), nameTextStyle: { color: css('--muted'), align: 'left', fontFamily: 'Plex Arabic', fontSize: 12 }, min: 0 },
      series: [
        { type: 'line', showSymbol: false, data: F.curve.map((c) => [c.n, c.u998 * 100]), lineStyle: { color: css('--red'), type: 'dashed', width: 1.5 }, tooltip: { show: false } },
        { type: 'line', showSymbol: false, data: F.curve.map((c) => [c.n, c.u95 * 100]), lineStyle: { color: css('--amber'), type: 'dashed', width: 1.5 }, tooltip: { show: false } },
        { type: 'line', showSymbol: false, data: F.curve.map((c) => [c.n, F.p0 * 100]), lineStyle: { color: css('--muted'), width: 1.5 }, tooltip: { show: false } },
        { type: 'line', showSymbol: false, data: F.curve.map((c) => [c.n, c.l95 * 100]), lineStyle: { color: css('--amber'), type: 'dashed', opacity: 0.4 }, tooltip: { show: false } },
        { type: 'scatter', data: pts.map((p) => ({ fid: p.facility, value: [p.n, p.rate * 100], symbolSize: p.outlier ? 16 : 10,
          itemStyle: p.hollow ? { color: 'transparent', borderColor: css('--gold-strong'), borderWidth: 2 } : { color: p.outlier ? css('--red') : css('--gold-strong'), borderColor: '#fff', borderWidth: 1 } })) },
      ],
    });
    const outl = pts.filter((p) => p.outlier);
    $('#outl').innerHTML = F.p0 === 0 ? `<div class="qempty">${esc(t('flag.insufficient_data'))}</div>`
      : outl.length ? outl.map((p) => `<button class="qrow warn" data-fac="${p.facility}"><span class="st red">✖ ${esc(t('outlier'))}</span><b>${esc(fname(p.facility))}</b><span class="sep"></span><span class="muted small num">${esc(cnt(p.n, 'case'))} · ${esc(Q('compl'))} ${fmtPct(p.rate, 1)} · ${esc(t('national_rate'))} ${fmtPct(F.p0, 1)}</span></button>`).join('')
      : `<div class="qempty ok">✔ ${esc(Q('no_outliers'))}</div>`;
    $$('#outl [data-fac]').forEach((el) => (el.onclick = () => openFacility(el.dataset.fac)));

    // 2) Robot utilization
    const rows = robotsAll.filter((x) => (uf === 'idle' ? x.u < CFG.assets.idle_max : uf === 'over' ? x.u > CFG.assets.overloaded_min : true)).sort((a, b) => a.u - b.u);
    $('#utilT').innerHTML = rows.length ? rows.map(({ r: x, u }) => {
      const band = u < CFG.assets.idle_max ? 'amber' : u > CFG.assets.overloaded_min ? 'red' : 'green';
      return `<button class="qrow util" data-fac="${x.facility}"><span class="rid num">${x.id}</span><span class="fn">${esc(fname(x.facility))}</span><span class="bar"><i style="inline-size:${Math.min(100, u * 100).toFixed(0)}%;background:var(--${band})"></i></span><b class="num pct ${band}">${fmtPct(u)}</b></button>`;
    }).join('') : `<div class="qempty ok">✔ ${esc(Q('none_here'))}</div>`;
    $$('#utilT [data-fac]').forEach((el) => (el.onclick = () => openFacility(el.dataset.fac)));

    // 3) Learning curve
    const pairs = [];
    for (const sx of db.staff.filter((x) => x.role === 'surgeon' && inScope(x.facility))) {
      for (const p of db.procedures.filter((p) => p.specialty === sx.specialty)) { const n = S.surgeonCases(sx.id, p.code).length; if (n >= 15) pairs.push({ s: sx.id, p: p.code, n }); }
    }
    pairs.sort((a, b) => (a.s === 'S-0001' && a.p === 'THX-LOB' ? -1 : b.s === 'S-0001' && b.p === 'THX-LOB' ? 1 : b.n - a.n));
    const sel = r.params.get('lc') || (pairs[0] ? pairs[0].s + '|' + pairs[0].p : '');
    $('#lcSel').innerHTML = pairs.slice(0, 60).map((x) => `<option value="${x.s}|${x.p}" ${x.s + '|' + x.p === sel ? 'selected' : ''}>${esc(sname(x.s))} — ${esc(pname(x.p))} (${esc(cnt(x.n, 'case'))})</option>`).join('');
    $('#lcSel').onchange = (e) => { setParams({ lc: e.target.value }); render(); };
    if (sel) {
      const [sid, pc] = sel.split('|');
      const lc = S.learningCurve(sid, pc);
      const maxN = Math.max(...lc.points.map((p) => p[0]));
      chart($('#lc'), {
        animation: false, grid: { left: 44, right: 18, top: 34, bottom: 44 },
        tooltip: { trigger: 'item', formatter: (p) => `${esc(Q('case_no'))} ${p.value[0]} · ${fmt(p.value[1])} ${esc(Q('minutes'))}` },
        xAxis: { type: 'value', name: Q('case_no'), nameLocation: 'middle', nameGap: 28, ...axisStyle(), max: maxN },
        yAxis: { type: 'value', name: Q('op_time'), nameLocation: 'end', nameGap: 12, ...axisStyle(), nameTextStyle: { color: css('--muted'), align: 'left', fontFamily: 'Plex Arabic', fontSize: 12 }, scale: true },
        series: [
          { type: 'scatter', data: lc.points, symbolSize: 6, itemStyle: { color: css('--gold-strong'), opacity: 0.55 } },
          lc.fit ? { type: 'line', showSymbol: false, data: Array.from({ length: maxN }, (_, i) => [i + 1, +lc.fit.predict(i + 1).toFixed(1)]), lineStyle: { color: css('--brand'), width: 3 }, tooltip: { show: false },
            markLine: lc.fit.plateau ? { symbol: 'none', silent: true, data: [{ xAxis: lc.fit.plateau }], lineStyle: { color: css('--amber'), type: 'dashed', width: 2 }, label: { show: false } } : undefined } : { type: 'line', data: [] },
        ],
      });
      const fact = (label, val, cls = '') => `<div class="qfact ${cls}"><span class="l">${esc(label)}</span><b class="num">${esc(val)}</b></div>`;
      $('#lcNote').innerHTML = lc.fit
        ? fact(Q('f_cases'), cnt(lc.points.length, 'case')) + fact(Q('f_first'), `${fmt(lc.fit.predict(1))} ${Q('minutes')}`) + fact(Q('f_now'), `${fmt(lc.fit.predict(maxN))} ${Q('minutes')}`, 'good') + (lc.fit.plateau ? fact(Q('f_plateau'), `${Q('case_no')} ${fmt(lc.fit.plateau)}`, 'warn') : '')
        : `<div class="qempty">${esc(ar() ? 'أقل من 15 حالة: لا تكفي لرسم المنحنى' : 'Fewer than 15 cases: raw points only')}</div>`;
    }

    // 4) Licence and privilege expiry
    $('#expT').innerHTML = exp.length ? exp.map((a) => `<button class="qrow exp" data-fac="${a.facility}">
        <span class="who"><b>${esc(sname(a.staff))}</b><span class="muted small">${esc(fname(a.facility))}</span></span>
        <span class="what"><span class="st ${a.kind === 'licence' ? 'brand' : 'gold'}">${esc(t('alert_kind.' + a.kind))}</span>${a.kind === 'privilege' ? `<span class="muted small">${esc(pname(a.data.procedure))}</span>` : ''}</span>
        <span class="when">${st(a.data.days <= 30 ? 'red' : 'amber', (ar() ? 'بعد ' : 'in ') + cnt(a.data.days, 'day'))}${a.kind === 'licence' && a.data.planned_after ? `<span class="small muted">${esc(Q('booked_after'))}: <b class="num">${esc(cnt(a.data.planned_after, 'case'))}</b></span>` : ''}</span>
      </button>`).join('') : `<div class="qempty ok">✔ ${esc(Q('no_expiry'))}</div>`;
    $$('#expT [data-fac]').forEach((el) => (el.onclick = () => openFacility(el.dataset.fac)));
  }

  /* Preflight values in plain words (the service returns compact technical strings). */
  function pfText(c, which) {
    const v = String(c[which]);
    if (c.name === 'console' && which === 'value' && db.facById[v]) return fname(v);
    if (!ar()) return v;
    const n = parseFloat(v.replace(/[^0-9.]/g, ''));
    switch (c.name) {
      case 'rtt': case 'jitter': return which === 'value' ? `${fmt(n)} ملّي ثانية` : `${fmt(n)} ملّي ثانية كحد أقصى`;
      case 'loss': return which === 'value' ? `${v.replace('%', '٪')}` : `${v.replace('≤ ', '').replace('%', '٪')} كحد أقصى`;
      case 'backup': return which === 'value' ? v : `مزوّد مختلف عن ${v.replace('≠ ', '')}`;
      case 'robot': return which === 'value' ? v.replace(/ · (\w+)$/, (_, st) => ' · ' + (t('status.' + st) || st)) : 'متاح';
      case 'console': return 'متصل';
      case 'team': { const [a, b] = v.split('/'); return which === 'value' ? `${a} من ${b}` : `مكتمل (${a} من ${b})`; }
      case 'privilege': {
        if (which === 'threshold') return `ساري لأكثر من ${cnt(n, 'day')}`;
        const m = v.match(/^(\w+) · (-?\d+)d$/);
        return m ? `${t('level.' + m[1])} · ينتهي بعد ${cnt(+m[2], 'day')}` : 'لا يوجد';
      }
      case 'consent': return v === '✓' ? 'مسجّلة' : 'غير مسجّلة';
      case 'rehearsal': return which === 'value' ? `قبل ${cnt(n, 'hour')}` : `خلال آخر ${cnt(n, 'hour')}`;
      default: return v;
    }
  }

  /* ---------------- Executive ---------------- */
  function renderExecutive(main, r) {
    const wall = r.params.get('wall') === '1';
    if (wall) document.body.classList.add('wall');
    const wallCtl = wall ? `<div class="wall-dots" id="wallDots">${[0, 1, 2, 3].map((k) => `<button data-go="${k}" aria-label="${k + 1}"></button>`).join('')}</div>` : '';
    main.innerHTML = viewHead('executive', `${wallCtl}<a class="btn ${wall ? 'on' : ''}" href="#/executive${wall ? '' : '?wall=1'}"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/></svg> ${esc(wall ? t('wall_exit') : t('wall'))}</a>`) +
      `<div class="kpis" id="kpis"></div><div class="scroll"><div class="grid g2" id="execGrid">
        <div class="panel wall-panel" data-wp="0"><h2>${esc(t('region_rank'))}</h2><table id="rank"></table></div>
        <div class="panel wall-panel" data-wp="1"><h2>${esc(t('metric.coverage_200km'))} ${info('coverage_200km')}</h2><div class="map" id="emap" style="block-size:${wall ? 'calc(100vh - 430px)' : '420px'};min-block-size:320px;border-radius:10px"></div></div>
        <div class="panel wall-panel" data-wp="2"><h2>${esc(t('links'))}</h2><table id="lk"></table></div>
        <div class="panel wall-panel" data-wp="3"><h2>${esc(t('alerts'))}</h2><div id="ea"></div></div></div></div>`;
    kpiStrip($('#kpis'), { large: wall });
    const cov = Object.fromEntries(S.equity('coverage_200km').map((x) => [x.region, x.value]));
    const wl = Object.fromEntries(S.equity('waitlist').map((x) => [x.region, x.value]));
    const rr = S.equity('robotic_rate').sort((a, b) => b.value - a.value);
    $('#rank').innerHTML = `<tr><th>#</th><th>${esc(t('region'))}</th><th>${esc(t('metric.robotic_rate'))}</th><th>${esc(t('metric.coverage_200km'))}</th><th>${esc(t('metric.waitlist'))}</th></tr>` +
      rr.map((x, i) => `<tr><td class="num">${fmt(i + 1)}</td><td>${esc(rname(x.region))}</td><td class="num">${fmt(x.value, 1)}</td><td>${st(bandOf(cov[x.region], 0.8, 0.4), fmtPct(cov[x.region]))}</td><td class="num">${fmt(wl[x.region], 1)}</td></tr>`).join('');
    const map = makeMap($('#emap'));
    regionLayer(map, 'coverage_200km');
    linkLayer(map);
    facilityLayer(map, {});
    $('#lk').innerHTML = db.links.map((l) => `<tr><td class="num">${l.id}</td><td class="small">${esc(fname(l.console_facility))} → ${esc(fname(l.remote_facility))}</td><td>${st(l.greenShare24h >= 0.98 ? 'green' : l.greenShare24h >= 0.9 ? 'amber' : 'red', fmtPct(l.greenShare24h, 1))}</td></tr>`).join('');
    $('#ea').innerHTML = S.alerts().slice(0, 10).map(alertRow).join('');
    if (wall) {
      $('#execGrid').classList.remove('g2');
      let i = 0;
      const show = () => {
        $$('.wall-panel').forEach((p) => p.classList.toggle('on', +p.dataset.wp === i));
        $$('#wallDots button').forEach((b) => b.classList.toggle('on', +b.dataset.go === i));
        if (i === 1) setTimeout(() => { map.invalidateSize(); if (map._fit) map.fitBounds(map._fit); }, 60);
      };
      const go = (k) => { i = (k + 4) % 4; show(); };
      show();
      later(() => go(i + 1), 20000);
      $$('#wallDots button').forEach((b) => (b.onclick = () => go(+b.dataset.go)));
      const onKey = (e) => {
        if (e.key === 'ArrowRight') go(ar() ? i - 1 : i + 1);
        else if (e.key === 'ArrowLeft') go(ar() ? i + 1 : i - 1);
        else if (e.key === 'Escape') location.hash = '#/executive';
      };
      window.addEventListener('keydown', onKey);
      current.cleanup.push(() => window.removeEventListener('keydown', onKey));
    } else $$('.wall-panel').forEach((p) => p.classList.add('on'));
  }

  /* ---------------- Assistant dock ---------------- */
  function renderChat() {
    const root = $('#chatRoot');
    if (!state.chatOpen) { root.innerHTML = ''; return; }
    root.innerHTML = `<div class="chat"><div class="ch"><span class="av"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg></span><div><b>${esc(t('chat'))}</b><div class="sub">${esc(t('assistant_sub'))}</div></div><span class="sep"></span><button class="btn small" id="chatX">✕</button></div>
      <div class="note">${esc(t('assistant_note'))}</div>
      <div class="msgs" id="msgs"></div>
      ${state.messages.length ? '' : `<div class="sugg"><div class="lbl">${esc(t('try_asking'))}</div>${t('suggestions').map((q) => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`}
      <form class="inp" id="chatForm"><input id="chatIn" placeholder="${esc(t('chat_ph'))}" autocomplete="off"><button class="btn primary">${esc(t('send'))}</button></form></div>`;
    $('#chatX').onclick = () => { state.chatOpen = false; renderChat(); };
    $$('[data-q]', root).forEach((b) => (b.onclick = () => ask(b.dataset.q)));
    $('#chatForm').onsubmit = (e) => { e.preventDefault(); const q = $('#chatIn').value.trim(); if (q) ask(q); };
    paintMessages();
    $('#chatIn').focus();
  }
  function paintMessages() {
    const box = $('#msgs');
    if (!box) return;
    box.innerHTML = state.messages.map((m, i) => m.role === 'user' ? `<div class="msg user" dir="auto">${esc(m.text)}</div>` :
      `<div class="msg bot" dir="${m.lang === 'ar' ? 'rtl' : 'ltr'}">${esc(m.shown ?? m.text)}${m.done ? `
        ${m.citations.length ? `<div class="cites">${m.citations.map((c, j) => `<button class="cite" data-ci="${i}:${j}">[${esc(c.title)} › ${esc(c.section)}]</button>`).join('')}</div>` : ''}
        ${m.openRouting ? `<div style="margin-block-start:8px"><a class="btn small" href="#/routing?wl=${m.openRouting}">${esc(t('open_routing'))} ${m.openRouting} →</a></div>` : ''}
        ${m.toolCalls.length ? `<details class="trace"><summary>${esc(t('how'))} · ${esc(t('tools_used'))}: ${m.toolCalls.map((c) => c.name).join(', ')}</summary>${m.toolCalls.map((c) => `<div class="ltr">${esc(c.name)}(${esc(JSON.stringify(c.args))})</div>`).join('')}<div>${esc(t('as_of'))} ${esc(dateOf(0))}</div></details>` : ''}` : ''}</div>`).join('');
    box.scrollTop = box.scrollHeight;
    $$('[data-ci]', box).forEach((b) => (b.onclick = () => { const [i, j] = b.dataset.ci.split(':').map(Number); const c = state.messages[i].citations[j]; openDoc(c.docId, c.index); }));
  }
  function openDoc(docId, idx) {
    const d = N.DOCS.find((x) => x.id === docId);
    const s = d.sections[idx];
    modal(`<div class="row">${st('amber', t('demo_doc'))}</div><h2>${esc(ar() ? d.title_ar : d.title_en)}</h2><h3>${esc(ar() ? s.ar : s.en)}</h3><p dir="${ar() ? 'rtl' : 'ltr'}">${esc(ar() ? s.text_ar : s.text_en)}</p><hr style="border-color:var(--border)"><p class="small muted" dir="${ar() ? 'ltr' : 'rtl'}">${esc(ar() ? s.text_en : s.text_ar)}</p>`);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-doc]'); if (b) openDoc(b.dataset.doc, +b.dataset.idx); });
  function ask(q) {
    const lang = /[؀-ۿ]/.test(q) ? 'ar' : 'en';
    state.messages.push({ role: 'user', text: q });
    let res;
    if (state.role === 'facility_director') {
      res = { text: lang === 'ar' ? 'حسب صلاحياتك، يجيب المساعد على أسئلة المستوى الوطني فقط، ولا يعرض بيانات مستشفيات خارج نطاقك.' : 'Your scope is applied: in this demo the assistant answers national roles only and never shows facilities outside your scope.', citations: [], mapActions: [], toolCalls: [] };
    } else res = N.assistant.answer(q, lang, S);
    const m = { role: 'bot', lang, text: res.text, shown: '', citations: res.citations || [], toolCalls: res.toolCalls || [], openRouting: res.openRouting, done: false };
    state.messages.push(m);
    renderChat();
    // Stream tokens
    const words = res.text.split(/(\s+)/);
    let i = 0;
    const id = setInterval(() => {
      i += 3;
      m.shown = words.slice(0, i).join('');
      if (i >= words.length) {
        clearInterval(id); m.done = true; m.shown = m.text;
        if (res.mapActions && res.mapActions.length) {
          for (const a of res.mapActions) mapState = applyMapAction(mapState, a);
          if (route().parts.length && route().parts[0] !== '') location.hash = '#/';
          else if (current.refresh) current.refresh();
        }
      }
      paintMessages();
    }, 35);
  }

  /* ---------------- Boot ---------------- */
  window.addEventListener('hashchange', render);
  renderShell();
  render();
  setTimeout(() => { const sp = document.getElementById('splash'); if (sp) { sp.classList.add('out'); setTimeout(() => sp.remove(), 500); } }, 650);
  window.NTCC_APP = { state, db, S, applyMapAction, get mapState() { return mapState; } };
})();

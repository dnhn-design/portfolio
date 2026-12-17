/* Behaviour a live map gets when it is shown inside the Transit-pedia page (and a little of it when opened on its own):
   - the page's top bar owns the light/dark toggle, so a map's own toggle button is hidden (it still works: shared/native-theme.js presses it)
   - the page's sidebar button folds the map's right-hand panel (message from the page; html.side-off)
   - the list of running trains is grouped by line, each group collapsible */
(function () {
  const root = document.documentElement, embedded = window.parent !== window;
  const css = [
    embedded ? '#themebtn,#themetog,#themeb,#theme{display:none!important}' : '',
    'html.side-off #app,html.side-off .app{grid-template-columns:minmax(0,1fr) 0!important}',
    'html.side-off #side,html.side-off #panel,html.side-off #pn,html.side-off .side{display:none!important}',
    '@media (max-width:820px){html.side-off #app,html.side-off .app{grid-template-rows:minmax(0,1fr) 0 auto!important}}',
    '.lgh{display:flex;align-items:center;gap:8px;width:100%;padding:9px 18px 4px;background:none;border:0;color:var(--dim,#7d8794);font:600 10px var(--sans,Inter,system-ui,sans-serif);letter-spacing:.07em;text-transform:uppercase;cursor:pointer;text-align:left}',
    '.lgh:hover{color:var(--fg,inherit)}',
    '.lgh svg{width:9px;height:9px;flex:none;transition:transform .2s}',
    '.lgh[aria-expanded=false] svg{transform:rotate(-90deg)}',
    '.lgh .lgn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.lgh .lgc{font-weight:500;opacity:.75;font-variant-numeric:tabular-nums}',
    '.lgb[hidden]{display:none}',
    '.lgdup .ln{display:none}',
    /* phone: just the route map on top and the running list below; the Focus key stays out of the way */
    '@media (max-width:820px),(max-height:500px){#legend,#key{display:none!important}}'
  ].join('\n');
  const st = document.createElement('style'); st.textContent = css; (document.head || root).appendChild(st);

  /* ---- the page's sidebar button ---- */
  function nudge() { window.dispatchEvent(new Event('resize')); setTimeout(() => window.dispatchEvent(new Event('resize')), 60); }
  addEventListener('message', (e) => {
    const d = e.data; if (!d || d.type !== 'transitpedia:sidebar') return;
    root.classList.toggle('side-off', !d.open); nudge();
  });

  /* ---- running list grouped by line ---- */
  const CHEV = '<svg viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const folded = new Set(); let busy = false, obs = null;
  function lineOf(row) { const n = row.querySelector(':scope > .ln') || row.querySelector(':scope > .rt') || row.querySelector('.ln') || row.querySelector('.rt'); return n ? n.textContent.split(' · ')[0].trim() : ''; }
  function regroup(list) {
    if (busy) return; busy = true;
    try {
      const kids = [...list.children], rows = kids.filter((c) => c.classList.contains('row') && lineOf(c));
      if (!rows.length) return;
      const keys = new Set(rows.map(lineOf)); if (keys.size < 2) return;       // one line only: nothing to fold
      const out = []; let run = null;
      kids.forEach((c) => {
        if (c.classList.contains('row') && lineOf(c)) { if (!run) out.push(run = new Map()); const k = lineOf(c); if (!run.has(k)) run.set(k, []); run.get(k).push(c); }
        else { run = null; out.push(c); }
      });
      const frag = document.createDocumentFragment();
      out.forEach((o) => {
        if (!(o instanceof Map)) { frag.appendChild(o); return; }
        o.forEach((rs, k) => {
          const has = rs.some((r) => r.classList.contains('sel')), shut = folded.has(k) && !has;
          const g = document.createElement('div'); g.className = 'lg'; g.dataset.lk = k;
          const h = document.createElement('button'); h.type = 'button'; h.className = 'lgh'; h.setAttribute('aria-expanded', String(!shut));
          h.innerHTML = CHEV + '<span class="lgn"></span><span class="lgc">' + rs.length + '</span>'; h.querySelector('.lgn').textContent = k;
          const b = document.createElement('div'); b.className = 'lgb'; b.hidden = shut;
          rs.forEach((r) => { const ln = r.querySelector('.ln'); if (ln && ln.textContent.trim() === k) r.classList.add('lgdup'); b.appendChild(r); });   /* the header already says the line */
          g.append(h, b); frag.appendChild(g);
        });
      });
      list.replaceChildren(frag);
    } finally { busy = false; if (obs) obs.takeRecords(); }
  }
  function setup() {
    const list = document.getElementById('list'); if (!list) return;
    if (list.hasAttribute('data-nogroup')) return;
    list.addEventListener('click', (e) => {
      const h = e.target.closest && e.target.closest('.lgh'); if (!h) return;
      const g = h.parentNode, k = g.dataset.lk, shut = h.getAttribute('aria-expanded') === 'true';
      h.setAttribute('aria-expanded', String(!shut)); g.querySelector('.lgb').hidden = shut; shut ? folded.add(k) : folded.delete(k);
    });
    obs = new MutationObserver(() => regroup(list)); obs.observe(list, { childList: true }); regroup(list);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
})();

/* Clock model. Every map simulates in the AGENCY's local time (so its schedule is valid), starting from "now" there.
   The clock shows the VIEWER's own time + zone by default; clicking it flips to the agency's time + zone (and back). */
(function () {
  const dtf = {};
  function fmtr(tz, o) { const k = tz + '|' + Object.keys(o).join(); return dtf[k] || (dtf[k] = new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz, hourCycle: 'h23' }, o))); }
  function wall(tz, d) {
    if (!tz) return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    const p = fmtr(tz, { hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(d), g = n => +p.find(x => x.type === n).value;
    return (g('hour') % 24) * 3600 + g('minute') * 60 + g('second');
  }
  function abbr(tz, d) {
    try { return fmtr(tz || undefined, { timeZoneName: 'short' }).formatToParts(d).find(x => x.type === 'timeZoneName').value; } catch (e) { return ''; }
  }
  window.__nowSec = function (tz) { return wall(tz, new Date()); };
  let agency = false; try { agency = localStorage.getItem('clkAgency') === '1'; } catch (e) {}
  const C = window.__clk = {
    get agency() { return agency; },
    parts(tSec, tz) {
      const d = new Date(); let shift = 0, ab;
      if (agency) ab = abbr(tz, d);
      else { shift = wall(null, d) - wall(tz, d); if (shift > 43200) shift -= 86400; if (shift <= -43200) shift += 86400; ab = abbr(null, d); }
      const s = (((Math.floor(tSec + shift)) % 86400) + 86400) % 86400, h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
      return { t: (h % 12 || 12) + ':' + String(m).padStart(2, '0'), ap: h >= 12 ? 'PM' : 'AM', tz: ab };
    },
    /* h:mm as fixed-width cells, so the time never changes width as it runs or is scrubbed (a missing tens-of-hours digit keeps its space) */
    cells(s) {
      const i = s.indexOf(':'), hh = s.slice(0, i), mm = s.slice(i + 1), dg = (x) => x.split('').map((c) => '<i class="dg">' + c + '</i>').join('');
      return (hh.length < 2 ? '<i class="dg" style="visibility:hidden">0</i>' : '') + dg(hh) + '<i class="co">:</i>' + dg(mm);
    },
    html(tSec, tz) { const p = C.parts(tSec, tz); return C.cells(p.t) + '<small>' + p.ap + '</small><em>' + p.tz + '</em>'; },
    toggle() { agency = !agency; try { localStorage.setItem('clkAgency', agency ? '1' : '0'); } catch (e) {} window.dispatchEvent(new Event('clkmode')); }
  };
  /* Live dot: green when the sim is at the real current time at 1x, grey otherwise; clicking it jumps back to now. */
  C.live = function (cfg) {
    const mk = () => {
      const el = document.getElementById('clock') || document.getElementById('clkBtn'); if (!el) return;
      const b = document.createElement('button'); b.id = 'livedot'; b.type = 'button'; b.innerHTML = '<i></i>';
      el.parentNode.insertBefore(b, el);
      const upd = () => {
        let d = Math.abs(cfg.get() - wall(cfg.tz, new Date())) % 86400; d = Math.min(d, 86400 - d);
        const on = cfg.on() && cfg.spd() && d < 4; b.classList.toggle('on', on);
        b.title = on ? 'Live: running at the current time' : 'Go to current time'; b.setAttribute('aria-label', b.title);
      };
      b.onclick = () => { cfg.set(wall(cfg.tz, new Date())); if (!cfg.on()) { const pl = document.getElementById('play'); if (pl) pl.click(); } upd(); };
      setInterval(upd, 400); upd();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mk); else mk();
  };
  const st = document.createElement('style');
  st.textContent = '#spd,#speed{min-width:44px;text-align:center}@media (min-width:821px){#bar{gap:18px!important;padding:8px max(20px,env(safe-area-inset-right,0px)) 9px max(20px,env(safe-area-inset-left,0px))!important;box-sizing:border-box}}.dg,.co{display:inline-block;text-align:center;font-style:normal}.dg{width:.62em}.co{width:.3em}#clock small{display:inline-block;min-width:1.75em}#clock,#clkBtn{cursor:pointer}#clock em{display:inline!important}#livedot{flex:none;width:18px;height:22px;padding:0;margin-right:2px;background:none;border:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}#livedot i{width:8px;height:8px;border-radius:50%;background:#7b8696;opacity:.6;transition:background .2s,box-shadow .2s}#livedot.on i{background:#2fbf71;opacity:1;box-shadow:0 0 0 3px rgba(47,191,113,.2)}#clkBtn .dot{display:none}';
  document.head.appendChild(st);
  function bind() {
    const el = document.getElementById('clock') || document.getElementById('clkBtn'); if (!el) return;
    el.addEventListener('click', C.toggle); el.title = 'Click to switch between your time and the agency’s time';
    window.addEventListener('clkmode', () => { try { if (typeof drawClock === 'function') drawClock(); } catch (e) {} });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
})();


/* Day-load histogram. One look for every map: bars exactly 2 css px wide with a 1 css px gap, on whole device pixels, so the
   stroke weight is identical on every map and screen. Each bar is the vehicle count at the bar's own time (no max-pooling),
   the bar under the playhead is full height. ser = counts evenly spaced over the span; frac = playhead position 0..1. */
(function () {
  const H = window.__hist = {
    layout(w, dpr) { const bw = Math.max(1, Math.round(2 * dpr)), gap = Math.max(1, Math.round(dpr)), pitch = bw + gap; return { bw, gap, pitch, N: Math.max(1, Math.floor((w + gap) / pitch)) }; },
    draw(g, ser, frac, col, ov) {
      const cv = g.canvas, w = cv.width, h = cv.height, r = cv.getBoundingClientRect(), dpr = r.width ? w / r.width : (window.devicePixelRatio || 1);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); if (!w || !h || !ser || !ser.length) return;
      const L = H.layout(w, dpr), N = L.N, n = ser.length; cv.__hl = { N, pitch: L.pitch }; cv.__ser = ser; cv.__fr = frac;
      let mx = 1; for (let i = 0; i < n; i++) if (ser[i] > mx) mx = ser[i];
      const cb = Math.min(N - 1, Math.max(0, Math.floor(frac * N))), pad = Math.round(2 * dpr), min = Math.max(1, Math.round(dpr));
      for (let i = 0; i < N; i++) {
        const v = ser[Math.min(n - 1, Math.floor((i + 0.5) * n / N))], bh = i === cb ? h : Math.max(min, Math.round(v / mx * (h - pad)));
        g.fillStyle = i === cb ? col.cur : i < cb ? col.past : col.fut; g.fillRect(i * L.pitch, h - bh, L.bw, bh);
        if (ov) { const o = ov.ser[Math.min(ov.ser.length - 1, Math.floor((i + 0.5) * ov.ser.length / N))]; if (o > 0) { g.fillStyle = ov.col; g.fillRect(i * L.pitch, h - Math.max(min, Math.round(o / mx * (h - pad))), L.bw, Math.max(min, Math.round(o / mx * (h - pad)))); } }
      }
    },
    frac(cv, clientX) { const r = cv.getBoundingClientRect(), hl = cv.__hl, x = (clientX - r.left) * (cv.width / (r.width || 1)); return Math.max(0, Math.min(0.9999, x / (hl ? hl.N * hl.pitch : cv.width))); }
  };
})();

/* Bus eye: a small eye on the Bus focus button hides every bus (vehicles, stops, names) and turns the bus lines into a faint grey street grid.
   Each map keeps its own `busOff` flag and calls __bus.mount(() => busOff, setBusOff) once its key is built.
   __bus.p(g, shape) is called from the map's path() so the base layer can tell bus lines from the rest. */
window.__bus = (function () {
  const EYE = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.2 8S3.9 3.4 8 3.4 14.8 8 14.8 8 12.1 12.6 8 12.6 1.2 8 1.2 8z"/><circle cx="8" cy="8" r="2.1"/></svg>';
  const EYE_OFF = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.2 8S3.9 3.4 8 3.4 14.8 8 14.8 8 12.1 12.6 8 12.6 1.2 8 1.2 8z" opacity=".45"/><circle cx="8" cy="8" r="2.1" opacity=".45"/><path d="M2.6 13.4 13.4 2.6"/></svg>';
  const css = document.createElement('style');
  css.textContent = '#legend .emph button .eye{display:inline-grid;place-items:center;width:20px;height:18px;margin:-2px -3px -2px 4px;border-radius:5px;vertical-align:middle;opacity:.8;cursor:pointer}' +
    '#legend .emph button .eye:hover{opacity:1;background:rgba(127,127,127,.25)}#legend .emph button .eye:focus-visible{outline:2px solid #5d7fa6;outline-offset:1px}' +
    '#legend .emph button.busoff{color:var(--dim)}#legend .emph button.busoff.on{color:var(--chip-fg)}';
  document.head.appendChild(css);
  const api = {
    off: false,
    grey() {
      const remap = !!document.querySelector('script[data-canvas="1"]'), light = document.documentElement.getAttribute('data-theme') === 'light';
      return light && !remap ? 'rgba(70,85,110,0.08)' : 'rgba(140,158,186,' + (light ? 0.07 : 0.05) + ')';
    },
    hook(g) {   // while buses are hidden, a stroke of bus shapes comes out as the grey grid
      g.__bh = 1; const bp = g.beginPath, st = g.stroke;
      g.beginPath = function () { this.__bp = false; return bp.apply(this, arguments); };
      g.stroke = function () {
        if (this.__bp && api.off) { this.save(); this.strokeStyle = api.grey(); this.lineWidth = Math.min(this.lineWidth, 0.9); this.setLineDash([]); st.apply(this, arguments); this.restore(); }
        else st.apply(this, arguments);
      };
    },
    p(g, P) { if (!g.__bh) api.hook(g); if (P.__bus) g.__bp = true; },
    mount(get, set, sel) {
      const btn = document.querySelector(sel || '.emph button[data-e="bus"]'); if (!btn || btn.querySelector('.eye')) return;
      const eye = document.createElement('span'); eye.className = 'eye'; eye.tabIndex = 0; eye.setAttribute('role', 'button');
      btn.appendChild(eye);
      const sync = () => {
        const off = get(); api.off = off; eye.innerHTML = off ? EYE_OFF : EYE; btn.classList.toggle('busoff', off);
        const l = off ? 'Show buses' : 'Hide buses'; eye.title = l; eye.setAttribute('aria-label', l); eye.setAttribute('aria-pressed', String(off));
      };
      const toggle = (e) => { e.preventDefault(); e.stopPropagation(); set(!get()); sync(); };
      eye.addEventListener('click', toggle);
      eye.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') toggle(e); });
      btn.addEventListener('click', (e) => { if (!e.target.closest('.eye') && get()) { set(false); sync(); } });   // choosing the Bus focus brings buses back
      api.sync = sync; sync();
    },
    sync() {}
  };
  return api;
})();

/* Focus key: it never changes size when you switch focus. The key box keeps the largest width and height it has had (so it can be a little
   oversized for a smaller focus, but nothing around it shifts), and the focus buttons never wrap. */
(function () {
  const css = document.createElement('style');
  css.textContent = '#legend .emph{flex-wrap:nowrap!important}#legend .emph button{white-space:nowrap;flex:1 0 0!important;padding:4px 12px!important}#legend .k-row{width:100%}#keybody:has(>.k-note),#keybody:has(>#zones),#keybody:has(>.k-fare),#keybody:has(>#knote){display:flex!important;flex-direction:column}#keybody>.k-note,#keybody>#zones,#keybody>.k-fare,#keybody>#knote{margin-top:auto}#keybody>.k-fare~.k-note{margin-top:0}#legend .k-row .emph{flex:1 1 auto}#keybody{grid-template-columns:minmax(0,100%)!important;width:max-content!important;min-width:min(300px,100%);max-width:min(420px,100%)}html #legend .emph button.on,html #legend .emph button.on:hover{background:var(--chip)!important;color:var(--chip-fg)!important}#keybody{align-content:start!important;justify-content:flex-start}';
  document.head.appendChild(css);
  let w = 0, h = 0, raf = 0, last = null, primed = false;
  function lock() {
    raf = 0;
    const lg = document.getElementById('legend'); if (!lg) return;
    const kb = document.getElementById('keybody') || lg;
    if (kb !== last) { last = kb; kb.style.minWidth = w ? w + 'px' : ''; kb.style.minHeight = h ? h + 'px' : ''; }
    if (!primed && lg.querySelector('.emph button:nth-child(2)')) { primed = true; setTimeout(prime, 60); }   // maps that draw the key after load (data fetch): measure every focus as soon as it exists
    if (!kb.offsetWidth || !kb.offsetHeight) return;          // key is collapsed
    const nw = kb.offsetWidth, nh = kb.offsetHeight;
    if (nw > w) { w = nw; kb.style.minWidth = w + 'px'; }
    if (nh > h) { h = nh; kb.style.minHeight = h + 'px'; }
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(lock); };
  const start = () => {
    const lg = document.getElementById('legend'); if (!lg) return;
    new MutationObserver(kick).observe(lg, { childList: true, subtree: true });
    let rt = 0; window.addEventListener('resize', () => { w = h = 0; last = null; const kb = document.getElementById('keybody'); if (kb) { kb.style.minWidth = kb.style.minHeight = ''; } kick(); clearTimeout(rt); rt = setTimeout(prime, 250); });
    kick(); setTimeout(kick, 600);
    window.addEventListener('load', () => setTimeout(prime, 50));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { w = h = 0; last = null; setTimeout(prime, 80); });   // web fonts change text widths: measure every focus again once they are in
  };
  /* visit every focus once, out of sight, so the key already has the size of the largest one before anyone clicks */
  function prime() {
    primed = true;
    const lg = document.getElementById('legend'); if (!lg || !lg.querySelector('.emph')) return;
    const all = () => [...lg.querySelectorAll('.emph button')], n = all().length; if (n < 2) return;
    const cur = Math.max(0, all().findIndex((b) => b.classList.contains('on'))), wasMin = lg.classList.contains('min');
    lg.style.visibility = 'hidden'; lg.classList.remove('min');
    try { for (let i = 0; i < n; i++) { const b = all()[i]; if (b) b.click(); lock(); } const c = all()[cur]; if (c) c.click(); lock(); } catch (e) { /* keep whatever was measured */ }
    if (wasMin) lg.classList.add('min'); lg.style.visibility = '';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

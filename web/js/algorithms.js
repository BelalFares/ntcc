/* NTCC PoC — pure algorithms (no DOM). Loaded in the browser and in Node tests. */
(function (root) {
  const NTCC = (root.NTCC = root.NTCC || {});

  /* All thresholds and weights (placeholders until aligned with the Saudi Protocol for Remote Surgery). */
  const CONFIG = {
    readiness: {
      weights: { robot: 30, surgeon: 25, or: 15, supply: 10, link: 10, quality: 10 },
      bands: { green: 80, amber: 60 },
    },
    routing: {
      weights: { surgeon_experience: 0.25, outcome: 0.2, time_to_surgery: 0.2, travel: 0.2, capacity: 0.1, link_health: 0.05 },
      shrinkage_k: 20,
      low_volume_n: 10,
    },
    preflight: {
      rtt_ms: { green_max: 100, amber_max: 150 },
      jitter_ms: { green_max: 10, amber_max: 20 },
      loss_pct: { green_max: 0.1, amber_max: 1 },
      rehearsal_h: { green_max: 24, amber_max: 72 },
      privilege_warn_days: 30,
      maintenance_warn_days: 7,
    },
    session: { hz: 10, degrade_after_s: 3, failover_recover_s: 10, takeover_after_s: 5, gap_unknown_s: 2 },
    assets: { idle_max: 0.4, overloaded_min: 0.85, turnover_min: 30, cover_alert_days: 7 },
    planning: { radius_km: 200, top_n: 3 },
    funnel: { z95: 1.96, z998: 3.09, min_n: 10 },
  };

  /* Deterministic PRNG */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Straight-line distance; a and b are [lat, lon] */
  function haversineKm(a, b) {
    const R = 6371.0088;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b[0] - a[0]);
    const dLon = toRad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* readiness = 100 * Σ w·c / Σ w over the components present (null components drop out and the denominator renormalizes) */
  function readinessFromComponents(values, weights) {
    let num = 0, den = 0;
    for (const k of Object.keys(weights)) {
      const v = values[k];
      if (v === null || v === undefined || Number.isNaN(v)) continue;
      num += weights[k] * v;
      den += weights[k];
    }
    return den === 0 ? null : (100 * num) / den;
  }

  function readinessBand(score) {
    if (score === null || score === undefined) return null;
    if (score >= CONFIG.readiness.bands.green) return 'green';
    if (score >= CONFIG.readiness.bands.amber) return 'amber';
    return 'red';
  }

  function shrunkRate(events, n, p0, k = CONFIG.routing.shrinkage_k) {
    return (events + k * p0) / (n + k);
  }

  function funnelLimits(p0, n, z) {
    const se = Math.sqrt((p0 * (1 - p0)) / n);
    return [Math.max(0, p0 - z * se), Math.min(1, p0 + z * se)];
  }

  function maintenanceRisk(errorEvents30d, daysSinceService, proceduresSinceService) {
    return (
      0.4 * Math.min(1, errorEvents30d / 10) +
      0.3 * Math.min(1, daysSinceService / 180) +
      0.3 * Math.min(1, proceduresSinceService / 300)
    );
  }

  /* P1 doubles the time-to-surgery weight, then all weights renormalize to 1 */
  function routingWeights(priority, base = CONFIG.routing.weights) {
    const w = { ...base };
    if (priority === 'P1') w.time_to_surgery *= 2;
    const s = Object.values(w).reduce((a, b) => a + b, 0);
    for (const k of Object.keys(w)) w[k] = w[k] / s;
    return w;
  }

  function experienceValue(n) {
    return Math.min(1, Math.log(1 + n) / Math.log(201));
  }

  /* Arabic normalization for search and matching */
  function normalizeArabic(text) {
    if (!text) return '';
    return String(text)
      .replace(/[ً-ٰٟۖ-ۭ]/g, '') // diacritics
      .replace(/ـ/g, '') // tatweel
      .replace(/[أإآٱ]/g, 'ا') // أ إ آ ٱ → ا
      .replace(/ى/g, 'ي') // ى → ي
      .replace(/ة/g, 'ه') // ة → ه
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic-Indic digits
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)) // Extended Arabic-Indic digits
      .toLowerCase();
  }

  function median(arr) {
    if (!arr.length) return null;
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  /* Learning curve: minutes = a + b·exp(−n/c). Grid search over c, least squares for a and b. */
  function fitLearningCurve(caseNumbers, minutes) {
    if (caseNumbers.length < 15) return null;
    let best = null;
    for (let c = 3; c <= 80; c += 0.5) {
      const xs = caseNumbers.map((n) => Math.exp(-n / c));
      const n = xs.length;
      const mx = xs.reduce((a, b) => a + b, 0) / n;
      const my = minutes.reduce((a, b) => a + b, 0) / n;
      let sxy = 0, sxx = 0;
      for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (minutes[i] - my); sxx += (xs[i] - mx) ** 2; }
      if (sxx === 0) continue;
      const b = sxy / sxx;
      const a = my - b * mx;
      let sse = 0;
      for (let i = 0; i < n; i++) sse += (minutes[i] - (a + b * xs[i])) ** 2;
      if (!best || sse < best.sse) best = { a, b, c, sse };
    }
    if (!best) return null;
    const f = (n) => best.a + best.b * Math.exp(-n / best.c);
    let plateau = null;
    for (let n = 1; n <= 1000; n++) {
      if (f(n) - f(n + 10) < 1) { plateau = n; break; }
    }
    return { a: best.a, b: best.b, c: best.c, plateau, predict: f };
  }

  /* ---------- Telesurgery monitoring state machine (pure; time comes from frames) ---------- */
  function pathStatus(m) {
    if (!m) return 'red';
    const p = CONFIG.preflight;
    if (m.rtt_ms > p.rtt_ms.amber_max || m.loss_pct > p.loss_pct.amber_max || m.jitter_ms > p.jitter_ms.amber_max) return 'red';
    if (m.rtt_ms > p.rtt_ms.green_max || m.loss_pct > p.loss_pct.green_max || m.jitter_ms > p.jitter_ms.green_max) return 'amber';
    return 'green';
  }

  class SessionStateMachine {
    constructor(cfg = CONFIG.session) {
      this.cfg = cfg;
      this.state = 'live';
      this.activePath = 'primary';
      this.lastT = null;
      this.redCount = 0;
      this.bothRedCount = 0;
      this.greenCount = 0;
      this.beforeUnknown = null;
    }
    _go(to, reason, t) {
      const ev = { type: 'state', from: this.state, to, reason, t };
      this.state = to;
      return ev;
    }
    /* Call periodically with the current time (ms) to detect telemetry gaps. */
    tick(now) {
      const out = [];
      if (this.lastT === null || this.state === 'local_takeover') return out;
      const gap = now - this.lastT;
      if (gap > this.cfg.gap_unknown_s * 1000 && this.state !== 'unknown') {
        this.beforeUnknown = this.state;
        out.push(this._go('unknown', 'telemetry_gap', now));
      }
      if (gap >= this.cfg.takeover_after_s * 1000 && this.state === 'unknown' && this.beforeUnknown === 'degraded') {
        out.push(this._go('local_takeover', 'no_frames_5s', now));
      }
      return out;
    }
    /* frame: { t, primary: {rtt_ms, jitter_ms, loss_pct} | null, backup: {...} | null } */
    onFrame(frame) {
      const out = [];
      if (this.lastT !== null && frame.t <= this.lastT) return out; // out of order: ignore
      if (this.state === 'local_takeover') { this.lastT = frame.t; return out; }
      out.push(...this.tick(frame.t));
      this.lastT = frame.t;
      if (this.state === 'unknown') {
        out.push(this._go(this.beforeUnknown || 'live', 'telemetry_resumed', frame.t));
        this.beforeUnknown = null;
      }
      const hz = this.cfg.hz;
      const other = this.activePath === 'primary' ? 'backup' : 'primary';
      const act = pathStatus(frame[this.activePath]);
      const oth = pathStatus(frame[other]);
      const lossRed = frame[this.activePath] && frame[this.activePath].loss_pct > CONFIG.preflight.loss_pct.amber_max;

      if (this.state === 'live') {
        this.redCount = act === 'red' ? this.redCount + 1 : 0;
        if (lossRed || this.redCount >= this.cfg.degrade_after_s * hz) {
          out.push(this._go('degraded', lossRed ? 'loss_red' : 'rtt_red_3s', frame.t));
          this.bothRedCount = 0;
        }
      } else if (this.state === 'degraded') {
        if (oth === 'green') {
          this.activePath = other;
          this.greenCount = 0;
          out.push(this._go('failover', 'switched_to_' + other, frame.t));
        } else if (act === 'red' && oth === 'red') {
          this.bothRedCount += 1;
          if (this.bothRedCount >= this.cfg.takeover_after_s * hz) out.push(this._go('local_takeover', 'both_paths_red_5s', frame.t));
        } else if (act === 'green') {
          this.bothRedCount = 0;
        }
      } else if (this.state === 'failover') {
        this.greenCount = act === 'green' ? this.greenCount + 1 : 0;
        if (this.greenCount >= this.cfg.failover_recover_s * hz) {
          this.redCount = 0;
          out.push(this._go('live', 'stable_on_' + this.activePath, frame.t));
        }
      }
      return out;
    }
  }

  /* Arabic counted nouns: 1 → "يوم واحد", 2 → "يومان", 3–10 → "5 أيام", 11–99 → "14 يومًا", else "100 يوم". */
  const AR_UNITS = {
    day: ['يوم واحد', 'يومان', 'أيام', 'يومًا', 'يوم'],
    case: ['عملية واحدة', 'عمليتان', 'عمليات', 'عملية', 'عملية'],
    hour: ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة', 'ساعة'],
    patient: ['مريض واحد', 'مريضان', 'مرضى', 'مريضًا', 'مريض'],
    use: ['استخدام واحد', 'استخدامان', 'استخدامات', 'استخدامًا', 'استخدام'],
  };
  function arCount(n, unit, fmtNum = String) {
    const f = AR_UNITS[unit];
    const k = Math.abs(n);
    if (!Number.isInteger(k)) return `${fmtNum(n)} ${f[4]}`;
    if (k === 1) return f[0];
    if (k === 2) return f[1];
    const r = k % 100;
    if (r >= 3 && r <= 10) return `${fmtNum(n)} ${f[2]}`;
    if (r >= 11) return `${fmtNum(n)} ${f[3]}`;
    return `${fmtNum(n)} ${f[4]}`;
  }

  NTCC.CONFIG = CONFIG;
  NTCC.algo = {
    mulberry32, haversineKm, readinessFromComponents, readinessBand, shrunkRate, funnelLimits,
    maintenanceRisk, routingWeights, experienceValue, normalizeArabic, median, fitLearningCurve,
    pathStatus, SessionStateMachine, arCount,
  };
})(typeof window !== 'undefined' ? window : globalThis);

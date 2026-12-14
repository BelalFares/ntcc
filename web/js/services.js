/* NTCC PoC — analytics services over the synthetic dataset. Every number the UI shows comes from here. */
(function (root) {
  const NTCC = (root.NTCC = root.NTCC || {});
  const A = NTCC.algo;
  const CFG = NTCC.CONFIG;
  const { isWorkingDay } = NTCC.data;

  function createServices(db) {
    const S = {};
    const byFacility = {}, byRobot = {}, bySurgeonProc = {};
    for (const x of db.surgeries) {
      (byFacility[x.f] ||= []).push(x);
      (byRobot[x.r] ||= []).push(x);
      (bySurgeonProc[x.s + '|' + x.p] ||= []).push(x);
    }
    const robotsAt = (fid) => db.robots.filter((r) => r.facility === fid);
    const workdays = (from, to) => { let n = 0; for (let d = from; d <= to; d++) if (isWorkingDay(d)) n++; return n; };
    const facLatLon = (f) => [f.lat, f.lon];
    const cityLatLon = (c) => [c.lat, c.lon];
    const isCompleted = (x) => x.status === 'completed';
    S.db = db;

    /* ---------- Assets ---------- */
    S.robotUtilization = (robotId, from, to) => {
      const mins = (byRobot[robotId] || []).filter((x) => x.day >= from && x.day <= to).reduce((s, x) => s + x.dur + CFG.assets.turnover_min, 0);
      const avail = 600 * workdays(from, to);
      return avail ? mins / avail : 0;
    };
    S.facilityUtilization = (fid, from, to) => {
      const rs = robotsAt(fid);
      if (!rs.length) return null;
      return rs.reduce((s, r) => s + S.robotUtilization(r.id, from, to), 0) / rs.length;
    };
    S.dailySeries = (robotId, from, to) => {
      const out = [];
      for (let d = from; d <= to; d++) {
        if (!isWorkingDay(d)) continue;
        const m = (byRobot[robotId] || []).filter((x) => x.day === d).reduce((s, x) => s + x.dur + 30, 0);
        out.push([d, m / 600]);
      }
      return out;
    };
    S.daysOfCover = (fid, sku) => {
      const c = db.consumables.find((k) => k.facility === fid && k.sku === sku);
      if (!c) return null;
      const planned = (byFacility[fid] || []).filter((x) => x.status === 'planned' && x.day >= 1 && x.day <= 14);
      const units = planned.reduce((s, x) => s + (c.kit_usage[db.procByCode[x.p].specialty] ?? c.kit_usage['*'] ?? 0), 0);
      const daily = units / 14;
      return daily > 0 ? c.qty_on_hand / daily : Infinity;
    };
    S.maintenanceRisk = (r) => A.maintenanceRisk(r.error_events_30d, -r.last_service_day, r.procedures_since_service);

    /* ---------- Outcomes ---------- */
    const rateCache = {};
    S.nationalRate = (proc) => {
      const key = 'nat|' + (proc || '*');
      if (key in rateCache) return rateCache[key];
      const xs = db.surgeries.filter((x) => isCompleted(x) && (!proc || x.p === proc));
      return (rateCache[key] = xs.length ? xs.filter((x) => x.cd3).length / xs.length : 0);
    };
    S.facilityOutcome = (fid, proc) => {
      const xs = (byFacility[fid] || []).filter((x) => isCompleted(x) && (!proc || x.p === proc));
      return { n: xs.length, events: xs.filter((x) => x.cd3).length };
    };
    S.surgeonCases = (sid, proc) => (bySurgeonProc[sid + '|' + proc] || []).filter(isCompleted);
    S.surgeonVolume = (sid) => db.surgeries.filter((x) => x.s === sid && isCompleted(x)).length;

    /* ---------- Readiness ---------- */
    S.facilityLinks = (fid) => db.links.filter((l) => l.console_facility === fid || l.remote_facility === fid);
    S.readiness = (fid) => {
      const f = db.facById[fid];
      const rs = robotsAt(fid);
      if (!rs.length) return { score: null, band: null, components: {} };
      const w = { ...CFG.readiness.weights };
      const comp = {};
      const okRobots = rs.filter((r) => (r.status === 'available' || r.status === 'in_use') && r.next_service_day > 7).length;
      comp.robot = { value: okRobots / rs.length, inputs: { ready: okRobots, total: rs.length } };
      const qualified = new Set(db.privileges.filter((p) => p.facility === fid && (p.level === 'independent' || p.level === 'proctor')).map((p) => p.staff));
      const onShift = [...qualified].filter((id) => !db.staffById[id].onLeave).length;
      comp.surgeon = { value: Math.min(1, onShift / 3), inputs: { on_shift_7d: onShift } };
      const plannedMin = (byFacility[fid] || []).filter((x) => x.status === 'planned' && x.day >= 1 && x.day <= 14).reduce((s, x) => s + x.dur + 30, 0);
      const totalMin = rs.length * 600 * workdays(1, 14);
      comp.or = { value: Math.max(0, 1 - plannedMin / totalMin), inputs: { booked_h: Math.round(plannedMin / 60), total_h: Math.round(totalMin / 60) } };
      const crit = db.consumables.filter((c) => c.facility === fid && c.critical);
      const covers = crit.map((c) => S.daysOfCover(fid, c.sku));
      const minCover = covers.length ? Math.min(...covers) : Infinity;
      comp.supply = { value: Math.min(1, minCover / 14), inputs: { lowest_days_of_cover: minCover === Infinity ? null : +minCover.toFixed(1) } };
      if (f.telesurgery_role === 'none') { delete w.link; }
      else {
        const ls = S.facilityLinks(fid);
        const g = ls.length ? ls.reduce((s, l) => s + l.greenShare24h, 0) / ls.length : 0;
        comp.link = { value: g, inputs: { links: ls.length } };
      }
      const fo = S.facilityOutcome(fid);
      if (fo.n === 0) { delete w.quality; }
      else {
        const nat = S.nationalRate();
        comp.quality = { value: 1 - Math.min(1, fo.events / fo.n / (2 * nat)), inputs: { rate: fo.events / fo.n, national: nat, n: fo.n } };
      }
      const values = Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, v.value]));
      const score = A.readinessFromComponents(values, w);
      const den = Object.values(w).reduce((a, b) => a + b, 0);
      for (const k of Object.keys(comp)) { comp[k].weight = w[k]; comp[k].contribution = (100 * w[k] * comp[k].value) / den; }
      return { score, band: A.readinessBand(score), components: comp };
    };

    /* ---------- Alerts ---------- */
    S.alerts = () => {
      const out = [];
      for (const i of db.instruments) {
        if (i.uses_remaining > 2) continue;
        const r = db.robots.find((x) => x.id === i.robot);
        const booked = (byRobot[r.id] || []).filter((x) => x.status === 'planned' && x.day >= 1 && x.day <= 2).length;
        if (booked) out.push({ kind: 'instrument', severity: i.uses_remaining <= 1 ? 'red' : 'amber', facility: r.facility, robot: r.id, data: { kind: i.kind, kind_ar: i.kind_ar, uses: i.uses_remaining, booked } });
      }
      for (const c of db.consumables) {
        const d = S.daysOfCover(c.facility, c.sku);
        if (d !== null && d <= CFG.assets.cover_alert_days) out.push({ kind: 'consumable', severity: c.critical ? 'red' : 'amber', facility: c.facility, data: { sku: c.sku, name_en: c.name_en, name_ar: c.name_ar, days: d } });
      }
      for (const r of db.robots) {
        const risk = S.maintenanceRisk(r);
        if (r.status === 'down' || r.status === 'maintenance' || risk >= 0.6 || r.next_service_day <= 7)
          out.push({ kind: 'maintenance', severity: r.status === 'down' || risk >= 0.6 ? 'red' : 'amber', facility: r.facility, robot: r.id, data: { status: r.status, risk, due: r.next_service_day } });
      }
      for (const s of db.staff) {
        if (s.role === 'surgeon' && s.licence_expires_day <= 60) {
          const after = db.surgeries.filter((x) => x.s === s.id && x.status === 'planned' && x.day > s.licence_expires_day).length;
          out.push({ kind: 'licence', severity: s.licence_expires_day <= 30 ? 'red' : 'amber', facility: s.facility, staff: s.id, data: { days: s.licence_expires_day, planned_after: after } });
        }
      }
      for (const p of db.privileges) {
        if (p.expires_day <= 30) out.push({ kind: 'privilege', severity: 'amber', facility: p.facility, staff: p.staff, data: { procedure: p.procedure, days: p.expires_day } });
      }
      const order = { red: 0, amber: 1 };
      return out.sort((a, b) => order[a.severity] - order[b.severity]);
    };

    /* ---------- Routing ---------- */
    const slotDays = (fid) => {
      const u = S.facilityUtilization(fid, 1, 30) || 0;
      const h = parseInt(fid.slice(2), 10) % 4;
      return 3 + Math.round(45 * Math.max(0, u - 0.45)) + h;
    };
    S.slotDays = slotDays;
    function localTeam(fid) {
      const st = db.staff.filter((s) => s.facility === fid && !s.onLeave);
      return {
        surgeon: st.some((s) => s.role === 'surgeon' && (s.canConvert || s.level)),
        anesthetist: st.some((s) => s.role === 'anesthetist'),
        bedside: st.some((s) => s.role === 'bedside_assistant'),
      };
    }
    S.localTeam = localTeam;

    function scoreOption(opt, weights) {
      let score = 0;
      for (const k of Object.keys(weights)) {
        opt.factors[k].weight = weights[k];
        opt.factors[k].contribution = weights[k] * opt.factors[k].value;
        score += opt.factors[k].contribution;
      }
      opt.score = score;
      return opt;
    }
    const pct = (v) => (100 * v).toFixed(1);

    function makeFactors({ n, shr, p0, days, km, util, link, mode }) {
      const f = {};
      f.surgeon_experience = { value: mode === 'local' ? 0 : A.experienceValue(n), explanation_ar: mode === 'local' ? 'لا توجد عمليات روبوتية مسجلة (جراحة مفتوحة أو بالمنظار)' : `أجرى الجراح ${A.arCount(n, 'case')} مماثلة خلال 24 شهرًا`, explanation_en: mode === 'local' ? 'No recorded robotic volume (open or laparoscopic)' : `Surgeon performed ${n} similar operations in 24 months` };
      const ov = p0 > 0 ? 1 - Math.min(1, shr / (2 * p0)) : 1;
      f.outcome = { value: ov, explanation_ar: `نسبة المضاعفات الخطيرة ${pct(shr)}٪ مقابل ${pct(p0)}٪ على مستوى المملكة`, explanation_en: `Adjusted complication rate (Clavien-Dindo ≥ III) ${pct(shr)}% vs ${pct(p0)}% national` };
      f.time_to_surgery = { value: 1 - Math.min(1, days / 60), explanation_ar: `أقرب موعد بعد ${A.arCount(days, 'day')}`, explanation_en: `Earliest slot in ${days} days` };
      f.travel = { value: 1 - Math.min(1, km / 1000), explanation_ar: `يبعد ${Math.round(km)} كم عن مدينة المريض (مسافة مباشرة)`, explanation_en: `${Math.round(km)} km from the patient's city (straight line)` };
      f.capacity = { value: 1 - util, explanation_ar: `الروبوت مشغول ${Math.round(util * 100)}٪ من وقته خلال آخر 30 يومًا`, explanation_en: `Robot utilization ${Math.round(util * 100)}% over the last 30 days` };
      f.link_health = { value: link, explanation_ar: mode === 'telesurgery' ? `الاتصال كان مستقرًا ${pct(link)}٪ من الوقت خلال آخر 24 ساعة` : 'لا يحتاج إلى اتصال عن بُعد', explanation_en: mode === 'telesurgery' ? `Link green ${pct(link)}% of the last 24 h` : 'No network link needed' };
      return f;
    }

    S.recommend = (wlId, opts = {}) => {
      const w = db.waitlist.find((x) => x.id === wlId);
      if (!w) return { options: [], reason: 'not_found' };
      const p = db.procByCode[w.procedure];
      const home = db.cityById[w.home];
      const weights = A.routingWeights(w.priority);
      const p0 = S.nationalRate(p.code);
      const options = [];
      const usable = (fid) => robotsAt(fid).some((r) => r.status !== 'down' && r.id !== opts.excludeRobot);
      const bestSurgeon = (fid, siteFid) => {
        const cands = db.privileges.filter((pv) => pv.facility === siteFid && pv.procedure === p.code && (pv.level === 'independent' || pv.level === 'proctor') && pv.expires_day > 0)
          .map((pv) => db.staffById[pv.staff]).filter((s) => s.facility === fid && s.licence_expires_day > 0 && !s.onLeave);
        let best = null;
        for (const s of cands) {
          const xs = S.surgeonCases(s.id, p.code);
          if (!best || xs.length > best.n) best = { s, n: xs.length, events: xs.filter((x) => x.cd3).length };
        }
        return best;
      };
      // Travel
      for (const f of db.facilities) {
        if (f.telesurgery_role === 'remote_site' || !usable(f.id)) continue;
        const b = bestSurgeon(f.id, f.id);
        if (!b) continue;
        const km = A.haversineKm(cityLatLon(home), facLatLon(f));
        const days = slotDays(f.id);
        const util = S.facilityUtilization(f.id, -30, -1);
        const shr = A.shrunkRate(b.events, b.n, p0);
        const opt = { mode: 'travel', patient_facility: f.id, console_facility: null, surgeon: b.s.id, n: b.n, days, distance_km: km, flags: [] };
        opt.factors = makeFactors({ n: b.n, shr, p0, days, km, util, link: 1, mode: 'travel' });
        if (b.n < CFG.routing.low_volume_n) opt.flags.push('low_volume');
        if (p0 === 0) opt.flags.push('insufficient_data');
        options.push(scoreOption(opt, weights));
      }
      // Telesurgery
      if (p.telesurgery_eligible) {
        for (const l of db.links) {
          const R = db.facById[l.remote_facility];
          if (R.telesurgery_role !== 'remote_site' || !usable(R.id)) continue;
          const team = localTeam(R.id);
          if (!(team.surgeon && team.anesthetist && team.bedside)) continue;
          const b = bestSurgeon(l.console_facility, R.id);
          if (!b) continue;
          const km = A.haversineKm(cityLatLon(home), facLatLon(R));
          const hubU = S.facilityUtilization(l.console_facility, 1, 30) || 0;
          const days = 4 + Math.round(10 * Math.max(0, hubU - 0.8)) + (parseInt(R.id.slice(2), 10) % 3);
          const util = S.facilityUtilization(R.id, -30, -1);
          const shr = A.shrunkRate(b.events, b.n, p0);
          const opt = { mode: 'telesurgery', patient_facility: R.id, console_facility: l.console_facility, link: l.id, surgeon: b.s.id, n: b.n, days, distance_km: km, flags: [] };
          opt.factors = makeFactors({ n: b.n, shr, p0, days, km, util, link: l.greenShare24h, mode: 'telesurgery' });
          if (b.n < CFG.routing.low_volume_n) opt.flags.push('low_volume');
          options.push(scoreOption(opt, weights));
        }
      }
      if (!options.length) return { options: [], reason: 'no_provider', waitlist: w };
      options.sort((a, b) => b.score - a.score || a.days - b.days);
      const travel = options.filter((o) => o.mode === 'travel').slice(0, 2);
      const tele = options.filter((o) => o.mode === 'telesurgery').slice(0, 2);
      const chosen = [...travel, ...tele].sort((a, b) => b.score - a.score || a.days - b.days);
      // Local baseline: nearest hospital (open or laparoscopic)
      let near = null;
      for (const f of db.facilities) {
        const km = A.haversineKm(cityLatLon(home), facLatLon(f));
        if (!near || km < near.km) near = { f, km };
      }
      const local = { mode: 'local', patient_facility: near.f.id, console_facility: null, surgeon: null, n: 0, days: 30, distance_km: near.km, flags: ['baseline'] };
      local.factors = makeFactors({ n: 0, shr: Math.min(1, p0 * 1.5), p0, days: 30, km: near.km, util: 0.5, link: 1, mode: 'local' });
      scoreOption(local, weights);
      chosen.push(local);
      const bestTravel = travel[0];
      chosen.forEach((o, i) => {
        o.id = 'OPT-' + (i + 1);
        o.savings = bestTravel && o !== bestTravel && o.mode !== 'local'
          ? { km_avoided_round_trip: Math.max(0, 2 * (bestTravel.distance_km - o.distance_km)), days_saved: bestTravel.days - o.days }
          : null;
      });
      return { options: chosen, reason: null, waitlist: w, weights };
    };

    /* ---------- Equity ---------- */
    S.activeSites = (extra = []) => {
      const ids = new Set(extra);
      for (const r of db.robots) if ((byRobot[r.id] || []).some((x) => isCompleted(x) && x.day >= -365) && r.status !== 'down') ids.add(r.facility);
      return [...ids].map((id) => db.facById[id]);
    };
    S.coveredCities = (sites, radius = CFG.planning.radius_km) =>
      new Set(db.cities.filter((c) => sites.some((f) => A.haversineKm(cityLatLon(c), facLatLon(f)) <= radius)).map((c) => c.id));
    S.equity = (metric, opts = {}) => {
      const recent = db.surgeries.filter((x) => isCompleted(x) && x.day >= -365);
      return db.regions.map((r) => {
        if (metric === 'robotic_rate') {
          const num = recent.filter((x) => db.cityById[x.home].region === r.code).length;
          return { region: r.code, value: (num / r.pop) * 100000, numerator: num, denominator: r.pop };
        }
        if (metric === 'coverage_200km') {
          const cov = S.coveredCities(S.activeSites(opts.extraSites || []), opts.radius);
          const num = db.cities.filter((c) => c.region === r.code && cov.has(c.id)).reduce((s, c) => s + c.pop, 0);
          return { region: r.code, value: num / r.pop, numerator: Math.round(num), denominator: r.pop };
        }
        if (metric === 'median_travel_km') {
          const ks = recent.filter((x) => db.cityById[x.home].region === r.code).map((x) => A.haversineKm(cityLatLon(db.cityById[x.home]), facLatLon(db.facById[x.f])));
          return { region: r.code, value: A.median(ks) ?? 0, numerator: ks.length, denominator: null };
        }
        if (metric === 'waitlist') {
          const num = db.waitlist.filter((w) => db.cityById[w.home].region === r.code).length;
          return { region: r.code, value: (num / r.pop) * 100000, numerator: num, denominator: r.pop };
        }
        throw new Error('unknown metric ' + metric);
      });
    };

    /* ---------- Next robot placement (greedy maximal covering) ---------- */
    S.nextRobot = (radius = CFG.planning.radius_km, topN = CFG.planning.top_n) => {
      const sites = S.activeSites();
      const covered = S.coveredCities(sites, radius);
      const wlByCity = {};
      for (const w of db.waitlist) wlByCity[w.home] = (wlByCity[w.home] || 0) + 1;
      const natRate = (db.surgeries.filter((x) => isCompleted(x) && x.day >= -365).length / db.regions.reduce((s, r) => s + r.pop, 0)) * 100000;
      const candidates = db.facilities.filter((f) => !robotsAt(f.id).length && f.beds >= 200 && db.operating_rooms.some((o) => o.facility === f.id && o.convertible));
      const picks = [];
      const remaining = [...candidates];
      while (picks.length < topN && remaining.length) {
        let best = null;
        for (const f of remaining) {
          const newly = db.cities.filter((c) => !covered.has(c.id) && A.haversineKm(cityLatLon(c), facLatLon(f)) <= radius);
          const wl = newly.reduce((s, c) => s + (wlByCity[c.id] || 0), 0);
          const pop = newly.reduce((s, c) => s + c.pop, 0);
          const gain = wl + 0.001 * pop;
          if (!best || gain > best.gain) best = { f, newly, wl, pop, gain };
        }
        if (!best || best.gain <= 0) break;
        let km = 0;
        for (const w of db.waitlist) {
          const c = db.cityById[w.home];
          if (!best.newly.includes(c)) continue;
          const cur = Math.min(...sites.map((s) => A.haversineKm(cityLatLon(c), facLatLon(s))));
          km += Math.max(0, 2 * (cur - A.haversineKm(cityLatLon(c), facLatLon(best.f))));
        }
        picks.push({ facility: best.f.id, region: best.f.region, gain: best.gain, population_covered: Math.round(best.pop), waitlist_covered: best.wl, yearly_demand_est: Math.round((natRate * best.pop) / 100000), km_avoided: Math.round(km), cities: best.newly.map((c) => c.id) });
        best.newly.forEach((c) => covered.add(c.id));
        remaining.splice(remaining.indexOf(best.f), 1);
      }
      return picks;
    };

    /* ---------- Robot down what-if ---------- */
    S.robotDown = (robotId, days) => {
      const robot = db.robots.find((r) => r.id === robotId);
      const affected = (byRobot[robotId] || []).filter((x) => x.status === 'planned' && x.day >= 1 && x.day <= days);
      const reassignments = [], unplaceable = [];
      let addedKm = 0, addedDelay = 0;
      for (const x of affected) {
        const home = db.cityById[x.home];
        const oldKm = A.haversineKm(cityLatLon(home), facLatLon(db.facById[x.f]));
        // same facility, another robot?
        const sibling = robotsAt(x.f).find((r) => r.id !== robotId && r.status !== 'down');
        if (sibling && S.robotUtilization(sibling.id, 1, 30) < 0.92) {
          reassignments.push({ surgery: x.id, procedure: x.p, to_facility: x.f, to_robot: sibling.id, added_km: 0, delay_days: 2 });
          addedDelay += 2;
          continue;
        }
        let best = null;
        for (const f of db.facilities) {
          if (f.id === x.f || f.telesurgery_role === 'remote_site' || !robotsAt(f.id).some((r) => r.status !== 'down')) continue;
          if (!db.privileges.some((p) => p.facility === f.id && p.procedure === x.p && (p.level === 'independent' || p.level === 'proctor'))) continue;
          const km = A.haversineKm(cityLatLon(home), facLatLon(f));
          if (!best || km < best.km) best = { f, km };
        }
        if (!best) { unplaceable.push({ surgery: x.id, procedure: x.p }); continue; }
        const delay = slotDays(best.f.id);
        const ak = Math.max(0, 2 * (best.km - oldKm));
        reassignments.push({ surgery: x.id, procedure: x.p, to_facility: best.f.id, added_km: ak, delay_days: delay });
        addedKm += ak; addedDelay += delay;
      }
      return { robot: robot.id, facility: robot.facility, days, affected: affected.length, reassignments, added_km: Math.round(addedKm), added_delay_days: addedDelay, unplaceable };
    };

    /* ---------- Quality ---------- */
    S.funnel = (proc) => {
      const p0 = S.nationalRate(proc);
      const pts = [];
      for (const f of db.facilities) {
        const o = S.facilityOutcome(f.id, proc);
        if (!o.n) continue;
        const rate = o.events / o.n;
        const flags = [];
        if (p0 === 0) flags.push('insufficient_data');
        let outlier = false;
        if (p0 > 0 && o.n >= CFG.funnel.min_n) outlier = rate > A.funnelLimits(p0, o.n, CFG.funnel.z998)[1];
        pts.push({ facility: f.id, n: o.n, events: o.events, rate, outlier, hollow: o.n < CFG.funnel.min_n, flags });
      }
      const maxN = Math.max(20, ...pts.map((p) => p.n)) * 1.1;
      const curve = [];
      if (p0 > 0) for (let n = 5; n <= maxN; n += Math.max(1, Math.round(maxN / 120))) {
        const [l95, u95] = A.funnelLimits(p0, n, CFG.funnel.z95);
        const [l998, u998] = A.funnelLimits(p0, n, CFG.funnel.z998);
        curve.push({ n, l95, u95, l998, u998 });
      }
      return { procedure: proc, p0, points: pts, curve };
    };
    S.learningCurve = (sid, proc) => {
      const xs = S.surgeonCases(sid, proc).sort((a, b) => a.caseNo - b.caseNo);
      const fit = A.fitLearningCurve(xs.map((x) => x.caseNo), xs.map((x) => x.dur));
      return { points: xs.map((x) => [x.caseNo, x.dur]), fit };
    };

    /* ---------- Telesurgery preflight (Go / No-Go) ---------- */
    S.preflight = (option, { consent = true, procedure } = {}) => {
      const P = CFG.preflight;
      const l = db.links.find((x) => x.id === option.link);
      const band = (v, g, a) => (v <= g ? 'green' : v <= a ? 'amber' : 'red');
      const checks = [];
      const rtt = +(l.baseRtt * 1.25).toFixed(1), jit = +(l.baseJitter * 1.6).toFixed(1), loss = l.baseLoss;
      checks.push({ name: 'rtt', status: band(rtt, P.rtt_ms.green_max, P.rtt_ms.amber_max), value: rtt + ' ms', threshold: '≤ ' + P.rtt_ms.green_max + ' ms' });
      checks.push({ name: 'jitter', status: band(jit, P.jitter_ms.green_max, P.jitter_ms.amber_max), value: jit + ' ms', threshold: '≤ ' + P.jitter_ms.green_max + ' ms' });
      checks.push({ name: 'loss', status: band(loss, P.loss_pct.green_max, P.loss_pct.amber_max), value: loss + '%', threshold: '≤ ' + P.loss_pct.green_max + '%' });
      const backupOk = l.backup_provider && l.backup_provider !== l.primary_provider;
      checks.push({ name: 'backup', status: backupOk ? 'green' : 'red', value: l.backup_provider || '—', threshold: '≠ ' + l.primary_provider });
      const r = robotsAt(option.patient_facility)[0];
      const rs = !r || r.status === 'down' || r.error_events_30d >= 8 ? 'red' : r.next_service_day <= P.maintenance_warn_days ? 'amber' : 'green';
      checks.push({ name: 'robot', status: rs, value: r ? `${r.id} · ${r.status}` : '—', threshold: 'available' });
      checks.push({ name: 'console', status: 'green', value: option.console_facility, threshold: 'online' });
      const team = localTeam(option.patient_facility);
      checks.push({ name: 'team', status: team.surgeon && team.anesthetist && team.bedside ? 'green' : 'red', value: Object.values(team).filter(Boolean).length + '/3', threshold: '3/3' });
      const pv = db.privileges.find((p) => p.staff === option.surgeon && p.facility === option.patient_facility && p.procedure === procedure);
      checks.push({ name: 'privilege', status: !pv || pv.expires_day <= 0 ? 'red' : pv.expires_day <= P.privilege_warn_days ? 'amber' : 'green', value: pv ? `${pv.level} · ${pv.expires_day}d` : '—', threshold: '> ' + P.privilege_warn_days + 'd' });
      checks.push({ name: 'consent', status: consent ? 'green' : 'red', value: consent ? '✓' : '—', threshold: '✓' });
      checks.push({ name: 'rehearsal', status: band(l.rehearsal_hours_ago, P.rehearsal_h.green_max, P.rehearsal_h.amber_max), value: l.rehearsal_hours_ago + ' h', threshold: '≤ ' + P.rehearsal_h.green_max + ' h' });
      const verdict = checks.some((c) => c.status === 'red') ? 'NO_GO' : checks.some((c) => c.status === 'amber') ? 'CONDITIONAL' : 'GO';
      return { verdict, checks, link: l };
    };

    /* ---------- Executive KPIs ---------- */
    S.kpis = (extra = { teleDone: 0, kmDone: 0 }) => {
      const months = [];
      for (let m = 11; m >= 0; m--) months.push([-30 * (m + 1), -30 * m - 1]);
      const tele = db.surgeries.filter((x) => isCompleted(x) && x.mode === 'telesurgery');
      const teleKm = (x) => {
        const home = db.cityById[x.home];
        return Math.max(0, 2 * (A.haversineKm(cityLatLon(home), facLatLon(db.facById[x.cf])) - A.haversineKm(cityLatLon(home), facLatLon(db.facById[x.f]))));
      };
      const inRange = (x, [a, b]) => x.day >= a && x.day <= b;
      const programRobots = db.robots.filter((r) => db.facById[r.facility].telesurgery_role !== 'remote_site');
      const util = (from, to) => programRobots.reduce((s, r) => s + S.robotUtilization(r.id, from, to), 0) / programRobots.length;
      const year = [-365, -1];
      const rr = S.equity('robotic_rate').map((x) => x.value).filter((v) => v > 0);
      const completedYear = db.surgeries.filter((x) => isCompleted(x) && inRange(x, year));
      return {
        transfers_avoided: { value: tele.filter((x) => inRange(x, year)).length + extra.teleDone, series: months.map((r) => tele.filter((x) => inRange(x, r)).length) },
        km_avoided: { value: Math.round(tele.filter((x) => inRange(x, year)).reduce((s, x) => s + teleKm(x), 0) + extra.kmDone), series: months.map((r) => Math.round(tele.filter((x) => inRange(x, r)).reduce((s, x) => s + teleKm(x), 0))) },
        median_days_to_surgery: { value: A.median(completedYear.map((x) => x.lead)), series: months.map((r) => A.median(db.surgeries.filter((x) => isCompleted(x) && inRange(x, r)).map((x) => x.lead))) },
        robot_utilization: { value: util(-90, -1), series: months.map(([a, b]) => util(a, b)) },
        access_gap: { value: Math.max(...rr) / Math.min(...rr), series: months.map((r) => {
          const vals = db.regions.map((g) => db.surgeries.filter((x) => isCompleted(x) && inRange(x, r) && db.cityById[x.home].region === g.code).length / g.pop).filter((v) => v > 0);
          return vals.length ? Math.max(...vals) / Math.min(...vals) : null;
        }) },
      };
    };

    return S;
  }

  NTCC.createServices = createServices;
})(typeof window !== 'undefined' ? window : globalThis);

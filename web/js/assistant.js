/* NTCC PoC — scripted assistant. Offline stand-in for the tool-calling LLM orchestrator:
   it picks a typed tool from the question, takes every number from the tool result, cites documents,
   and emits map actions. A production build swaps intent matching for an in-Kingdom LLM. */
(function (root) {
  const NTCC = (root.NTCC = root.NTCC || {});
  const A = NTCC.algo;
  const D = (n, unit) => A.arCount(n, unit); // Arabic counted nouns (5 أيام، 14 يومًا)
  const norm = A.normalizeArabic;

  /* ---------- Retrieval (keyword + prefix matching over normalized text) ---------- */
  const STOP = new Set(['في', 'من', 'الي', 'على', 'علي', 'عن', 'اذا', 'ما', 'ماذا', 'وش', 'هل', 'او', 'ثم', 'the', 'a', 'an', 'of', 'to', 'in', 'on', 'is', 'what', 'does', 'if', 'and', 'or', 'for', 'during', 'say', 'يقول', 'اثناء']);
  function tokens(text) {
    return norm(text).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
      .map((t) => t.replace(/^(وال|بال|لل|فال|ال)/, '').replace(/^و(?=\S{3,})/, ''))
      .filter((t) => t.length >= 2 && !STOP.has(t));
  }
  const stem = (t) => t.slice(0, Math.min(t.length, 4));
  function searchDocuments(query, k = 3) {
    const q = [...new Set(tokens(query).map(stem))];
    const hits = [];
    for (const d of NTCC.DOCS) {
      d.sections.forEach((s, i) => {
        const head = new Set([...tokens(s.ar), ...tokens(s.en)].map(stem));
        const body = new Set([...tokens(s.text_ar), ...tokens(s.text_en), ...tokens(d.title_ar), ...tokens(d.title_en)].map(stem));
        let score = 0;
        for (const t of q) { if (head.has(t)) score += 3; if (body.has(t)) score += 1; }
        if (score > 0) hits.push({ doc: d, section: s, index: i, score });
      });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, k);
  }

  /* ---------- Number traceability ---------- */
  function numbersIn(text) {
    const t = norm(text)
      .replace(/(^|\n)\s*\d+\.\s/g, '$1') // list numbering
      .replace(/\b[A-Z]{1,4}(-[A-Z0-9]+)+\b/gi, ' ') // IDs such as WL-JZN-0001, F-015, E-101
      .replace(/\bP[1-4]\b/gi, ' ') // priority labels
      .replace(/(\d),(\d{3})/g, '$1$2');
    return (t.match(/\d+(\.\d+)?/g) || []).map(Number);
  }
  function collect(obj, out = []) {
    if (obj === null || obj === undefined) return out;
    if (typeof obj === 'number' && isFinite(obj)) out.push(obj);
    else if (typeof obj === 'string') numbersIn(obj).forEach((n) => out.push(n));
    else if (typeof obj === 'object') Object.values(obj).forEach((v) => collect(v, out));
    return out;
  }
  function numbersTraceable(answer, toolResults) {
    const pool = collect(toolResults);
    const ok = (n) => pool.some((v) => [v, Math.round(v), +v.toFixed(1), Math.round(v * 100), +(v * 100).toFixed(1)].some((c) => Math.abs(c - n) < 1e-6));
    return numbersIn(answer).every(ok);
  }

  /* ---------- Entity detection ---------- */
  function detectProcedure(q, db) {
    const nq = norm(q);
    let best = null;
    for (const p of db.procedures) {
      for (const name of [p.ar, p.en]) {
        const words = tokens(name).map(stem);
        const qs = new Set(tokens(q).map(stem));
        const hit = words.filter((w) => qs.has(w)).length / words.length;
        if (hit >= 0.99 || (hit >= 0.6 && words.length >= 2)) if (!best || hit > best.hit) best = { p, hit };
      }
      if (nq.includes(p.code.toLowerCase())) best = { p, hit: 2 };
    }
    return best && best.p;
  }
  function detectCity(q, db) {
    const nq = norm(q);
    for (const c of db.cities) if (nq.includes(norm(c.ar).replace(/^ال/, '')) || nq.includes(c.en.toLowerCase())) return c;
    return null;
  }
  function detectRegion(q, db) {
    const nq = norm(q);
    const alias = { EPR: ['الشرقيه', 'eastern'], NBR: ['الشماليه', 'northern'], MKA: ['مكه', 'makkah', 'mecca'], MDN: ['المدينه', 'madinah'] };
    for (const r of db.regions) {
      const names = [norm(r.ar).replace(/^ال/, ''), r.en.toLowerCase(), ...(alias[r.code] || [])];
      if (names.some((n) => nq.includes(n))) return r;
    }
    return null;
  }
  const has = (q, words) => { const nq = norm(q); return words.some((w) => nq.includes(norm(w))); };
  const numberIn = (q) => { const m = norm(q).match(/\d+/); return m ? +m[0] : null; };

  /* ---------- Turn ---------- */
  function answer(question, lang, S) {
    const db = S.db;
    const ar = lang === 'ar';
    const res = { text: '', citations: [], mapActions: [], toolCalls: [], toolResults: [] };
    const call = (name, args, fn) => { res.toolCalls.push({ name, args }); const out = fn(); res.toolResults.push(out); return out; };
    res.names = [];
    const fname = (id) => { const n = ar ? db.facById[id].name_ar : db.facById[id].name_en; res.names.push(n); return n; };
    const cite = (h) => res.citations.push({ docId: h.doc.id, index: h.index, title: ar ? h.doc.title_ar : h.doc.title_en, section: ar ? h.section.ar : h.section.en, section_en: h.section.en });

    const docIntent = has(question, ['بروتوكول', 'البروتوكول', 'سياسه', 'اجراء', 'دليل', 'انقطع', 'انقطاع', 'protocol', 'policy', 'sop', 'procedure says', 'manual', 'error code', 'رمز']);
    const proc = detectProcedure(question, db);
    const city = detectCity(question, db);
    const region = detectRegion(question, db);

    // 1) Documents
    if (docIntent && !(proc && city)) {
      const hits = call('search_documents', { query: question }, () => searchDocuments(question, 3).map((h) => ({ doc: h.doc.id, section: h.section.en, text: ar ? h.section.text_ar : h.section.text_en })));
      const raw = searchDocuments(question, 3);
      if (!raw.length) { res.text = ar ? 'لا تتوفر بيانات لهذا السؤال في الوثائق المتاحة.' : 'No data is available for this question in the available documents.'; return res; }
      raw.forEach(cite);
      const top = raw[0];
      res.text = (ar ? `وفق ${top.doc.title_ar} › ${top.section.ar}:\n` : `According to ${top.doc.title_en} › ${top.section.en}:\n`) + (ar ? top.section.text_ar : top.section.text_en);
      void hits;
      return finish(res, ar);
    }

    // 2) Routing / find a hospital for a procedure near a city
    if (proc && (city || region)) {
      const c = city || db.cities.find((x) => x.region === region.code);
      const wl = db.waitlist.find((w) => w.procedure === proc.code && w.home === c.id);
      if (wl) {
        const r = call('recommend_route', { waitlist_id: wl.id }, () => ({ ...S.recommend(wl.id), window_months: 24 }));
        if (!r.options.length) { res.text = ar ? 'لا يوجد مستشفى مؤهل لهذا الإجراء حاليًا.' : 'No qualified provider for this procedure right now.'; return res; }
        const o = r.options.filter((x) => x.mode !== 'local');
        const first = o[0];
        const lines = o.slice(0, 3).map((x, i) => {
          const site = fname(x.patient_facility);
          const s = db.staffById[x.surgeon];
          if (x.mode === 'telesurgery') return ar
            ? `${i + 1}. جراحة عن بُعد في ${site}: يجريها ${s.name_ar} من ${fname(x.console_facility)} (أجرى ${D(x.n, 'case')} مماثلة خلال 24 شهرًا)، وأقرب موعد بعد ${D(x.days, 'day')}، والمستشفى يبعد ${Math.round(x.distance_km)} كم عن ${wl.sex === 'F' ? 'المريضة' : 'المريض'}.`
            : `${i + 1}. Telesurgery at ${site}: ${s.name_en} operating from ${fname(x.console_facility)} (${x.n} cases in 24 months), earliest slot in ${x.days} days, ${Math.round(x.distance_km)} km from the patient.`;
          return ar
            ? `${i + 1}. السفر إلى ${site}: أجرى الجراح ${D(x.n, 'case')} مماثلة خلال 24 شهرًا، وأقرب موعد بعد ${D(x.days, 'day')}، والمسافة ${Math.round(x.distance_km)} كم.`
            : `${i + 1}. Travel to ${site}: surgeon has ${x.n} cases in 24 months, earliest slot in ${x.days} days, ${Math.round(x.distance_km)} km away.`;
        });
        const sav = first.savings;
        res.text = (ar
          ? `الخيارات المتاحة لطلب الانتظار ${wl.id} (${proc.ar}، الأولوية ${wl.priority})، مرتبة حسب الأفضلية:\n`
          : `For waitlist entry ${wl.id} (${proc.en}, priority ${wl.priority}) the ranked options are:\n`) + lines.join('\n') +
          (sav ? (ar ? `\nالخيار الأول يوفّر ${Math.round(sav.km_avoided_round_trip)} كم ذهابًا وإيابًا، وتُجرى العملية أبكر بـ ${D(sav.days_saved, 'day')} مقارنة بأفضل خيار يتطلب السفر.` : `\nThe first option avoids ${Math.round(sav.km_avoided_round_trip)} km round trip and ${sav.days_saved} days versus the best travel option.`) : '') +
          (ar ? '\nالقرار النهائي للطبيب المعالج.' : '\nThe treating clinician decides.');
        const docs = call('search_documents', { query: 'remote privileges preflight' }, () => searchDocuments(ar ? 'امتيازات الجراحة عن بعد الفحص قبل البدء' : 'remote privileges preflight', 2).map((h) => h.doc.id + ' ' + h.section.en));
        void docs;
        searchDocuments(ar ? 'امتيازات الجراحة عن بعد الفحص قبل البدء' : 'remote privileges preflight', 2).forEach(cite);
        res.mapActions.push({ type: 'fly_to', center: [c.lon, c.lat], zoom: 6 });
        res.mapActions.push({ type: 'highlight', facility_ids: o.slice(0, 3).map((x) => x.patient_facility) });
        res.mapActions.push({ type: 'show_route', from_city: c.id, to_facility: first.patient_facility, console_facility: first.console_facility, mode: first.mode });
        res.openRouting = wl.id;
        return finish(res, ar);
      }
      const list = call('find_facilities', { procedure: proc.code, near_city: c.id }, () => db.facilities
        .filter((f) => f.telesurgery_role !== 'remote_site' && db.privileges.some((p) => p.facility === f.id && p.procedure === proc.code && (p.level === 'independent' || p.level === 'proctor')))
        .map((f) => ({ id: f.id, km: Math.round(A.haversineKm([c.lat, c.lon], [f.lat, f.lon])), readiness: Math.round(S.readiness(f.id).score ?? 0), days: S.slotDays(f.id) }))
        .sort((a, b) => a.km - b.km).slice(0, 3));
      if (!list.length) { res.text = ar ? 'لا تتوفر بيانات لهذا السؤال.' : 'No data is available for this question.'; return res; }
      res.text = (ar ? `أقرب المستشفيات إلى ${c.ar} التي تُجري ${proc.ar} بالروبوت:\n` : `Nearest hospitals doing robotic ${proc.en} from ${c.en}:\n`) +
        list.map((x, i) => (ar ? `${i + 1}. ${fname(x.id)}: يبعد ${x.km} كم، ودرجة الجاهزية ${x.readiness}، وأقرب موعد بعد ${D(x.days, 'day')}` : `${i + 1}. ${fname(x.id)}: ${x.km} km, readiness ${x.readiness}, earliest slot in ${x.days} days`)).join('\n');
      res.mapActions.push({ type: 'fly_to', center: [c.lon, c.lat], zoom: 5.5 }, { type: 'highlight', facility_ids: list.map((x) => x.id) });
      return finish(res, ar);
    }

    // 3) Robots down / maintenance
    if (has(question, ['روبوت', 'robot']) && has(question, ['متوقف', 'معطل', 'صيانه', 'down', 'maintenance', 'out of service'])) {
      const r = call('robot_status', { region: region?.code || null }, () => {
        const rs = db.robots.filter((x) => (!region || db.facById[x.facility].region === region.code) && (x.status === 'down' || x.status === 'maintenance'));
        return { count: rs.length, down: rs.filter((x) => x.status === 'down').length, maintenance: rs.filter((x) => x.status === 'maintenance').length, robots: rs.map((x) => ({ id: x.id, facility: x.facility, status: x.status })) };
      });
      const where = region ? (ar ? ` في ${region.ar}` : ` in ${region.en}`) : (ar ? ' على مستوى المملكة' : ' nationally');
      res.text = (ar ? `عدد الروبوتات المتوقفة أو تحت الصيانة${where}: ${r.count} (متوقف: ${r.down}، صيانة: ${r.maintenance}).` : `Robots down or in maintenance${where}: ${r.count} (down: ${r.down}, maintenance: ${r.maintenance}).`) +
        (r.robots.length ? '\n' + r.robots.map((x) => `• ${x.id} — ${fname(x.facility)}`).join('\n') : '');
      res.mapActions.push({ type: 'highlight', facility_ids: r.robots.map((x) => x.facility) });
      if (region) { const c = db.cities.find((x) => x.region === region.code); res.mapActions.push({ type: 'fly_to', center: [c.lon, c.lat], zoom: 6 }); }
      return finish(res, ar);
    }

    // 4) Utilization below a threshold
    if (has(question, ['استخدام', 'utiliz', 'utilis', 'idle', 'خامل'])) {
      const thr = numberIn(question) ?? 40;
      const r = call('robot_utilization', { days: 90, below_pct: thr }, () => ({
        days: 90, below_pct: thr,
        facilities: db.facilities.filter((f) => f.telesurgery_role !== 'remote_site').map((f) => ({ id: f.id, util: S.facilityUtilization(f.id, -90, -1) }))
          .filter((x) => x.util !== null && x.util * 100 < thr).map((x) => ({ id: x.id, util_pct: Math.round(x.util * 100) })),
      }));
      res.text = r.facilities.length
        ? (ar ? `المستشفيات التي تقل نسبة تشغيل الروبوت فيها عن ${thr}٪ خلال آخر 90 يومًا:\n` : `Robotic-program hospitals with robot utilization under ${thr}% over the last 90 days:\n`) +
          r.facilities.map((x) => `• ${fname(x.id)}: ${x.util_pct}٪`.replace('٪', ar ? '٪' : '%')).join('\n')
        : (ar ? `لا توجد مستشفيات تقل فيها نسبة التشغيل عن ${thr}٪.` : `No hospitals are under ${thr}%.`);
      res.mapActions.push({ type: 'highlight', facility_ids: r.facilities.map((x) => x.id) });
      if (r.facilities[0]) { const f = db.facById[r.facilities[0].id]; res.mapActions.push({ type: 'fly_to', center: [f.lon, f.lat], zoom: 6 }); }
      return finish(res, ar);
    }

    // 5) Licence expiry
    if (has(question, ['رخص', 'ترخيص', 'licen'])) {
      const days = numberIn(question) ?? 30;
      const r = call('alerts', { kind: 'licence', within_days: days }, () => ({ within_days: days, surgeons: db.staff.filter((s) => s.role === 'surgeon' && s.licence_expires_day <= days).map((s) => ({ id: s.id, days: s.licence_expires_day, facility: s.facility, planned_after: db.surgeries.filter((x) => x.s === s.id && x.status === 'planned' && x.day > s.licence_expires_day).length })) }));
      res.text = r.surgeons.length
        ? (ar ? `الجراحون الذين تنتهي تراخيصهم المهنية خلال ${D(days, 'day')}:\n` : `Surgeons whose licences expire within ${days} days:\n`) +
          r.surgeons.map((x) => { const s = db.staffById[x.id]; return ar ? `• ${s.name_ar} (${fname(x.facility)}): ينتهي بعد ${D(x.days, 'day')}، ولديه ${D(x.planned_after, 'case')} مجدولة بعد تاريخ الانتهاء` : `• ${s.name_en} (${fname(x.facility)}): in ${x.days} days, ${x.planned_after} planned cases after expiry`; }).join('\n')
        : (ar ? 'لا توجد تراخيص تنتهي خلال هذه الفترة.' : 'No licences expire in this period.');
      searchDocuments('licence expiry', 1).forEach(cite);
      return finish(res, ar);
    }

    // 6) Waitlist
    if (has(question, ['انتظار', 'waitlist', 'waiting list'])) {
      const r = call('waitlist_stats', { region: region?.code || null }, () => {
        const ws = db.waitlist.filter((w) => !region || db.cityById[w.home].region === region.code);
        return { count: ws.length, p1: ws.filter((w) => w.priority === 'P1').length, median_wait_days: A.median(ws.map((w) => -w.referred_day)) };
      });
      const where = region ? (ar ? ` في ${region.ar}` : ` in ${region.en}`) : '';
      res.text = ar ? `قائمة الانتظار${where}: ${D(r.count, 'patient')}، منهم ${r.p1} بالأولوية القصوى P1، ومدة الانتظار المعتادة ${D(r.median_wait_days, 'day')}.` : `Waitlist${where}: ${r.count} patients, ${r.p1} at priority P1, median wait ${r.median_wait_days} days.`;
      res.mapActions.push({ type: 'show_layer', layer: 'waitlist_heat', visible: true });
      return finish(res, ar);
    }

    // 7) Coverage gaps / next robot
    if (has(question, ['تغطيه', 'فجوه', 'الفجوات', 'coverage', 'gap', 'next robot', 'الروبوت القادم', 'نضع'])) {
      const cov = call('equity_metrics', { metric: 'coverage_200km', radius_km: 200 }, () => ({ radius_km: 200, regions: S.equity('coverage_200km').sort((a, b) => a.value - b.value).slice(0, 3).map((x) => ({ region: x.region, pct: Math.round(x.value * 100) })) }));
      const nr = call('next_robot', { radius_km: 200, top_n: 1 }, () => S.nextRobot(200, 1)[0]);
      res.text = (ar ? 'أقل المناطق تغطية (نسبة السكان على بُعد 200 كم أو أقل من مستشفى يُجري الجراحة الروبوتية):\n' : 'Lowest coverage (population within 200 km of an active robotic site):\n') +
        cov.regions.map((x) => `• ${ar ? db.regionByCode[x.region].ar : db.regionByCode[x.region].en}: ${x.pct}${ar ? '٪' : '%'}`).join('\n') +
        (nr ? (ar ? `\nأنسب موقع للروبوت القادم: ${fname(nr.facility)}، ويقرّب الخدمة من ${nr.population_covered.toLocaleString('en')} نسمة و${D(nr.waitlist_covered, 'patient')} في قائمة الانتظار.` : `\nBest site for the next robot: ${fname(nr.facility)} — covers ${nr.population_covered.toLocaleString('en')} people and ${nr.waitlist_covered} waitlisted patients.`) : '');
      res.mapActions.push({ type: 'set_metric', metric: 'coverage_200km' });
      if (nr) { const f = db.facById[nr.facility]; res.mapActions.push({ type: 'fly_to', center: [f.lon, f.lat], zoom: 6 }, { type: 'highlight', facility_ids: [f.id] }); }
      return finish(res, ar);
    }

    res.text = ar ? 'لا تتوفر بيانات لهذا السؤال. أستطيع الإجابة عن أماكن الجراحة الروبوتية، وتوجيه المرضى، وجاهزية المستشفيات، والجودة، وأدلة الإجراءات.' : 'No data is available for this question. I can answer about robotic capacity, routing, readiness, quality and protocol documents.';
    return res;
  }

  function finish(res, ar) {
    if (!numbersTraceable(res.text, [res.toolResults, res.citations.map((c) => c.section), res.names])) {
      res.text = ar ? 'عذرًا، لم أتمكن من التأكد من صحة جميع الأرقام في الإجابة، لذلك لن أعرضها.' : 'Sorry, I could not verify every number in the answer, so I will not show it.';
      res.mapActions = [];
    }
    return res;
  }

  NTCC.assistant = { answer, searchDocuments, numbersTraceable };
})(typeof window !== 'undefined' ? window : globalThis);

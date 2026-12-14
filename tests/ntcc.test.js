/* Run with: npm test  (Node 18+, no dependencies) */
const test = require('node:test');
const assert = require('node:assert/strict');
require('../web/js/algorithms.js');
require('../web/js/data.js');
require('../web/js/services.js');
require('../web/js/docs.js');
require('../web/js/assistant.js');

const { NTCC } = globalThis;
const A = NTCC.algo;
const db = NTCC.data.generate(2030);
const S = NTCC.createServices(db);
const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

/* ---------- Formulas ---------- */
test('readiness all ones → 100', () => assert.equal(A.readinessFromComponents({ robot: 1, surgeon: 1, or: 1, supply: 1, link: 1, quality: 1 }, NTCC.CONFIG.readiness.weights), 100));
test('readiness half robot → 85', () => assert.equal(A.readinessFromComponents({ robot: 0.5, surgeon: 1, or: 1, supply: 1, link: 1, quality: 1 }, NTCC.CONFIG.readiness.weights), 85));
test('readiness without link renormalizes', () => {
  const { link, ...w } = NTCC.CONFIG.readiness.weights;
  assert.equal(A.readinessFromComponents({ robot: 1, surgeon: 1, or: 1, supply: 1, quality: 1 }, w), 100);
  close(A.readinessFromComponents({ robot: 0, surgeon: 1, or: 1, supply: 1, quality: 1 }, w), 66.67, 0.005);
});
test('readiness is null without robots', () => assert.equal(S.readiness('F-027').score, null));
test('maintenance risk', () => {
  assert.equal(A.maintenanceRisk(0, 0, 0), 0);
  close(A.maintenanceRisk(5, 90, 150), 0.5, 1e-9);
  assert.equal(A.maintenanceRisk(20, 400, 600), 1);
});
test('funnel limits', () => {
  const [lo, hi] = A.funnelLimits(0.05, 100, 3.09);
  close(hi, 0.1173, 1e-4);
  assert.equal(lo, 0);
});
test('haversine Riyadh–Jeddah 830–860 km', () => {
  const km = A.haversineKm([24.7136, 46.6753], [21.4858, 39.1925]);
  assert.ok(km >= 830 && km <= 860, km);
});
test('shrunk rate', () => close(A.shrunkRate(0, 2, 0.08), 0.072727, 1e-6));
test('P1 weights', () => {
  const w = A.routingWeights('P1');
  close(Object.values(w).reduce((a, b) => a + b, 0), 1, 1e-12);
  close(w.time_to_surgery, 0.3333, 1e-4);
});
test('learning curve needs 15 cases', () => assert.equal(A.fitLearningCurve([...Array(14).keys()], Array(14).fill(100)), null));
test('arabic normalization', () => {
  assert.equal(A.normalizeArabic('إِسْتِئْصَال'), 'استئصال');
  assert.equal(A.normalizeArabic('مستشفى'), 'مستشفي');
  assert.equal(A.normalizeArabic('١٢٣'), '123');
  assert.equal(A.normalizeArabic('جراحــة'), 'جراحه');
});

/* ---------- Telesurgery state machine ---------- */
const green = { rtt_ms: 30, jitter_ms: 2, loss_pct: 0.01 };
const red = { rtt_ms: 200, jitter_ms: 2, loss_pct: 0.01 };
test('degraded on the 30th red frame, not earlier', () => {
  const m = new A.SessionStateMachine();
  for (let i = 0; i < 29; i++) assert.equal(m.onFrame({ t: i * 100, primary: red, backup: red }).length, 0);
  const ev = m.onFrame({ t: 2900, primary: red, backup: red });
  assert.equal(ev[0].to, 'degraded');
});
test('failover then live after 10 s green', () => {
  const m = new A.SessionStateMachine();
  let t = 0;
  for (let i = 0; i < 30; i++) m.onFrame({ t: (t += 100), primary: red, backup: red });
  m.onFrame({ t: (t += 100), primary: red, backup: green });
  assert.equal(m.state, 'failover');
  for (let i = 0; i < 99; i++) m.onFrame({ t: (t += 100), primary: red, backup: green });
  assert.equal(m.state, 'failover');
  m.onFrame({ t: (t += 100), primary: red, backup: green });
  assert.equal(m.state, 'live');
  assert.equal(m.activePath, 'backup');
});
test('local takeover when both paths red for 5 s', () => {
  const m = new A.SessionStateMachine();
  let t = 0;
  for (let i = 0; i < 30; i++) m.onFrame({ t: (t += 100), primary: red, backup: red });
  for (let i = 0; i < 50; i++) m.onFrame({ t: (t += 100), primary: red, backup: red });
  assert.equal(m.state, 'local_takeover');
});
test('a gap over 2 s shows unknown, never green', () => {
  const m = new A.SessionStateMachine();
  m.onFrame({ t: 0, primary: green, backup: green });
  const ev = m.tick(2500);
  assert.equal(ev[0].to, 'unknown');
  m.onFrame({ t: 2600, primary: green, backup: green });
  assert.equal(m.state, 'live');
});
test('out-of-order frames are ignored', () => {
  const m = new A.SessionStateMachine();
  m.onFrame({ t: 1000, primary: green, backup: green });
  assert.deepEqual(m.onFrame({ t: 900, primary: red, backup: red }), []);
  assert.equal(m.redCount, 0);
});

/* ---------- Seed ---------- */
test('seed is deterministic', () => assert.equal(NTCC.data.checksum(db), NTCC.data.checksum(NTCC.data.generate(2030))));
test('population total', () => assert.equal(db.regions.reduce((s, r) => s + r.pop, 0), 32175224));
test('city shares sum to one', () => {
  for (const r of db.regions) close(db.cities.filter((c) => c.region === r.code).reduce((s, c) => s + c.share, 0), 1, 1e-9);
});
test('counts', () => {
  assert.equal(db.facilities.length, 60);
  assert.equal(db.procedures.length, 32);
  assert.equal(db.waitlist.length, 650);
  assert.equal(db.links.length, 16);
});
test('every region has a facility', () => { for (const r of db.regions) assert.ok(db.facilities.some((f) => f.region === r.code), r.code); });
test('facilities inside the Kingdom bounding box', () => { for (const f of db.facilities) assert.ok(f.lon > 34.5 && f.lon < 55.7 && f.lat > 16.3 && f.lat < 32.2, f.id); });

/* ---------- Planted stories ---------- */
test('S1: Jazan lobectomy → telesurgery from a Riyadh hub first, > 1000 km saved', () => {
  const w = db.waitlist.find((x) => x.id === 'WL-JZN-0001');
  assert.equal(w.procedure, 'THX-LOB'); assert.equal(w.priority, 'P2'); assert.equal(w.home, 'JZN-01');
  const jazan = db.cityById['JZN-01'];
  for (const f of db.facilities) {
    const onsite = db.privileges.some((p) => p.facility === f.id && p.procedure === 'THX-LOB') && f.telesurgery_role !== 'remote_site';
    if (onsite) assert.ok(A.haversineKm([jazan.lat, jazan.lon], [f.lat, f.lon]) > 400, f.id);
  }
  const r = S.recommend('WL-JZN-0001');
  const first = r.options[0];
  assert.equal(first.mode, 'telesurgery');
  assert.equal(db.facById[first.console_facility].region, 'RYD');
  assert.ok(first.savings.km_avoided_round_trip > 1000, first.savings.km_avoided_round_trip);
  assert.ok(S.surgeonCases('S-0001', 'THX-LOB').length >= 150);
});
test('S2: Qassim robot idle while both Riyadh hubs exceed 85%', () => {
  const u = S.robotUtilization(db.stories.S2_ROBOT_ID, -90, -1);
  assert.ok(u >= 0.18 && u <= 0.26, u);
  assert.ok(S.facilityUtilization('F-001', -90, -1) > 0.85);
  assert.ok(S.facilityUtilization('F-002', -90, -1) > 0.85);
});
test('S3: sleeve-gastrectomy outlier above the 99.8% limit', () => {
  const f = S.funnel('GEN-SLV');
  const out = f.points.filter((p) => p.outlier).map((p) => p.facility);
  assert.deepEqual(out, ['F-005']);
});
test('S4: instrument with 1 use on a robot booked tomorrow; stapler with 4 days of cover', () => {
  const al = S.alerts().filter((a) => a.facility === 'F-004');
  assert.ok(al.some((a) => a.kind === 'instrument' && a.data.uses === 1));
  close(S.daysOfCover('F-004', 'STP-45'), 4, 0.3);
});
test('S5: licence expires in 21 days with 6 planned cases after', () => {
  const a = S.alerts().find((x) => x.kind === 'licence' && x.staff === db.stories.S5_STAFF_ID);
  assert.equal(a.data.days, 21);
  assert.equal(a.data.planned_after, 6);
});
test('S6: JZN and NJN lowest coverage; a Jazan facility ranks first for the next robot', () => {
  const cov = S.equity('coverage_200km').sort((a, b) => a.value - b.value);
  assert.deepEqual(cov.slice(0, 2).map((x) => x.region).sort(), ['JZN', 'NJN']);
  assert.equal(S.nextRobot()[0].region, 'JZN');
});
test('robot down accounts for every planned case', () => {
  const r = S.robotDown('R-001', 7);
  assert.equal(r.reassignments.length + r.unplaceable.length, r.affected);
});
test('no provider returns an empty list with a reason', () => {
  const w = db.waitlist.find((x) => x.procedure === 'CAR-MVR');
  const saved = db.privileges.splice(0);
  try { assert.equal(S.recommend(w.id).reason, 'no_provider'); } finally { db.privileges.push(...saved); }
});

/* ---------- Assistant ---------- */
test('assistant: S1 question routes and flies to Jazan', () => {
  const r = NTCC.assistant.answer('وين أقرب مستشفى يقدر يسوي استئصال فص رئوي روبوتي لمريضة من جازان؟', 'ar', S);
  assert.ok(r.mapActions.some((a) => a.type === 'fly_to'));
  assert.ok(r.citations.length >= 2);
  assert.ok(NTCC.assistant.numbersTraceable(r.text, r.toolResults));
});
test('assistant: robots down in the Eastern Province', () => {
  const r = NTCC.assistant.answer('كم روبوت متوقف أو تحت الصيانة الحين في المنطقة الشرقية؟', 'ar', S);
  assert.match(r.text, /2/);
});
test('assistant: document question cites the link-loss section', () => {
  const r = NTCC.assistant.answer('وش يقول البروتوكول إذا انقطع الخط الأساسي أثناء العملية؟', 'ar', S);
  assert.ok(r.citations.some((c) => /link loss|انقطاع/i.test(c.section)));
});
test('assistant: spelling variants give the same answer', () => {
  const a = NTCC.assistant.answer('اعرض لي المستشفيات اللي استخدام الروبوت فيها أقل من 40٪', 'ar', S);
  const b = NTCC.assistant.answer('اعرض لي المستشفيات اللي استخدام الروبوت فيها اقل من ٤٠٪', 'ar', S);
  assert.equal(a.text, b.text);
});
test('assistant: numbers not in tool results are rejected', () => {
  assert.equal(NTCC.assistant.numbersTraceable('يوجد 7 روبوتات', [{ count: 6 }]), false);
  assert.equal(NTCC.assistant.numbersTraceable('1,250 حالة و٤٠٪', [{ a: 1250, b: 40 }]), true);
});
test('assistant: unknown question → no data, no estimate', () => {
  const r = NTCC.assistant.answer('ما هو سعر النفط اليوم؟', 'ar', S);
  assert.match(r.text, /لا تتوفر بيانات/);
});

/* ---------- Preflight ---------- */
test('preflight: S1 telesurgery option is GO', () => {
  const o = S.recommend('WL-JZN-0001').options[0];
  assert.equal(S.preflight(o, { consent: true, procedure: 'THX-LOB' }).verdict, 'GO');
});
test('preflight: missing consent → NO_GO', () => {
  const o = S.recommend('WL-JZN-0001').options[0];
  assert.equal(S.preflight(o, { consent: false, procedure: 'THX-LOB' }).verdict, 'NO_GO');
});
test('preflight: RTT p95 of 120 ms → CONDITIONAL', () => {
  const o = S.recommend('WL-JZN-0001').options[0];
  const l = db.links.find((x) => x.id === o.link);
  const saved = l.baseRtt;
  l.baseRtt = 96; // p95 ≈ 1.25 × 96 = 120 ms
  try { assert.equal(S.preflight(o, { consent: true, procedure: 'THX-LOB' }).verdict, 'CONDITIONAL'); } finally { l.baseRtt = saved; }
});
test('preflight: no backup line → NO_GO', () => {
  const o = S.recommend('WL-JZN-0001').options[0];
  const l = db.links.find((x) => x.id === o.link);
  const saved = l.backup_provider;
  l.backup_provider = null;
  try { assert.equal(S.preflight(o, { consent: true, procedure: 'THX-LOB' }).verdict, 'NO_GO'); } finally { l.backup_provider = saved; }
});

test('Arabic counted nouns follow number agreement', () => {
  const c = NTCC.algo.arCount;
  assert.equal(c(1, 'day'), 'يوم واحد');
  assert.equal(c(2, 'day'), 'يومان');
  assert.equal(c(5, 'day'), '5 أيام');
  assert.equal(c(14, 'day'), '14 يومًا');
  assert.equal(c(100, 'day'), '100 يوم');
  assert.equal(c(7, 'case'), '7 عمليات');
  assert.equal(c(289, 'case'), '289 عملية');
});

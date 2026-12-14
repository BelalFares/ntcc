/* NTCC PoC — reference data and deterministic synthetic seed (seed 2030). All names and numbers are generated. */
(function (root) {
  const NTCC = (root.NTCC = root.NTCC || {});
  const A = NTCC.algo;

  /* Data "now": fixed so every run is identical. 2026-12-14 08:30 Asia/Riyadh (05:30 UTC). */
  const NOW = Date.UTC(2026, 11, 14, 5, 30);
  const DAY0 = Date.UTC(2026, 11, 14);
  const dayDate = (d) => new Date(DAY0 + d * 86400000);
  const isWorkingDay = (d) => dayDate(d).getUTCDay() <= 4; // Sun(0)–Thu(4)

  const REGIONS = [
    { code: 'RYD', ar: 'الرياض', en: 'Riyadh', pop: 8591748 },
    { code: 'MKA', ar: 'مكة المكرمة', en: 'Makkah', pop: 8021463 },
    { code: 'EPR', ar: 'المنطقة الشرقية', en: 'Eastern Province', pop: 5125254 },
    { code: 'MDN', ar: 'المدينة المنورة', en: 'Madinah', pop: 2137983 },
    { code: 'ASR', ar: 'عسير', en: 'Asir', pop: 2024285 },
    { code: 'JZN', ar: 'جازان', en: 'Jazan', pop: 1404997 },
    { code: 'QSM', ar: 'القصيم', en: 'Qassim', pop: 1336179 },
    { code: 'TBK', ar: 'تبوك', en: 'Tabuk', pop: 886036 },
    { code: 'HAL', ar: 'حائل', en: 'Hail', pop: 746406 },
    { code: 'JWF', ar: 'الجوف', en: 'Al-Jawf', pop: 595822 },
    { code: 'NJN', ar: 'نجران', en: 'Najran', pop: 592300 },
    { code: 'NBR', ar: 'الحدود الشمالية', en: 'Northern Borders', pop: 373577 },
    { code: 'BAH', ar: 'الباحة', en: 'Al-Bahah', pop: 339174 },
  ];

  // [id, region, ar, en, lat, lon, weight within region]
  const CITY_ROWS = [
    ['RYD-01', 'RYD', 'الرياض', 'Riyadh', 24.7136, 46.6753, 0.85],
    ['RYD-02', 'RYD', 'الخرج', 'Al-Kharj', 24.1556, 47.3346, 0.1],
    ['RYD-03', 'RYD', 'وادي الدواسر', 'Wadi ad-Dawasir', 20.47, 44.78, 0.05],
    ['MKA-01', 'MKA', 'جدة', 'Jeddah', 21.4858, 39.1925, 0.5],
    ['MKA-02', 'MKA', 'مكة المكرمة', 'Makkah', 21.3891, 39.8579, 0.3],
    ['MKA-03', 'MKA', 'الطائف', 'Taif', 21.2703, 40.4158, 0.15],
    ['MKA-04', 'MKA', 'القنفذة', 'Al-Qunfudhah', 19.1264, 41.0789, 0.05],
    ['MDN-01', 'MDN', 'المدينة المنورة', 'Madinah', 24.5247, 39.5692, 0.75],
    ['MDN-02', 'MDN', 'ينبع', 'Yanbu', 24.0895, 38.0618, 0.2],
    ['MDN-03', 'MDN', 'العلا', 'Al-Ula', 26.6085, 37.9232, 0.05],
    ['EPR-01', 'EPR', 'الدمام', 'Dammam', 26.4207, 50.0888, 0.3],
    ['EPR-02', 'EPR', 'الخبر', 'Al-Khobar', 26.2172, 50.1971, 0.15],
    ['EPR-03', 'EPR', 'الأحساء', 'Al-Ahsa (Hofuf)', 25.3647, 49.5876, 0.3],
    ['EPR-04', 'EPR', 'الجبيل', 'Jubail', 27.0046, 49.646, 0.1],
    ['EPR-05', 'EPR', 'حفر الباطن', 'Hafar Al-Batin', 28.4328, 45.9708, 0.15],
    ['QSM-01', 'QSM', 'بريدة', 'Buraydah', 26.326, 43.975, 0.65],
    ['QSM-02', 'QSM', 'عنيزة', 'Unayzah', 26.084, 43.9935, 0.35],
    ['HAL-01', 'HAL', 'حائل', 'Hail', 27.5114, 41.7208, 1],
    ['TBK-01', 'TBK', 'تبوك', 'Tabuk', 28.3835, 36.5662, 1],
    ['JWF-01', 'JWF', 'سكاكا', 'Sakaka', 29.9697, 40.2064, 0.6],
    ['JWF-02', 'JWF', 'القريات', 'Al-Qurayyat', 31.3318, 37.3428, 0.4],
    ['NBR-01', 'NBR', 'عرعر', 'Arar', 30.9753, 41.0381, 0.6],
    ['NBR-02', 'NBR', 'رفحاء', 'Rafha', 29.6202, 43.4948, 0.4],
    ['ASR-01', 'ASR', 'أبها', 'Abha', 18.2164, 42.5053, 0.4],
    ['ASR-02', 'ASR', 'خميس مشيط', 'Khamis Mushait', 18.3, 42.7333, 0.4],
    ['ASR-03', 'ASR', 'بيشة', 'Bisha', 19.98, 42.59, 0.2],
    ['JZN-01', 'JZN', 'جازان', 'Jazan', 16.8892, 42.5511, 0.55],
    ['JZN-02', 'JZN', 'صبيا', 'Sabya', 17.1495, 42.6254, 0.45],
    ['NJN-01', 'NJN', 'نجران', 'Najran', 17.5656, 44.2289, 0.75],
    ['NJN-02', 'NJN', 'شرورة', 'Sharurah', 17.4667, 47.1167, 0.25],
    ['BAH-01', 'BAH', 'الباحة', 'Al-Bahah', 20.0129, 41.4677, 1],
  ];

  const SPECIALTIES = {
    URO: { ar: 'المسالك البولية', en: 'Urology' },
    GEN: { ar: 'الجراحة العامة والسمنة', en: 'General & bariatric' },
    CRS: { ar: 'القولون والمستقيم', en: 'Colorectal' },
    HPB: { ar: 'الجهاز الهضمي العلوي والكبد والبنكرياس', en: 'Upper GI & HPB' },
    GYN: { ar: 'أمراض النساء', en: 'Gynaecology' },
    THX: { ar: 'جراحة الصدر', en: 'Thoracic' },
    CAR: { ar: 'جراحة القلب', en: 'Cardiac' },
    HNS: { ar: 'الرأس والعنق', en: 'Head & neck' },
    TRN: { ar: 'زراعة الأعضاء', en: 'Transplant' },
  };

  // [code, ar, en, minutes, base Clavien-Dindo ≥ III rate, telesurgery eligible, volume weight]
  const PROC_ROWS = [
    ['URO-RP', 'استئصال البروستاتا الجذري', 'Radical prostatectomy', 180, 0.05, false, 4],
    ['URO-PN', 'استئصال الكلية الجزئي', 'Partial nephrectomy', 170, 0.07, false, 3],
    ['URO-RN', 'استئصال الكلية الجذري', 'Radical nephrectomy', 160, 0.06, false, 2],
    ['URO-RC', 'استئصال المثانة الجذري', 'Radical cystectomy', 330, 0.12, false, 1],
    ['URO-PYE', 'إصلاح تضيّق الحالب (رأب الحويضة)', 'Pyeloplasty', 150, 0.04, false, 1],
    ['URO-LDN', 'استئصال الكلية من متبرع حي', 'Living-donor nephrectomy', 170, 0.04, false, 1],
    ['GEN-SLV', 'تكميم المعدة', 'Sleeve gastrectomy', 90, 0.04, true, 5],
    ['GEN-RYGB', 'تحويل مسار المعدة', 'Roux-en-Y gastric bypass', 140, 0.06, false, 2],
    ['GEN-CHOL', 'استئصال المرارة', 'Cholecystectomy', 60, 0.04, true, 4],
    ['GEN-IHR', 'إصلاح الفتق الإربي', 'Inguinal hernia repair', 70, 0.04, true, 3],
    ['GEN-VHR', 'إصلاح الفتق البطني', 'Ventral hernia repair', 100, 0.05, true, 2],
    ['GEN-HHR', 'إصلاح فتق الحجاب الحاجز مع ربط المعدة', 'Hiatal hernia repair with fundoplication', 130, 0.05, true, 1],
    ['CRS-RC', 'استئصال القولون الأيمن', 'Right colectomy', 170, 0.09, false, 2],
    ['CRS-LC', 'استئصال القولون الأيسر', 'Left colectomy', 190, 0.1, false, 2],
    ['CRS-LAR', 'الاستئصال الأمامي المنخفض للمستقيم', 'Low anterior resection', 240, 0.12, false, 2],
    ['HPB-ESO', 'استئصال المريء', 'Esophagectomy', 360, 0.12, false, 1],
    ['HPB-GAS', 'استئصال المعدة', 'Gastrectomy', 240, 0.1, false, 1],
    ['HPB-PD', 'عملية ويبل (استئصال رأس البنكرياس)', 'Pancreaticoduodenectomy', 420, 0.12, false, 1],
    ['HPB-DP', 'استئصال ذيل البنكرياس', 'Distal pancreatectomy', 220, 0.1, false, 1],
    ['HPB-LR', 'استئصال جزء من الكبد', 'Liver resection', 260, 0.1, false, 1],
    ['GYN-HYS', 'استئصال الرحم', 'Hysterectomy', 120, 0.04, true, 4],
    ['GYN-MYO', 'استئصال الأورام الليفية', 'Myomectomy', 140, 0.04, false, 2],
    ['GYN-SCP', 'إصلاح هبوط الرحم والمهبل', 'Sacrocolpopexy', 170, 0.05, false, 1],
    ['GYN-ECS', 'جراحة سرطان بطانة الرحم وتحديد مرحلته', 'Endometrial cancer staging', 180, 0.07, false, 1],
    ['THX-LOB', 'استئصال فص رئوي', 'Lobectomy', 200, 0.08, true, 4],
    ['THX-SEG', 'استئصال قطعة رئوية', 'Segmentectomy', 190, 0.07, false, 2],
    ['THX-PNE', 'استئصال الرئة', 'Pneumonectomy', 260, 0.12, true, 1],
    ['THX-THY', 'استئصال الغدة الزعترية', 'Thymectomy', 150, 0.05, false, 1],
    ['CAR-MVR', 'إصلاح الصمام التاجي', 'Mitral valve repair', 280, 0.1, false, 1],
    ['HNS-TORS', 'جراحة روبوتية عبر الفم (الحلق واللوزتين)', 'Transoral robotic surgery', 150, 0.07, false, 1],
    ['HNS-THY', 'استئصال الغدة الدرقية', 'Thyroidectomy', 120, 0.04, false, 2],
    ['TRN-KTX', 'زراعة كلية بالروبوت', 'Robotic kidney transplant', 240, 0.1, false, 1],
  ];

  const SECTORS = {
    moh_cluster: { ar: 'تجمع صحي (وزارة الصحة)', en: 'Health cluster' },
    ngha: { ar: 'الشؤون الصحية بوزارة الحرس الوطني', en: 'National Guard' },
    university: { ar: 'مستشفى جامعي', en: 'University' },
    specialist: { ar: 'مستشفى تخصصي', en: 'Specialist' },
    military: { ar: 'الخدمات الطبية العسكرية', en: 'Military' },
    private: { ar: 'قطاع خاص', en: 'Private' },
  };
  const TYPE_BY_SECTOR = {
    // Arabic name pattern: {city} is replaced by the city name (Saudi naming style).
    moh_cluster: ['مستشفى {city} العام', 'General Hospital'],
    ngha: ['مدينة {city} الطبية', 'Medical City'],
    university: ['المدينة الطبية الجامعية ب{city}', 'University Medical City'],
    specialist: ['مستشفى {city} التخصصي', 'Specialist Hospital'],
    military: ['مستشفى {city} العسكري', 'Military Hospital'],
    private: ['مستشفى {city} الأهلي', 'Private Hospital'],
  };

  /* Key facilities: [id, city, sector, beds, role, robots, specialties, robot util target] */
  const KEY_FACILITIES = [
    ['F-001', 'RYD-01', 'university', 1200, 'console_hub', 3, ['THX', 'URO', 'GEN', 'CRS', 'HPB', 'GYN'], 0.97],
    ['F-002', 'RYD-01', 'ngha', 1000, 'console_hub', 3, ['URO', 'GEN', 'CAR', 'HNS', 'TRN', 'THX'], 0.96],
    ['F-003', 'RYD-01', 'specialist', 900, 'none', 1, ['URO', 'HPB', 'GYN', 'HNS'], 0.72],
    ['F-004', 'MKA-01', 'specialist', 850, 'console_hub', 2, ['GEN', 'URO', 'THX', 'CRS'], 0.78],
    ['F-005', 'MKA-01', 'private', 300, 'none', 1, ['GEN', 'GYN'], 0.62],
    ['F-006', 'MKA-02', 'moh_cluster', 550, 'none', 1, ['GEN', 'URO'], 0.55],
    ['F-007', 'EPR-01', 'moh_cluster', 800, 'console_hub', 2, ['URO', 'GEN', 'THX', 'CRS', 'GYN'], 0.76],
    ['F-008', 'EPR-02', 'private', 280, 'none', 1, ['GEN', 'GYN', 'URO'], 0.58],
    ['F-009', 'MDN-01', 'moh_cluster', 600, 'none', 1, ['GEN', 'URO', 'CRS'], 0.6],
    ['F-010', 'QSM-01', 'moh_cluster', 500, 'none', 1, ['GEN', 'URO'], 0.22],
    ['F-011', 'MKA-03', 'military', 450, 'none', 1, ['GEN', 'URO'], 0.52],
    ['F-012', 'EPR-03', 'moh_cluster', 500, 'none', 1, ['GEN', 'URO'], 0.5],
    ['F-013', 'TBK-01', 'military', 400, 'none', 1, ['GEN', 'URO'], 0.48],
    ['F-014', 'RYD-01', 'military', 700, 'none', 1, ['URO', 'GEN', 'CRS'], 0.64],
    // Telesurgery remote sites: one telesurgery-capable robot each. Jazan and Najran are newly commissioned (no cases yet).
    ['F-015', 'JZN-01', 'moh_cluster', 420, 'remote_site', 1, [], 0],
    ['F-016', 'NJN-01', 'moh_cluster', 350, 'remote_site', 1, [], 0],
    ['F-017', 'HAL-01', 'moh_cluster', 400, 'remote_site', 1, [], 0.07],
    ['F-018', 'JWF-01', 'moh_cluster', 300, 'remote_site', 1, [], 0.05],
    ['F-019', 'NBR-01', 'moh_cluster', 300, 'remote_site', 1, [], 0.05],
    ['F-020', 'BAH-01', 'moh_cluster', 300, 'remote_site', 1, [], 0.05],
    ['F-021', 'ASR-03', 'moh_cluster', 280, 'remote_site', 1, [], 0.06],
    ['F-022', 'MKA-04', 'moh_cluster', 250, 'remote_site', 1, [], 0.05],
    ['F-023', 'RYD-03', 'moh_cluster', 250, 'remote_site', 1, [], 0.05],
    ['F-024', 'EPR-05', 'moh_cluster', 300, 'remote_site', 1, [], 0.05],
    ['F-025', 'MDN-03', 'moh_cluster', 200, 'remote_site', 1, [], 0.04],
    ['F-026', 'MDN-02', 'moh_cluster', 320, 'remote_site', 1, [], 0.05],
    // Large hospitals without robots (placement candidates)
    ['F-027', 'JZN-01', 'specialist', 450, 'none', 0, [], 0],
    ['F-028', 'NJN-01', 'moh_cluster', 320, 'none', 0, [], 0],
  ];

  /* Links: [id, console hub, remote site, backup provider (null = none), 24h green share, rehearsal hours ago] */
  const LINK_ROWS = [
    ['L-01', 'F-001', 'F-015', 'Carrier B', 0.998, 6],
    ['L-02', 'F-001', 'F-016', 'Carrier B', 0.99, 30],
    ['L-03', 'F-001', 'F-021', 'Carrier B', 0.995, 20],
    ['L-04', 'F-001', 'F-023', 'Carrier B', 0.99, 12],
    ['L-05', 'F-002', 'F-017', 'Carrier B', 0.997, 8],
    ['L-06', 'F-002', 'F-018', 'Carrier B', 0.82, 50],
    ['L-07', 'F-002', 'F-019', 'Carrier B', 0.985, 16],
    ['L-08', 'F-004', 'F-022', 'Carrier B', 0.99, 10],
    ['L-09', 'F-004', 'F-020', 'Carrier B', 0.993, 14],
    ['L-10', 'F-004', 'F-025', 'Carrier B', 0.97, 40],
    ['L-11', 'F-004', 'F-026', 'Carrier B', 0.996, 9],
    ['L-12', 'F-007', 'F-024', null, 0.96, 22],
    ['L-13', 'F-001', 'F-004', 'Carrier B', 0.999, 5],
    ['L-14', 'F-002', 'F-004', 'Carrier B', 0.998, 7],
    ['L-15', 'F-001', 'F-007', 'Carrier B', 0.999, 4],
    ['L-16', 'F-002', 'F-013', 'Carrier B', 0.95, 60],
  ];

  const FIRST_M = [['فهد', 'Fahad'], ['خالد', 'Khalid'], ['عبدالله', 'Abdullah'], ['محمد', 'Mohammed'], ['سلطان', 'Sultan'], ['ناصر', 'Nasser'], ['تركي', 'Turki'], ['سعود', 'Saud'], ['ماجد', 'Majed'], ['بندر', 'Bandar'], ['يوسف', 'Yousef'], ['عمر', 'Omar'], ['فيصل', 'Faisal'], ['هشام', 'Hisham'], ['وليد', 'Waleed']];
  const FIRST_F = [['نورة', 'Noura'], ['سارة', 'Sarah'], ['هيفاء', 'Haifa'], ['ريم', 'Reem'], ['لمى', 'Lama'], ['منيرة', 'Munira'], ['عبير', 'Abeer'], ['أمل', 'Amal'], ['دانة', 'Dana'], ['جواهر', 'Jawaher']];
  const FAMILY = [['العتيبي', 'Al-Otaibi'], ['القحطاني', 'Al-Qahtani'], ['الشهري', 'Al-Shehri'], ['الغامدي', 'Al-Ghamdi'], ['الزهراني', 'Al-Zahrani'], ['الدوسري', 'Al-Dosari'], ['الحربي', 'Al-Harbi'], ['المطيري', 'Al-Mutairi'], ['العنزي', 'Al-Anazi'], ['الشمري', 'Al-Shammari'], ['السبيعي', 'Al-Subaie'], ['الرشيدي', 'Al-Rashidi'], ['البقمي', 'Al-Buqami'], ['اليامي', 'Al-Yami'], ['العسيري', 'Al-Asiri'], ['المالكي', 'Al-Malki']];

  const STORIES = {
    S1_WAITLIST_ID: 'WL-JZN-0001',
    S1_SURGEON_ID: 'S-0001',
    S1_REMOTE_SITE: 'F-015',
    S1_HUB: 'F-001',
    S2_FACILITY_ID: 'F-010',
    S3_FACILITY_ID: 'F-005',
    S3_PROCEDURE: 'GEN-SLV',
    S4_FACILITY_ID: 'F-004',
    S6_EXPECTED_REGION: 'JZN',
  };

  function generate(seed = 2030) {
    const rnd = A.mulberry32(seed);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const between = (a, b) => a + rnd() * (b - a);
    const ibetween = (a, b) => Math.floor(between(a, b + 1));
    const weighted = (items, wf) => {
      const tot = items.reduce((s, x) => s + wf(x), 0);
      let r = rnd() * tot;
      for (const x of items) { r -= wf(x); if (r <= 0) return x; }
      return items[items.length - 1];
    };

    /* ---------- Geography ---------- */
    const regions = REGIONS.map((r) => ({ ...r }));
    const regionByCode = Object.fromEntries(regions.map((r) => [r.code, r]));
    const cities = CITY_ROWS.map(([id, region, ar, en, lat, lon, w]) => ({ id, region, ar, en, lat, lon, w }));
    for (const r of regions) {
      const cs = cities.filter((c) => c.region === r.code);
      const tot = cs.reduce((s, c) => s + c.w, 0);
      cs.forEach((c) => { c.share = c.w / tot; c.pop = r.pop * c.share; });
    }
    const cityById = Object.fromEntries(cities.map((c) => [c.id, c]));

    /* ---------- Procedures ---------- */
    const procedures = PROC_ROWS.map(([code, ar, en, minutes, rate, tele, w]) => ({
      code, ar, en, specialty: code.split('-')[0], minutes, baseRate: rate, telesurgery_eligible: tele, weight: w, robotic_eligible: true,
    }));
    const procByCode = Object.fromEntries(procedures.map((p) => [p.code, p]));

    /* ---------- Facilities ---------- */
    const facilities = [];
    const nameCount = {};
    function makeName(sector, city) {
      const [tAr, tEn] = TYPE_BY_SECTOR[sector];
      const key = sector + city.id;
      nameCount[key] = (nameCount[key] || 0) + 1;
      const sfx = nameCount[key] > 1 ? ' ' + nameCount[key] : '';
      return { name_ar: `${tAr.replace('{city}', city.ar)}${sfx} (تجريبي)`, name_en: `${city.en} ${tEn}${sfx} (Demo)` };
    }
    function addFacility(id, cityId, sector, beds, role, specialties, utilTarget) {
      const city = cityById[cityId];
      // deterministic jitter up to ~3 km
      const jl = (rnd() - 0.5) * 0.05, jn = (rnd() - 0.5) * 0.05;
      const f = {
        id, city: cityId, region: city.region, sector, beds, telesurgery_role: role, specialties,
        lat: +(city.lat + jl).toFixed(4), lon: +(city.lon + jn).toFixed(4), utilTarget,
        ...makeName(sector, city),
      };
      f.cluster = sector === 'moh_cluster' ? `C-${city.region}` : `N-${sector}`;
      facilities.push(f);
      return f;
    }
    for (const [id, city, sector, beds, role, , specs, util] of KEY_FACILITIES) addFacility(id, city, sector, beds, role, specs, util);
    // Fill to 60 with general hospitals spread over all cities
    let n = facilities.length + 1;
    const fillCities = [...cities].sort((a, b) => b.pop - a.pop);
    let ci = 0;
    while (facilities.length < 60) {
      const c = fillCities[ci % fillCities.length];
      ci++;
      const sector = weighted(['moh_cluster', 'moh_cluster', 'moh_cluster', 'private', 'military', 'specialist'], () => 1);
      // Hospitals in the uncovered south and far north stay small, so the placement story is about Jazan.
      const beds = c.region === 'JZN' || c.region === 'NJN' ? ibetween(80, 180) : ibetween(80, 420);
      addFacility('F-' + String(n++).padStart(3, '0'), c.id, sector, beds, 'none', [], 0);
    }
    const facById = Object.fromEntries(facilities.map((f) => [f.id, f]));
    const clusters = [...new Set(facilities.map((f) => f.cluster))];

    /* ---------- Operating rooms and robots ---------- */
    const operating_rooms = [];
    const robots = [];
    const platforms = ['Platform A', 'Platform B', 'Platform C'];
    let rn = 1;
    for (const [fid, , , , role, nRobots] of KEY_FACILITIES) {
      for (let i = 0; i < nRobots; i++) {
        const orId = `${fid}-OR${i + 1}`;
        operating_rooms.push({ id: orId, facility: fid, robotic_capable: true, daily_hours: 10 });
        const id = 'R-' + String(rn++).padStart(3, '0');
        robots.push({
          id, facility: fid, or: orId, platform: platforms[(rn + i) % 3], model: ['X1', 'X2', 'SP'][(rn * 7) % 3],
          serial: 'SN' + (100000 + Math.floor(rnd() * 899999)), installed_on: -ibetween(800, 1800),
          status: 'available', telesurgery_capable: role !== 'none',
          error_events_30d: ibetween(0, 4), last_service_day: -ibetween(20, 150), next_service_day: ibetween(15, 120),
          procedures_since_service: 0, procedures_total: 0, utilTarget: facById[fid].utilTarget,
        });
      }
    }
    // Extra non-robotic ORs for large hospitals (convertible candidates)
    for (const f of facilities) {
      if (!operating_rooms.some((o) => o.facility === f.id)) {
        const k = f.beds >= 200 ? 2 : 1;
        for (let i = 0; i < k; i++) operating_rooms.push({ id: `${f.id}-OR${i + 1}`, facility: f.id, robotic_capable: false, daily_hours: 10, convertible: f.beds >= 200 });
      }
    }
    // Planted robot states
    const robotsAt = (fid) => robots.filter((r) => r.facility === fid);
    robotsAt('F-008')[0].status = 'maintenance';
    robotsAt('F-024')[0].status = 'down';
    robotsAt('F-024')[0].error_events_30d = 9;
    robotsAt('F-001')[2].next_service_day = 5;
    robotsAt('F-012')[0].error_events_30d = 8;
    robotsAt('F-012')[0].last_service_day = -170;

    /* ---------- Links ---------- */
    const links = LINK_ROWS.map(([id, hub, remote, backup, green, reh]) => {
      const a = facById[hub], b = facById[remote];
      const same = a.region === b.region;
      return {
        id, console_facility: hub, remote_facility: remote, primary_provider: 'Carrier A', backup_provider: backup,
        bandwidth_mbps: 1000, greenShare24h: green, rehearsal_hours_ago: reh,
        baseRtt: +(same ? between(18, 40) : between(35, 70)).toFixed(1), baseJitter: +between(1, 5).toFixed(1), baseLoss: +between(0.005, 0.04).toFixed(3),
      };
    });

    /* ---------- Staff and privileges ---------- */
    const staff = [];
    const privileges = [];
    let sn = 1;
    const usedNames = new Set();
    function person(role, facility, specialty, extra = {}) {
      let nm;
      for (let tries = 0; tries < 50; tries++) {
        const female = rnd() < 0.3;
        const fn = pick(female ? FIRST_F : FIRST_M), fam = pick(FAMILY);
        nm = { fn, fam };
        if (!usedNames.has(fn[1] + fam[1])) break;
      }
      usedNames.add(nm.fn[1] + nm.fam[1]);
      const pre = role === 'surgeon' || role === 'anesthetist' ? ['د. ', 'Dr. '] : ['', ''];
      const s = {
        id: 'S-' + String(sn++).padStart(4, '0'), role, facility, specialty,
        name_ar: `${pre[0]}${nm.fn[0]} ${nm.fam[0]}`, name_en: `${pre[1]}${nm.fn[1]} ${nm.fam[1]}`,
        licence_status: 'active', licence_expires_day: ibetween(200, 900), onLeave: false, level: null, weight: 1, ...extra,
      };
      staff.push(s);
      return s;
    }
    const LEVEL_WEIGHT = { proctor: 3, independent: 2, proctored: 1, trainee: 0.12 };
    function privilege(s, procCode, facility, level) {
      privileges.push({ staff: s.id, procedure: procCode, facility, level, console_hours: ibetween(60, 900), sim_score: ibetween(72, 98), expires_day: ibetween(120, 700) });
    }
    // S1 surgeon first: thoracic proctor at F-001
    const s1 = person('surgeon', 'F-001', 'THX', { level: 'proctor' });
    s1.name_ar = 'د. خالد القحطاني'; s1.name_en = 'Dr. Khalid Al-Qahtani';
    for (const f of facilities.filter((x) => x.specialties.length)) {
      const hub = f.telesurgery_role === 'console_hub';
      for (const sp of f.specialties) {
        const count = hub ? 2 : (rnd() < 0.5 ? 2 : 1);
        const surgeons = [];
        if (f.id === 'F-001' && sp === 'THX') surgeons.push(s1);
        while (surgeons.length < count) {
          const lvl = surgeons.length === 0 ? (hub ? 'proctor' : 'independent') : (f.id === 'F-003' && sp === 'HPB' ? 'trainee' : pick(['independent', 'proctored']));
          surgeons.push(person('surgeon', f.id, sp, { level: lvl }));
        }
        for (const s of surgeons) {
          s.weight = LEVEL_WEIGHT[s.level] * (s === s1 ? 1.6 : 1);
          for (const p of procedures.filter((p) => p.specialty === sp)) privilege(s, p.code, f.id, s.level);
        }
      }
      for (let i = 0; i < (hub ? 4 : 2); i++) person('anesthetist', f.id, null);
      for (let i = 0; i < (hub ? 4 : 2); i++) person('bedside_assistant', f.id, null);
      for (let i = 0; i < (hub ? 8 : 4); i++) person('nurse', f.id, null);
      person('technician', f.id, null);
    }
    // Remote-site local teams (a surgeon able to convert + anesthetist + bedside assistant)
    for (const f of facilities.filter((x) => x.telesurgery_role === 'remote_site')) {
      person('surgeon', f.id, 'GEN', { level: 'local', canConvert: true });
      if (f.id !== 'F-016') person('anesthetist', f.id, null); // Najran: anesthetist not yet rostered
      person('anesthetist', f.id, null, { onLeave: f.id === 'F-016' });
      person('bedside_assistant', f.id, null);
      person('nurse', f.id, null);
      person('nurse', f.id, null);
      person('technician', f.id, null);
    }
    // Remote privileges: hub surgeons (proctor / independent) for telesurgery-eligible procedures at linked remote sites
    for (const l of links) {
      const rf = facById[l.remote_facility];
      if (rf.telesurgery_role !== 'remote_site') continue;
      for (const s of staff.filter((s) => s.facility === l.console_facility && s.role === 'surgeon' && (s.level === 'proctor' || s.level === 'independent'))) {
        for (const p of procedures.filter((p) => p.specialty === s.specialty && p.telesurgery_eligible)) privilege(s, p.code, rf.id, s.level);
      }
    }
    // Some other staff with leave
    for (const s of staff) if (s !== s1 && s.role !== 'surgeon' && rnd() < 0.06) s.onLeave = true;
    const staffById = Object.fromEntries(staff.map((s) => [s.id, s]));
    // A privilege about to expire (privilege alert)
    const pExp = privileges.find((p) => p.facility === 'F-007' && p.procedure === 'GEN-SLV');
    if (pExp) pExp.expires_day = 18;

    /* ---------- Surgeries (history: 24 months; plan: next 30 days) ---------- */
    const surgeries = [];
    let sxn = 1;
    const caseNo = {}; // surgeon|procedure → count
    const popCities = cities;
    const travelBoost = { JZN: 1.6, NJN: 1.6, TBK: 1.3, NBR: 1.3 };
    function homeCityFor(f, mode) {
      if (mode === 'telesurgery' || rnd() < 0.8) {
        const cs = cities.filter((c) => c.region === f.region);
        return weighted(cs, (c) => c.share).id;
      }
      return weighted(popCities.filter((c) => c.region !== f.region), (c) => c.pop * (travelBoost[c.region] || 1)).id;
    }
    function consoleMinutes(p, n) {
      return Math.round(p.minutes * (1 + 0.6 * Math.exp(-n / 25)) * between(0.9, 1.1));
    }
    function pickCase(f) {
      const sp = pick(f.specialties);
      const procs = procedures.filter((p) => p.specialty === sp);
      const p = weighted(procs, (x) => x.weight * (x.code === 'THX-LOB' ? 1.6 : 1));
      const cands = staff.filter((s) => s.facility === f.id && s.role === 'surgeon' && s.specialty === sp);
      const s = weighted(cands, (x) => x.weight);
      return { p, s };
    }
    function addCase(rec) { rec.id = 'SX-' + String(sxn++).padStart(6, '0'); surgeries.push(rec); return rec; }

    const hubForRemote = {};
    for (const l of links) if (facById[l.remote_facility].telesurgery_role === 'remote_site') hubForRemote[l.remote_facility] = l;

    for (const r of robots) {
      const f = facById[r.facility];
      let budget = 0;
      for (let d = -730; d <= 29; d++) {
        if (!isWorkingDay(d)) continue;
        if (d === 0) continue; // today: handled as live board
        if (f.telesurgery_role === 'remote_site' && d < -300) continue; // national telesurgery program started in 2026
        const future = d > 0;
        const growth = f.telesurgery_role === 'remote_site' ? 1 : 0.86 + 0.14 * ((d + 730) / 760);
        budget += r.utilTarget * growth * 600;
        let used = 0;
        let guard = 0;
        while (guard++ < 14) {
          let p, s, mode = 'onsite_robotic', cf = null;
          if (f.telesurgery_role === 'remote_site') {
            const l = hubForRemote[f.id];
            if (!l) break;
            const hubSurgeons = staff.filter((x) => x.facility === l.console_facility && x.role === 'surgeon' && privileges.some((pv) => pv.staff === x.id && pv.facility === f.id));
            if (!hubSurgeons.length) break;
            s = weighted(hubSurgeons, (x) => x.weight);
            const procs = procedures.filter((pp) => pp.specialty === s.specialty && pp.telesurgery_eligible);
            p = weighted(procs, (x) => x.weight);
            mode = 'telesurgery'; cf = l.console_facility;
          } else {
            ({ p, s } = pickCase(f));
          }
          const key = s.id + '|' + p.code;
          const nCase = (caseNo[key] || 0) + 1;
          const dur = consoleMinutes(p, nCase);
          const slot = dur + 30;
          if (budget < slot) break;
          if (used + slot > 600) continue; // try a shorter case to fill the day
          budget -= slot;
          caseNo[key] = nCase;
          const rec = {
            p: p.code, f: f.id, cf, s: s.id, r: r.id, or: r.or, mode, status: future ? 'planned' : 'completed',
            day: d, start: used, dur, caseNo: nCase, home: homeCityFor(f, mode),
          };
          used += slot;
          if (!future) {
            let rate = p.baseRate;
            if (f.id === STORIES.S3_FACILITY_ID && p.code === STORIES.S3_PROCEDURE) rate = 0.17;
            rec.cd3 = rnd() < rate;
            rec.conv = rnd() < between(0.01, 0.05);
            rec.readmit = rnd() < between(0.03, 0.08);
            rec.los = Math.max(1, Math.round(between(1, 4) + (rec.cd3 ? between(3, 9) : 0)));
            rec.lead = Math.round(mode === 'telesurgery' ? between(8, 24) : between(18, 70) - 12 * ((d + 730) / 730));
            r.procedures_total++;
            if (d > r.last_service_day) r.procedures_since_service++;
          }
          addCase(rec);
        }
        if (budget > 3000) budget = 3000;
      }
    }

    // S5: a surgeon whose licence expires in 21 days with 6 planned cases after that date
    const s5 = staff.find((s) => s.facility === 'F-002' && s.role === 'surgeon' && s.specialty === 'URO' && s.level !== 'proctor');
    s5.licence_expires_day = 21;
    const other = staff.find((s) => s.facility === 'F-002' && s.specialty === 'URO' && s.id !== s5.id);
    const lateAll = surgeries.filter((x) => x.status === 'planned' && x.f === 'F-002' && x.day > 21);
    const lateUro = lateAll.filter((x) => procByCode[x.p].specialty === 'URO');
    const late = [...lateUro, ...lateAll.filter((x) => !lateUro.includes(x))];
    late.forEach((x, i) => {
      if (i < 6) {
        if (procByCode[x.p].specialty !== 'URO') { x.p = 'URO-PN'; x.dur = Math.min(x.dur, procByCode['URO-PN'].minutes); }
        x.s = s5.id;
      } else if (x.s === s5.id) x.s = other.id;
    });
    STORIES.S5_STAFF_ID = s5.id;

    // S2: the idle robot
    STORIES.S2_ROBOT_ID = robotsAt('F-010')[0].id;

    /* ---------- Instruments and consumables ---------- */
    const instruments = [];
    const KINDS = [['Large needle driver', 'ماسك إبر كبير'], ['Monopolar scissors', 'مقص كيّ أحادي القطب'], ['Fenestrated bipolar', 'ملقط كيّ ثنائي القطب'], ['Cadiere forceps', 'ملقط كادير']];
    for (const r of robots) {
      for (const [k, kAr] of KINDS) instruments.push({ id: `${r.id}-${k.split(' ')[0].slice(0, 3).toUpperCase()}`, robot: r.id, kind: k, kind_ar: kAr, max_uses: 10, uses_remaining: ibetween(3, 10) });
    }
    const s4Robot = robotsAt(STORIES.S4_FACILITY_ID).find((r) => surgeries.some((x) => x.r === r.id && x.day === 1));
    instruments.find((i) => i.robot === s4Robot.id).uses_remaining = 1;
    STORIES.S4_ROBOT_ID = s4Robot.id;

    const SKUS = [
      { sku: 'STP-45', name_en: 'Stapler reload 45 mm', name_ar: 'عبوة دباسة جراحية 45 مم', critical: true, use: { GEN: 3, CRS: 4, THX: 4, HPB: 5 } },
      { sku: 'DRP-ARM', name_en: 'Robotic arm drape', name_ar: 'غطاء ذراع الروبوت', critical: true, use: { '*': 4 } },
      { sku: 'TRC-8', name_en: 'Trocar seal 8 mm', name_ar: 'صمام منفذ جراحي (تروكار) 8 مم', critical: false, use: { '*': 3 } },
      { sku: 'CLP-L', name_en: 'Clip applier cartridge', name_ar: 'عبوة مشابك جراحية', critical: false, use: { URO: 2, GYN: 1, CRS: 2 } },
    ];
    const consumables = [];
    for (const f of facilities.filter((x) => robotsAt(x.id).length)) {
      for (const k of SKUS) {
        const planned = surgeries.filter((x) => x.f === f.id && x.status === 'planned' && x.day >= 1 && x.day <= 14);
        const units = planned.reduce((s, x) => s + (k.use[procByCode[x.p].specialty] ?? k.use['*'] ?? 0), 0);
        const daily = units / 14;
        let qty = daily > 0 ? Math.round(daily * between(16, 55)) : ibetween(5, 40);
        if (f.id === STORIES.S4_FACILITY_ID && k.sku === 'STP-45') qty = Math.round(daily * 4);
        consumables.push({ facility: f.id, sku: k.sku, name_en: k.name_en, name_ar: k.name_ar, critical: k.critical, qty_on_hand: qty, reorder_point: Math.ceil(daily * 10), kit_usage: k.use });
      }
    }

    /* ---------- Waitlist ---------- */
    const waitlist = [];
    const wlCounter = {};
    function addWl(home, proc, priority, referredDay, referring) {
      const reg = cityById[home].region;
      wlCounter[reg] = (wlCounter[reg] || 0) + 1;
      const w = { id: `WL-${reg}-${String(wlCounter[reg]).padStart(4, '0')}`, patient: 'P-' + Math.floor(100000 + rnd() * 899999), procedure: proc, priority, referred_day: referredDay, status: 'waiting', home, referring, age_band: pick(['30-39', '40-49', '50-59', '60-69', '70-79']), sex: pick(['F', 'M']) };
      waitlist.push(w);
      return w;
    }
    const s1wl = addWl('JZN-01', 'THX-LOB', 'P2', -18, 'F-027');
    s1wl.age_band = '50-59'; s1wl.sex = 'F';
    const wlBoost = { JZN: 1.5, NJN: 1.5, TBK: 1.5, NBR: 1.5 };
    while (waitlist.length < 650) {
      const c = weighted(cities, (x) => x.pop * (wlBoost[x.region] || 1));
      const p = weighted(procedures, (x) => x.weight);
      const pr = weighted(['P1', 'P2', 'P3', 'P4'], (x) => ({ P1: 1, P2: 3, P3: 4, P4: 2 })[x]);
      const ref = facilities.find((f) => f.city === c.id) || facilities.find((f) => f.region === c.region);
      addWl(c.id, p.code, pr, -ibetween(3, 140), ref.id);
    }

    return {
      seed, NOW, DAY0, regions, regionByCode, cities, cityById, procedures, procByCode, facilities, facById, clusters,
      operating_rooms, robots, links, staff, staffById, privileges, surgeries, instruments, consumables, waitlist,
      stories: { ...STORIES }, specialties: SPECIALTIES, sectors: SECTORS,
    };
  }

  function checksum(db) {
    // FNV-1a over a compact projection of the dataset
    let h = 0x811c9dc5;
    const feed = (s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
    for (const x of db.surgeries) feed(x.id + x.p + x.f + x.s + x.day + x.dur + (x.cd3 ? 1 : 0));
    for (const w of db.waitlist) feed(w.id + w.procedure + w.home);
    for (const f of db.facilities) feed(f.id + f.lat + f.lon);
    return h.toString(16);
  }

  NTCC.data = { generate, checksum, isWorkingDay, dayDate, NOW, DAY0, STORIES };
})(typeof window !== 'undefined' ? window : globalThis);

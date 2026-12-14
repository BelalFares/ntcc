/* NTCC PoC — retrieval corpus. Every document here was written for the PoC: demo, NOT official. */
(function (root) {
  const NTCC = (root.NTCC = root.NTCC || {});
  NTCC.DOCS = [
    {
      id: 'SOP', doc_type: 'sop',
      title_ar: 'إجراء التشغيل القياسي للجراحة الروبوتية عن بعد (تجريبي)', title_en: 'Telesurgery standard operating procedure (demo)',
      sections: [
        { en: 'Preflight', ar: 'الفحص قبل البدء',
          text_ar: 'قبل كل عملية عن بعد يُجرى فحص الجاهزية: زمن الاستجابة للخط الأساسي ≤ 100 مللي ثانية، والتذبذب ≤ 10 مللي ثانية، وفقد الحزم ≤ 0.1٪، ووجود خط احتياطي من مزود مختلف، وروبوت جاهز في موقع المريض، وفريق محلي يضم جراحًا قادرًا على التحويل وطبيب تخدير ومساعدًا بجانب السرير، وموافقة المريض على الجراحة عن بعد، وتجربة اتصال خلال آخر 24 ساعة. أي بند أحمر يعني عدم البدء.',
          text_en: 'Before every remote operation run the readiness check: primary RTT ≤ 100 ms, jitter ≤ 10 ms, packet loss ≤ 0.1%, a backup line from a different provider, a ready robot at the patient site, a local team with a surgeon able to convert, an anesthetist and a bedside assistant, telesurgery consent recorded, and a connectivity rehearsal within 24 hours. Any red item means do not start.' },
        { en: 'Link degradation', ar: 'تدهور الخط',
          text_ar: 'إذا تجاوز زمن الاستجابة 150 مللي ثانية لمدة 3 ثوانٍ متتالية أو تجاوز فقد الحزم 1٪، يعلن المركز حالة "متدهور". يوقف الجراح الحركات الدقيقة، ويؤكد الفريق المحلي جاهزيته، ويتحقق المركز من سلامة الخط الاحتياطي.',
          text_en: 'If RTT exceeds 150 ms for 3 consecutive seconds or packet loss exceeds 1%, the center declares "degraded". The surgeon pauses fine movements, the local team confirms readiness, and the center checks the backup line.' },
        { en: 'Link loss', ar: 'انقطاع الخط الأساسي',
          text_ar: 'عند انقطاع الخط الأساسي أثناء العملية: (1) يُنقل الاتصال إلى الخط الاحتياطي إذا كان سليمًا، ويُعرض ذلك على شاشة المراقبة. (2) يبقى الجراح عن بعد في وضع الإيقاف حتى استقرار الخط الاحتياطي 10 ثوانٍ. (3) إذا تعطل الخطان 5 ثوانٍ أو انقطعت الصورة، يتولى الفريق المحلي العملية فورًا وفق قائمة التحقق المحلية، بما في ذلك التحويل إلى الجراحة بالمنظار أو المفتوحة عند الحاجة. (4) يُوثَّق الحدث في سجل الجلسة.',
          text_en: 'If the primary line is lost during the operation: (1) switch to the backup line if it is healthy, shown on the monitoring screen. (2) The remote surgeon stays paused until the backup is stable for 10 seconds. (3) If both lines fail for 5 seconds or video is lost, the local team takes over at once using the local checklist, including conversion to laparoscopic or open surgery if needed. (4) Record the event in the session log.' },
        { en: 'Local takeover', ar: 'تولي الفريق المحلي',
          text_ar: 'قائمة التحقق المحلية: تثبيت الأذرع الروبوتية، تقييم المريض من طبيب التخدير، تولي الجراح المحلي القرار، إبلاغ مركز القيادة، والتحويل عند الحاجة. لا يرسل مركز القيادة أي أوامر إلى الروبوت أو الشبكة.',
          text_en: 'Local checklist: secure the robotic arms, anesthetist assesses the patient, the local surgeon takes the decision, inform the command center, convert if needed. The command center never sends commands to the robot or the network.' },
        { en: 'Consent', ar: 'الموافقة',
          text_ar: 'تُسجل موافقة خاصة بالجراحة عن بعد تشرح وجود الجراح في موقع آخر، وخطة الطوارئ، ودور الفريق المحلي.',
          text_en: 'Record a telesurgery-specific consent explaining that the surgeon is at another site, the contingency plan, and the role of the local team.' },
      ],
    },
    {
      id: 'CRED', doc_type: 'policy',
      title_ar: 'سياسة منح الامتيازات للجراحة الروبوتية (تجريبي)', title_en: 'Robotic surgery credentialing policy (demo)',
      sections: [
        { en: 'Privilege levels', ar: 'مستويات الامتياز',
          text_ar: 'مستويات الامتياز: متدرب، تحت الإشراف، مستقل، مُشرف. يُشترط للمستوى المستقل إكمال حالات تحت الإشراف ونتيجة محاكاة مقبولة. يحق للمستوى المُشرف الإشراف على المتدربين.',
          text_en: 'Privilege levels: trainee, proctored, independent, proctor. Independent requires completed proctored cases and an acceptable simulator score. Proctors may supervise trainees.' },
        { en: 'Remote privileges', ar: 'امتيازات الجراحة عن بعد',
          text_ar: 'يجب أن يحمل الجراح عن بعد امتيازًا ساريًا لنفس الإجراء في منشأة المريض، إضافة إلى امتيازه في منشأته الأصلية.',
          text_en: 'A remote surgeon must hold a valid privilege for the same procedure at the patient facility, in addition to the home facility privilege.' },
        { en: 'Licence expiry', ar: 'انتهاء الترخيص',
          text_ar: 'لا تُجدول أي عملية لجراح بعد تاريخ انتهاء ترخيصه. يُنبه النظام قبل 60 يومًا ويصبح التنبيه أحمر قبل 30 يومًا.',
          text_en: 'No operation may be scheduled for a surgeon after the licence expiry date. The system warns 60 days ahead and turns red 30 days ahead.' },
      ],
    },
    {
      id: 'REF', doc_type: 'policy',
      title_ar: 'سياسة الإحالة والتوجيه (تجريبي)', title_en: 'Referral and routing policy (demo)',
      sections: [
        { en: 'Routing principles', ar: 'مبادئ التوجيه',
          text_ar: 'يقترح النظام خيارات مرتبة (السفر، الجراحة عن بعد، الخيار المحلي) مع شرح كل عامل. القرار للطبيب المعالج، ولا يُنفَّذ أي توجيه دون قبول بشري.',
          text_en: 'The system proposes ranked options (travel, telesurgery, local) with each factor explained. The treating clinician decides; no routing happens without human acceptance.' },
        { en: 'Patient travel', ar: 'سفر المريض',
          text_ar: 'تُفضَّل الخيارات التي تقلل سفر المريض عندما تكون خبرة الجراح ونتائجه مماثلة. تُحسب المسافات في إثبات المفهوم بخط مستقيم.',
          text_en: 'Prefer options that reduce patient travel when surgeon experience and outcomes are comparable. Distances in the PoC are straight-line.' },
      ],
    },
    {
      id: 'ERR', doc_type: 'manual',
      title_ar: 'دليل رموز أعطال الروبوتات A–C (تجريبي)', title_en: 'Robot error-code manual, Platforms A–C (demo)',
      sections: [
        { en: 'E-101 Arm collision', ar: 'E-101 تصادم الأذرع',
          text_ar: 'تصادم بين ذراعين. يُعاد ضبط وضع الأذرع؛ إذا تكرر 3 مرات في جلسة واحدة يُبلغ الدعم الفني.',
          text_en: 'Two arms collided. Reposition the arms; if it repeats 3 times in one session, contact technical support.' },
        { en: 'E-204 Instrument life', ar: 'E-204 عمر الأداة',
          text_ar: 'الأداة وصلت إلى آخر استخدام مسموح. تُستبدل قبل الحالة التالية.',
          text_en: 'Instrument reached its last allowed use. Replace before the next case.' },
        { en: 'E-310 Video latency', ar: 'E-310 تأخر الصورة',
          text_ar: 'تأخر في نقل الصورة إلى وحدة التحكم. في الجراحة عن بعد يُطبق إجراء تدهور الخط.',
          text_en: 'Video delay to the console. In telesurgery apply the link degradation procedure.' },
      ],
    },
    {
      id: 'HAJJ', doc_type: 'plan',
      title_ar: 'خطة الطوارئ الجراحية في موسم الحج (تجريبي)', title_en: 'Hajj surgical surge plan (demo)',
      sections: [
        { en: 'Surge capacity', ar: 'السعة الإضافية',
          text_ar: 'خلال موسم الحج تُرفع جاهزية مراكز التحكم في الرياض وجدة لتكون في وضع الاستعداد، ويُخصص مشرفون مناوبون للمواقع البعيدة في مكة المكرمة والمدينة المنورة.',
          text_en: 'During Hajj the Riyadh and Jeddah console hubs go on standby and on-call proctors are assigned to remote sites in Makkah and Madinah.' },
      ],
    },
    {
      id: 'PREOP', doc_type: 'checklist',
      title_ar: 'قائمة التحقق قبل العملية (تجريبي)', title_en: 'Preoperative checklist (demo)',
      sections: [
        { en: 'Checklist', ar: 'قائمة التحقق',
          text_ar: 'هوية المريض، الإجراء والموقع، الموافقة، التحاليل، فصيلة الدم، جاهزية الروبوت والأدوات، المستهلكات الحرجة، خطة التحويل.',
          text_en: 'Patient identity, procedure and site, consent, labs, blood group, robot and instrument readiness, critical consumables, conversion plan.' },
      ],
    },
  ];
})(typeof window !== 'undefined' ? window : globalThis);

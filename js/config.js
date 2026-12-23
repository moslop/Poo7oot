/* ==========================================================================
   GHU Student v2 — Configuration & Constants
   جامعة غرداية · S1 / S2 / Annual GPA · 3 Evaluation Types · Mobile-First PWA
   ========================================================================== */

window.GHU = window.GHU || {};

window.GHU.CONFIG = {
  APP_NAME: 'GHU Student',
  APP_SUBTITLE: 'المنصة الأكاديمية · جامعة غرداية',
  UNIVERSITY_NAME: 'جامعة غرداية',
  UNIVERSITY_EN: 'University of Ghardaia',
  LOGO_PATH: 'assets/logo-ghardaia.png',

  AUTHOR_NAME: 'مصطفى ريغي',
  AUTHOR_NAME_EN: 'Mustapha Righi',
  AUTHOR_IG_HANDLE: '@righi_001',
  AUTHOR_IG_URL: 'https://www.instagram.com/righi_001?lqvp=aDBteWdqOGx0MzB1',

  TD_WEIGHT: 0.4,
  EXAM_WEIGHT: 0.6,
  MIN_GRADE: 0,
  MAX_GRADE: 20,
  PASS_THRESHOLD: 10,
  MIN_COEFF: 0.5,
  MAX_COEFF: 20,
  EPSILON: 1e-9,

  EVAL_TYPES: {
    both: {
      key: 'both',
      label: 'محاضرة + أعمال موجهة',
      shortLabel: 'Cours + TD',
      formula: '(TD × 0.4) + (الامتحان × 0.6)',
      usesTd: true,
      usesExam: true,
      requiredSlots: 2,
    },
    cours: {
      key: 'cours',
      label: 'محاضرة فقط',
      shortLabel: 'Cours فقط',
      formula: 'الامتحان × 1',
      usesTd: false,
      usesExam: true,
      requiredSlots: 1,
    },
    td: {
      key: 'td',
      label: 'أعمال موجهة فقط',
      shortLabel: 'TD فقط',
      formula: 'TD × 1',
      usesTd: true,
      usesExam: false,
      requiredSlots: 1,
    },
  },

  SEMESTERS: {
    s1: { key: 's1', label: 'السداسي الأول', shortLabel: 'S1' },
    s2: { key: 's2', label: 'السداسي الثاني', shortLabel: 'S2' },
  },

  STORAGE_KEYS: {
    STATE_V2: 'ghu_student_state_v2',
    LEGACY_MODULES_V1: 'ghu_student_modules_v1',
    LEGACY_PROFILE_V1: 'ghu_student_profile_v1',
    LEGACY_META_V1: 'ghu_student_meta_v1',
  },

  DEFAULT_PROFILE: {
    fullName: '',
    registrationId: '',
    faculty: '',
    specialty: '',
    branch: '',
    level: '',
    academicYear: '2026 / 2027',
  },

  APPRECIATIONS: [
    { min: 16, key: 'excellent', label: 'ممتاز', description: 'أداء أكاديمي استثنائي، حافظ على هذا المستوى المشرّف.' },
    { min: 14, key: 'very-good', label: 'جيد جداً', description: 'مستوى متقدم ومتميز يضعك ضمن أوائل الدفعة.' },
    { min: 12, key: 'good', label: 'جيد', description: 'نتائج مستقرة ومشجعة مع فرصة رائعة للوصول إلى جيد جداً.' },
    { min: 10, key: 'pass', label: 'مقبول', description: 'تم تحقيق عتبة النجاح، ركّز على المقاييس ذات المعامل المرتفع.' },
    { min: 0, key: 'weak', label: 'دون المعدل', description: 'يحتاج إلى خطة مراجعة مركّزة للعودة فوق عتبة 10/20.' },
  ],

  /* Optional Demo Dataset covering S1 & S2 and ALL 3 evaluation types (both, cours, td).
     NEVER loaded automatically — student can load or remove it anytime. */
  DEMO_SEMESTERS: {
    s1: [
      { id: 'demo-s1-1', name: 'الاقتصاد الكلي 1', evalType: 'both', coeff: 3, td: 14.0, exam: 12.5 },
      { id: 'demo-s1-2', name: 'الاقتصاد النقدي 1', evalType: 'both', coeff: 3, td: 9.0, exam: 8.5 },
      { id: 'demo-s1-3', name: 'المحاسبة العامة', evalType: 'both', coeff: 2, td: 15.0, exam: 14.0 },
      { id: 'demo-s1-4', name: 'مدخل إلى القانون', evalType: 'cours', coeff: 2, td: null, exam: 13.5 },
      { id: 'demo-s1-5', name: 'منهجية البحث العلمي', evalType: 'td', coeff: 1, td: 15.5, exam: null },
      { id: 'demo-s1-6', name: 'اللغة الإنجليزية', evalType: 'td', coeff: 1, td: 12.0, exam: null },
    ],
    s2: [
      { id: 'demo-s2-1', name: 'الاقتصاد الكلي 2', evalType: 'both', coeff: 3, td: 15.0, exam: 14.25 },
      { id: 'demo-s2-2', name: 'الاقتصاد النقدي 2', evalType: 'both', coeff: 3, td: 11.5, exam: 10.5 },
      { id: 'demo-s2-3', name: 'المالية العامة', evalType: 'both', coeff: 2, td: 13.5, exam: 12.75 },
      { id: 'demo-s2-4', name: 'تاريخ الوقائع الاقتصادية', evalType: 'cours', coeff: 2, td: null, exam: 11.0 },
      { id: 'demo-s2-5', name: 'الإعلام الآلي', evalType: 'td', coeff: 1, td: 16.0, exam: null },
      { id: 'demo-s2-6', name: 'اللغة الإنجليزية', evalType: 'td', coeff: 1, td: 14.5, exam: null },
    ],
  },

  DEMO_PROFILE: {
    fullName: 'طالب تجريبي (قابل للتعديل)',
    registrationId: '2026-GHU-0142',
    faculty: 'كلية العلوم الاقتصادية والتجارية وعلوم التسيير',
    specialty: 'علوم اقتصادية',
    branch: 'اقتصاد نقدي وبنكي',
    level: 'السنة الثانية ليسانس',
    academicYear: '2026 / 2027',
  },
};

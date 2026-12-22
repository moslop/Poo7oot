/* ==========================================================================
   GHU Student — Configuration & Constants
   جامعة غرداية · المنصة الأكاديمية لحساب المعدل السداسي
   ========================================================================== */

window.GHU = window.GHU || {};

window.GHU.CONFIG = {
  APP_NAME: 'GHU Student',
  APP_SUBTITLE: 'المنصة الأكاديمية · جامعة غرداية',
  UNIVERSITY_NAME: 'جامعة غرداية',
  UNIVERSITY_EN: 'University of Ghardaia',
  LOGO_PATH: 'assets/logo-ghardaia.png',

  TD_WEIGHT: 0.4,
  EXAM_WEIGHT: 0.6,
  MIN_GRADE: 0,
  MAX_GRADE: 20,
  PASS_THRESHOLD: 10,
  MIN_COEFF: 0.5,
  MAX_COEFF: 20,
  EPSILON: 1e-9,

  STORAGE_KEYS: {
    MODULES: 'ghu_student_modules_v1',
    PROFILE: 'ghu_student_profile_v1',
    META: 'ghu_student_meta_v1',
  },

  DEFAULT_PROFILE: {
    fullName: '',
    registrationId: '',
    faculty: '',
    specialty: '',
    level: '',
    semester: 'السداسي الأول',
    academicYear: '2026 / 2027',
  },

  APPRECIATIONS: [
    { min: 16, key: 'excellent', label: 'ممتاز', description: 'أداء أكاديمي استثنائي، حافظ على هذا الزخم المتميز.' },
    { min: 14, key: 'very-good', label: 'جيد جداً', description: 'مستوى مشرّف ومتقدم يضعك ضمن أوائل الدفعة.' },
    { min: 12, key: 'good', label: 'جيد', description: 'نتائج مستقرة ومشجعة مع فرصة كبيرة للوصول إلى جيد جداً.' },
    { min: 10, key: 'pass', label: 'مقبول', description: 'تم تحقيق عتبة النجاح، ركز على تعزيز المقاييس ذات المعامل المرتفع.' },
    { min: 0, key: 'weak', label: 'دون المعدل', description: 'يحتاج إلى خطة مراجعة مركزة للعودة فوق عتبة النجاح 10/20.' },
  ],

  /* Optional demo dataset — NEVER loaded automatically into final results.
     Student can load or remove it anytime with one click. */
  DEMO_MODULES: [
    { id: 'demo-1', name: 'الاقتصاد النقدي', coeff: 3, td: 8.5, exam: 7.75 },
    { id: 'demo-2', name: 'الاقتصاد الكلي', coeff: 3, td: 14.5, exam: 13.0 },
    { id: 'demo-3', name: 'المالية العامة', coeff: 2, td: 13.0, exam: 12.25 },
    { id: 'demo-4', name: 'الإحصاء الوصفي', coeff: 2, td: 11.5, exam: 9.0 },
    { id: 'demo-5', name: 'المحاسبة العامة', coeff: 2, td: 15.5, exam: 15.0 },
    { id: 'demo-6', name: 'منهجية البحث العلمي', coeff: 1, td: 16.0, exam: 14.5 },
    { id: 'demo-7', name: 'اللغة الإنجليزية الاقتصادية', coeff: 1, td: 12.0, exam: null },
  ],

  DEMO_PROFILE: {
    fullName: 'طالب تجريبي (قابل للتعديل)',
    registrationId: '2026-GHU-0142',
    faculty: 'كلية العلوم الاقتصادية والتجارية وعلوم التسيير',
    specialty: 'علوم اقتصادية',
    level: 'السنة الثانية ليسانس',
    semester: 'السداسي الثالث',
    academicYear: '2026 / 2027',
  },
};

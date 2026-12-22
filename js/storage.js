/* ==========================================================================
   GHU Student — LocalStorage Persistence & JSON Import/Export
   ========================================================================== */

window.GHU = window.GHU || {};

(function (GHU) {
  const CFG = GHU.CONFIG;
  const CALC = GHU.CALC;

  function generateId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return 'mod-' + window.crypto.randomUUID().slice(0, 8);
    }
    return 'mod-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function sanitizeModule(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
    if (!name) return null;

    const coeffParsed = CALC.parseNumberField(raw.coeff, {
      min: CFG.MIN_COEFF,
      max: CFG.MAX_COEFF,
      allowEmpty: false,
      label: 'المعامل',
    });
    if (!coeffParsed.valid) return null;

    const tdParsed =
      raw.td === '' || raw.td === null || raw.td === undefined
        ? { valid: true, value: null }
        : CALC.parseNumberField(raw.td, { min: CFG.MIN_GRADE, max: CFG.MAX_GRADE, allowEmpty: true, label: 'TD' });
    const examParsed =
      raw.exam === '' || raw.exam === null || raw.exam === undefined
        ? { valid: true, value: null }
        : CALC.parseNumberField(raw.exam, { min: CFG.MIN_GRADE, max: CFG.MAX_GRADE, allowEmpty: true, label: 'الامتحان' });

    if (!tdParsed.valid || !examParsed.valid) return null;

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 48) : generateId(),
      name,
      coeff: coeffParsed.value,
      td: tdParsed.value,
      exam: examParsed.value,
    };
  }

  function sanitizeProfile(raw) {
    const base = { ...CFG.DEFAULT_PROFILE };
    if (!raw || typeof raw !== 'object') return base;
    Object.keys(base).forEach((k) => {
      if (typeof raw[k] === 'string') {
        base[k] = raw[k].trim().slice(0, 100);
      }
    });
    return base;
  }

  function isStorageAvailable() {
    try {
      const testKey = '__ghu_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return true;
    } catch {
      return false;
    }
  }

  function loadState() {
    if (!isStorageAvailable()) {
      return { modules: [], profile: { ...CFG.DEFAULT_PROFILE }, meta: { isDemo: false, lastSaved: null } };
    }
    try {
      const rawMods = window.localStorage.getItem(CFG.STORAGE_KEYS.MODULES);
      const rawProf = window.localStorage.getItem(CFG.STORAGE_KEYS.PROFILE);
      const rawMeta = window.localStorage.getItem(CFG.STORAGE_KEYS.META);

      let modules = [];
      if (rawMods) {
        const parsed = JSON.parse(rawMods);
        if (Array.isArray(parsed)) {
          modules = parsed.map(sanitizeModule).filter(Boolean);
        }
      }

      const profile = rawProf ? sanitizeProfile(JSON.parse(rawProf)) : { ...CFG.DEFAULT_PROFILE };
      let meta = { isDemo: false, lastSaved: null };
      if (rawMeta) {
        const parsedMeta = JSON.parse(rawMeta);
        if (parsedMeta && typeof parsedMeta === 'object') {
          meta = {
            isDemo: Boolean(parsedMeta.isDemo),
            lastSaved: typeof parsedMeta.lastSaved === 'string' ? parsedMeta.lastSaved : null,
          };
        }
      }

      return { modules, profile, meta };
    } catch {
      return { modules: [], profile: { ...CFG.DEFAULT_PROFILE }, meta: { isDemo: false, lastSaved: null } };
    }
  }

  function saveState({ modules, profile, meta }) {
    if (!isStorageAvailable()) return null;
    try {
      const timestamp = new Date().toISOString();
      const nextMeta = { ...(meta || {}), lastSaved: timestamp };
      window.localStorage.setItem(CFG.STORAGE_KEYS.MODULES, JSON.stringify(modules));
      window.localStorage.setItem(CFG.STORAGE_KEYS.PROFILE, JSON.stringify(profile));
      window.localStorage.setItem(CFG.STORAGE_KEYS.META, JSON.stringify(nextMeta));
      return timestamp;
    } catch {
      return null;
    }
  }

  function clearAll() {
    if (!isStorageAvailable()) return;
    Object.values(CFG.STORAGE_KEYS).forEach((key) => {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage restrictions
      }
    });
  }

  function buildExportPayload(modules, profile) {
    return {
      app: CFG.APP_NAME,
      university: CFG.UNIVERSITY_NAME,
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: sanitizeProfile(profile),
      modules: modules.map(({ id, name, coeff, td, exam }) => ({ id, name, coeff, td, exam })),
    };
  }

  function validateImportJson(jsonText) {
    let data;
    try {
      data = JSON.parse(jsonText);
    } catch {
      return { ok: false, error: 'تعذر قراءة الملف: صيغة JSON غير صحيحة.' };
    }

    // Accept either wrapped export payload or raw array of modules
    let rawModules = null;
    let rawProfile = null;

    if (Array.isArray(data)) {
      rawModules = data;
    } else if (data && typeof data === 'object' && Array.isArray(data.modules)) {
      rawModules = data.modules;
      rawProfile = data.profile || null;
    } else {
      return { ok: false, error: 'بنية الملف غير متوافقة: يجب أن يحتوي على قائمة مقاييس (modules).' };
    }

    if (rawModules.length > 100) {
      return { ok: false, error: 'عدد المقاييس في الملف يتجاوز الحد الأقصى المسموح به (100).' };
    }

    const validModules = [];
    const seenIds = new Set();
    let skipped = 0;

    rawModules.forEach((item) => {
      const clean = sanitizeModule(item);
      if (!clean) {
        skipped += 1;
        return;
      }
      if (seenIds.has(clean.id)) {
        clean.id = generateId();
      }
      seenIds.add(clean.id);
      validModules.push(clean);
    });

    if (rawModules.length > 0 && validModules.length === 0) {
      return { ok: false, error: 'لم يتم العثور على أي مقياس صالح في الملف المستورد.' };
    }

    return {
      ok: true,
      modules: validModules,
      profile: rawProfile ? sanitizeProfile(rawProfile) : null,
      skipped,
    };
  }

  GHU.STORAGE = {
    generateId,
    sanitizeModule,
    sanitizeProfile,
    loadState,
    saveState,
    clearAll,
    buildExportPayload,
    validateImportJson,
  };
})(window.GHU);

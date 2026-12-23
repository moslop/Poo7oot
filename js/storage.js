/* ==========================================================================
   GHU Student v2 — LocalStorage Persistence, Migration & JSON Backup
   ========================================================================== */

window.GHU = window.GHU || {};

(function (GHU) {
  const CFG = GHU.CONFIG;
  const CALC = GHU.CALC;

  function generateId(prefix = 'mod') {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}-${window.crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function sanitizeModule(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
    if (!name) return null;

    const evalType = CALC.normalizeEvalType(raw.evalType);
    const meta = CALC.getEvalMeta(evalType);

    const coeffRes = CALC.parseNumberField(raw.coeff, {
      min: CFG.MIN_COEFF,
      max: CFG.MAX_COEFF,
      allowEmpty: false,
      label: 'المعامل',
    });
    if (!coeffRes.valid) return null;

    let td = null;
    if (meta.usesTd && raw.td !== '' && raw.td !== null && raw.td !== undefined) {
      const tdRes = CALC.parseNumberField(raw.td, { min: CFG.MIN_GRADE, max: CFG.MAX_GRADE, allowEmpty: true });
      if (!tdRes.valid) return null;
      td = tdRes.value;
    }

    let exam = null;
    if (meta.usesExam && raw.exam !== '' && raw.exam !== null && raw.exam !== undefined) {
      const examRes = CALC.parseNumberField(raw.exam, { min: CFG.MIN_GRADE, max: CFG.MAX_GRADE, allowEmpty: true });
      if (!examRes.valid) return null;
      exam = examRes.value;
    }

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 48) : generateId(),
      name,
      evalType,
      coeff: coeffRes.value,
      td,
      exam,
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

  function sanitizeModuleList(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    const seen = new Set();
    arr.slice(0, 100).forEach((item) => {
      const clean = sanitizeModule(item);
      if (!clean) return;
      if (seen.has(clean.id)) clean.id = generateId();
      seen.add(clean.id);
      out.push(clean);
    });
    return out;
  }

  function isStorageAvailable() {
    try {
      const testKey = '__ghu_v2_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return true;
    } catch {
      return false;
    }
  }

  function loadState() {
    const empty = {
      semesters: { s1: [], s2: [] },
      profile: { ...CFG.DEFAULT_PROFILE },
      meta: { isDemo: false, lastSaved: null },
    };

    if (!isStorageAvailable()) return empty;

    try {
      const rawV2 = window.localStorage.getItem(CFG.STORAGE_KEYS.STATE_V2);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (parsed && typeof parsed === 'object') {
          return {
            semesters: {
              s1: sanitizeModuleList(parsed.semesters?.s1),
              s2: sanitizeModuleList(parsed.semesters?.s2),
            },
            profile: sanitizeProfile(parsed.profile),
            meta: {
              isDemo: Boolean(parsed.meta?.isDemo),
              lastSaved: typeof parsed.meta?.lastSaved === 'string' ? parsed.meta.lastSaved : null,
            },
          };
        }
      }

      // Graceful migration from v1 (moves previous modules into S1 with evalType='both')
      const legacyModsRaw = window.localStorage.getItem(CFG.STORAGE_KEYS.LEGACY_MODULES_V1);
      if (legacyModsRaw) {
        const legacyMods = JSON.parse(legacyModsRaw);
        const legacyProfRaw = window.localStorage.getItem(CFG.STORAGE_KEYS.LEGACY_PROFILE_V1);
        const legacyMetaRaw = window.localStorage.getItem(CFG.STORAGE_KEYS.LEGACY_META_V1);
        const legacyProf = legacyProfRaw ? sanitizeProfile(JSON.parse(legacyProfRaw)) : { ...CFG.DEFAULT_PROFILE };
        const legacyMeta = legacyMetaRaw ? JSON.parse(legacyMetaRaw) : {};
        return {
          semesters: {
            s1: sanitizeModuleList(
              Array.isArray(legacyMods) ? legacyMods.map((m) => ({ ...m, evalType: m.evalType || 'both' })) : []
            ),
            s2: [],
          },
          profile: legacyProf,
          meta: {
            isDemo: Boolean(legacyMeta?.isDemo),
            lastSaved: typeof legacyMeta?.lastSaved === 'string' ? legacyMeta.lastSaved : null,
          },
        };
      }
    } catch {
      return empty;
    }

    return empty;
  }

  function saveState({ semesters, profile, meta }) {
    if (!isStorageAvailable()) return null;
    try {
      const timestamp = new Date().toISOString();
      const payload = {
        version: 2,
        semesters: {
          s1: semesters?.s1 || [],
          s2: semesters?.s2 || [],
        },
        profile: sanitizeProfile(profile),
        meta: { isDemo: Boolean(meta?.isDemo), lastSaved: timestamp },
      };
      window.localStorage.setItem(CFG.STORAGE_KEYS.STATE_V2, JSON.stringify(payload));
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
        // Ignore storage errors
      }
    });
  }

  function buildExportPayload(semesters, profile) {
    return {
      app: CFG.APP_NAME,
      university: CFG.UNIVERSITY_NAME,
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      profile: sanitizeProfile(profile),
      semesters: {
        s1: (semesters?.s1 || []).map(({ id, name, evalType, coeff, td, exam }) => ({
          id,
          name,
          evalType,
          coeff,
          td,
          exam,
        })),
        s2: (semesters?.s2 || []).map(({ id, name, evalType, coeff, td, exam }) => ({
          id,
          name,
          evalType,
          coeff,
          td,
          exam,
        })),
      },
    };
  }

  function validateImportJson(jsonText) {
    let data;
    try {
      data = JSON.parse(jsonText);
    } catch {
      return { ok: false, error: 'تعذر قراءة الملف: صيغة JSON غير صحيحة.' };
    }

    // Format v2: { semesters: { s1: [...], s2: [...] }, profile? }
    if (data && typeof data === 'object' && data.semesters && typeof data.semesters === 'object') {
      const s1Raw = Array.isArray(data.semesters.s1) ? data.semesters.s1 : [];
      const s2Raw = Array.isArray(data.semesters.s2) ? data.semesters.s2 : [];
      const s1 = sanitizeModuleList(s1Raw);
      const s2 = sanitizeModuleList(s2Raw);
      if (s1Raw.length + s2Raw.length > 0 && s1.length + s2.length === 0) {
        return { ok: false, error: 'لم يتم العثور على مقاييس صالحة في الملف.' };
      }
      return {
        ok: true,
        semesters: { s1, s2 },
        profile: data.profile ? sanitizeProfile(data.profile) : null,
        totalImported: s1.length + s2.length,
        skipped: (s1Raw.length - s1.length) + (s2Raw.length - s2.length),
      };
    }

    // Legacy v1 compatibility: { modules: [...] } or raw array [...]
    const legacyArr = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray(data.modules)
        ? data.modules
        : null;

    if (legacyArr) {
      const s1 = sanitizeModuleList(legacyArr.map((m) => ({ ...m, evalType: m?.evalType || 'both' })));
      if (legacyArr.length > 0 && s1.length === 0) {
        return { ok: false, error: 'لم يتم العثور على مقاييس صالحة في الملف المستورد.' };
      }
      return {
        ok: true,
        semesters: { s1, s2: [] },
        profile: data?.profile ? sanitizeProfile(data.profile) : null,
        totalImported: s1.length,
        skipped: legacyArr.length - s1.length,
      };
    }

    return { ok: false, error: 'بنية الملف غير متوافقة مع GHU Student.' };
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

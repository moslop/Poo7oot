/* ==========================================================================
   GHU Student v2 — Pure Academic Calculation & Annual Analysis Engine
   Supports:
     - 3 Evaluation Types:
         'cours' -> exam * 1
         'td'    -> td * 1
         'both'  -> (td * 0.4) + (exam * 0.6)
     - Independent Semesters: S1 & S2
     - Strict Annual GPA: (S1 + S2) / 2 ONLY when BOTH S1 and S2 are 100% complete
     - Missing marks are NEVER treated as zero
   ========================================================================== */

window.GHU = window.GHU || {};

(function (GHU) {
  const CFG = GHU.CONFIG;

  function parseNumberField(raw, { min = 0, max = 20, allowEmpty = true, label = 'القيمة' } = {}) {
    if (raw === null || raw === undefined) {
      return allowEmpty
        ? { valid: true, value: null }
        : { valid: false, error: `يرجى إدخال ${label}.` };
    }

    const str = String(raw)
      .trim()
      .replace(/[٠-٩]/g, (d) => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
      .replace(/٫/g, '.')
      .replace(/،/g, '.')
      .replace(/,/g, '.');

    if (str === '') {
      return allowEmpty
        ? { valid: true, value: null }
        : { valid: false, error: `يرجى إدخال ${label}.` };
    }

    if (!/^-?\d+(\.\d+)?$/.test(str)) {
      return { valid: false, error: `${label} يجب أن تكون رقماً صحيحاً أو عشرياً.` };
    }

    const num = Number(str);
    if (!Number.isFinite(num)) {
      return { valid: false, error: `${label} غير صالحة.` };
    }
    if (num < min || num > max) {
      return { valid: false, error: `${label} يجب أن تكون بين ${min} و ${max}.` };
    }
    return { valid: true, value: num };
  }

  function round2(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return null;
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function formatScore(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '--.--';
    return round2(n).toFixed(2);
  }

  function formatCoeff(n) {
    if (!Number.isFinite(n)) return '0';
    return Number.isInteger(n) ? String(n) : String(round2(n));
  }

  function normalizeEvalType(type) {
    if (type === 'cours' || type === 'td' || type === 'both') return type;
    return 'both';
  }

  function getEvalMeta(type) {
    return CFG.EVAL_TYPES[normalizeEvalType(type)];
  }

  function getAppreciation(gpa) {
    if (gpa === null || gpa === undefined || !Number.isFinite(gpa)) {
      return {
        key: 'pending',
        label: 'غير مكتمل',
        description: 'أكمل إدخال العلامات المطلوبة لعرض التقدير العام.',
      };
    }
    const val = gpa + CFG.EPSILON;
    return (
      CFG.APPRECIATIONS.find((band) => val >= band.min) ||
      CFG.APPRECIATIONS[CFG.APPRECIATIONS.length - 1]
    );
  }

  function isValidMark(v) {
    return typeof v === 'number' && Number.isFinite(v) && v >= CFG.MIN_GRADE && v <= CFG.MAX_GRADE;
  }

  function evaluateModule(mod, semesterKey, totalAllCoeffs, completedCoeffs) {
    const evalType = normalizeEvalType(mod.evalType);
    const meta = getEvalMeta(evalType);
    const coeff = typeof mod.coeff === 'number' && Number.isFinite(mod.coeff) && mod.coeff > 0 ? mod.coeff : 1;

    const td = meta.usesTd && isValidMark(mod.td) ? mod.td : null;
    const exam = meta.usesExam && isValidMark(mod.exam) ? mod.exam : null;

    let isComplete = false;
    let rawAverage = null;
    let enteredSlots = 0;

    if (evalType === 'cours') {
      enteredSlots = exam !== null ? 1 : 0;
      if (exam !== null) {
        isComplete = true;
        rawAverage = exam * 1;
      }
    } else if (evalType === 'td') {
      enteredSlots = td !== null ? 1 : 0;
      if (td !== null) {
        isComplete = true;
        rawAverage = td * 1;
      }
    } else {
      enteredSlots = (td !== null ? 1 : 0) + (exam !== null ? 1 : 0);
      if (td !== null && exam !== null) {
        isComplete = true;
        rawAverage = td * CFG.TD_WEIGHT + exam * CFG.EXAM_WEIGHT;
      }
    }

    const average = isComplete ? round2(rawAverage) : null;
    const weightedPoints = isComplete ? rawAverage * coeff : null;

    let status = 'incomplete';
    let statusLabel = 'غير مكتمل';
    if (isComplete) {
      if (rawAverage >= CFG.PASS_THRESHOLD - CFG.EPSILON) {
        status = 'pass';
        statusLabel = 'ناجح';
      } else {
        status = 'fail';
        statusLabel = 'راسب';
      }
    }

    const coeffSharePct = totalAllCoeffs > 0 ? (coeff / totalAllCoeffs) * 100 : 0;
    const completedSharePct = isComplete && completedCoeffs > 0 ? (coeff / completedCoeffs) * 100 : 0;

    return {
      id: mod.id,
      semester: semesterKey,
      name: mod.name,
      evalType,
      evalLabel: meta.label,
      evalShortLabel: meta.shortLabel,
      evalFormula: meta.formula,
      usesTd: meta.usesTd,
      usesExam: meta.usesExam,
      requiredSlots: meta.requiredSlots,
      enteredSlots,
      coeff,
      td,
      exam,
      isComplete,
      rawAverage,
      average,
      weightedPoints,
      weightedDisplay: weightedPoints !== null ? round2(weightedPoints) : null,
      status,
      statusLabel,
      coeffSharePct,
      completedSharePct,
    };
  }

  function requiredExamForTarget(td, target = CFG.PASS_THRESHOLD) {
    if (!isValidMark(td)) return null;
    return (target - td * CFG.TD_WEIGHT) / CFG.EXAM_WEIGHT;
  }

  function analyzeSemester(semesterKey, rawModules) {
    const list = Array.isArray(rawModules) ? rawModules : [];
    const totalModules = list.length;

    const totalCoeff = list.reduce((acc, m) => acc + (Number(m.coeff) > 0 ? Number(m.coeff) : 0), 0);

    // Pre-pass to determine completed coeff
    const completedCoeff = list.reduce((acc, m) => {
      const ev = normalizeEvalType(m.evalType);
      const hasTd = isValidMark(m.td);
      const hasExam = isValidMark(m.exam);
      const complete =
        ev === 'cours' ? hasExam : ev === 'td' ? hasTd : hasTd && hasExam;
      return complete && Number(m.coeff) > 0 ? acc + Number(m.coeff) : acc;
    }, 0);

    const modules = list.map((m) => evaluateModule(m, semesterKey, totalCoeff, completedCoeff));
    const completedModules = modules.filter((m) => m.isComplete);
    const incompleteModules = modules.filter((m) => !m.isComplete);
    const passingModules = completedModules.filter((m) => m.status === 'pass');
    const failingModules = completedModules.filter((m) => m.status === 'fail');

    const totalRequiredSlots = modules.reduce((acc, m) => acc + m.requiredSlots, 0);
    const enteredSlots = modules.reduce((acc, m) => acc + m.enteredSlots, 0);
    const entryProgressPct = totalRequiredSlots > 0 ? Math.round((enteredSlots / totalRequiredSlots) * 100) : 0;

    const weightedSum = completedModules.reduce((acc, m) => acc + m.weightedPoints, 0);
    const rawGpa = completedCoeff > 0 ? weightedSum / completedCoeff : null;
    const gpa = rawGpa !== null ? round2(rawGpa) : null;

    const isEmpty = totalModules === 0;
    const isComplete = totalModules > 0 && completedModules.length === totalModules;
    const isProvisional = completedModules.length > 0 && !isComplete;
    const missingModulesCount = totalModules - completedModules.length;
    const missingSlotsCount = totalRequiredSlots - enteredSlots;

    const usesAnyTd = modules.some((m) => m.usesTd);
    const usesAnyExam = modules.some((m) => m.usesExam);

    const appreciation = getAppreciation(rawGpa);

    const rankedCompleted = [...completedModules].sort((a, b) => {
      if (Math.abs(b.rawAverage - a.rawAverage) > CFG.EPSILON) return b.rawAverage - a.rawAverage;
      return b.coeff - a.coeff;
    });

    const bestModule = rankedCompleted.length > 0 ? rankedCompleted[0] : null;
    const lowestModule = rankedCompleted.length > 0 ? rankedCompleted[rankedCompleted.length - 1] : null;

    let statusState = 'empty'; // 'empty' | 'incomplete' | 'pass' | 'fail'
    if (isComplete) {
      statusState = rawGpa >= CFG.PASS_THRESHOLD - CFG.EPSILON ? 'pass' : 'fail';
    } else if (!isEmpty) {
      statusState = 'incomplete';
    }

    return {
      key: semesterKey,
      label: CFG.SEMESTERS[semesterKey]?.label || semesterKey,
      shortLabel: CFG.SEMESTERS[semesterKey]?.shortLabel || semesterKey.toUpperCase(),
      modules,
      totalModules,
      totalCoeff: round2(totalCoeff) ?? 0,
      completedCoeff: round2(completedCoeff) ?? 0,
      weightedSum: round2(weightedSum) ?? 0,
      completedCount: completedModules.length,
      incompleteCount: incompleteModules.length,
      passingCount: passingModules.length,
      failingCount: failingModules.length,
      totalRequiredSlots,
      enteredSlots,
      missingModulesCount,
      missingSlotsCount,
      entryProgressPct,
      rawGpa,
      gpa,
      isEmpty,
      isComplete,
      isProvisional,
      statusState,
      appreciation,
      bestModule,
      lowestModule,
      passingModules,
      failingModules,
      incompleteModules,
      rankedCompleted,
      usesAnyTd,
      usesAnyExam,
    };
  }

  /* Normalize module name to detect paired subjects across S1 and S2
     e.g., "الاقتصاد الكلي 1" and "الاقتصاد الكلي 2" -> "الاقتصاد الكلي" */
  function normalizeBaseName(name) {
    return String(name || '')
      .trim()
      .toLowerCase()
      .replace(/[٠-٩]/g, (d) => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
      .replace(/\s*(s[12]|[12]|i{1,2}|أول|اول|ثاني|الأول|الثاني)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Full Academic Year Analysis (S1 + S2 + Annual GPA + Comparisons + Tips)
   */
  function analyzeYear(semestersData) {
    const s1 = analyzeSemester('s1', semestersData?.s1 || []);
    const s2 = analyzeSemester('s2', semestersData?.s2 || []);

    const totalModules = s1.totalModules + s2.totalModules;
    const completedCount = s1.completedCount + s2.completedCount;
    const passingCount = s1.passingCount + s2.passingCount;
    const failingCount = s1.failingCount + s2.failingCount;
    const incompleteCount = s1.incompleteCount + s2.incompleteCount;
    const totalRequiredSlots = s1.totalRequiredSlots + s2.totalRequiredSlots;
    const enteredSlots = s1.enteredSlots + s2.enteredSlots;
    const entryProgressPct = totalRequiredSlots > 0 ? Math.round((enteredSlots / totalRequiredSlots) * 100) : 0;

    // STRICT rule: Annual GPA is ONLY calculated when BOTH S1 and S2 are 100% complete!
    const annualReady = s1.isComplete && s2.isComplete;
    const rawAnnualGpa = annualReady ? (s1.gpa + s2.gpa) / 2 : null;
    const annualGpa = rawAnnualGpa !== null ? round2(rawAnnualGpa) : null;

    let annualStatus = 'incomplete'; // 'incomplete' | 'pass' | 'fail'
    let annualStatusLabel = 'غير مكتمل';
    let annualStatusDetail = '';

    if (annualReady) {
      if (rawAnnualGpa >= CFG.PASS_THRESHOLD - CFG.EPSILON) {
        annualStatus = 'pass';
        annualStatusLabel = 'ناجح';
        annualStatusDetail = `حققت معدل النجاح السنوي (${formatScore(annualGpa)}/20) بناءً على معدل السداسي الأول (${formatScore(s1.gpa)}) والثاني (${formatScore(s2.gpa)}).`;
      } else {
        annualStatus = 'fail';
        annualStatusLabel = 'راسب / لديه ديون';
        annualStatusDetail = `المعدل السنوي (${formatScore(annualGpa)}/20) أقل من 10.00/20 بفارق ${formatScore(10 - rawAnnualGpa)} نقطة. راجع المقاييس ذات العلامات المنخفضة والمعاملات المرتفعة.`;
      }
    } else if (s1.isEmpty && s2.isEmpty) {
      annualStatusDetail = 'أضف مقاييس السداسي الأول (S1) والسداسي الثاني (S2) وأكمل علاماتهما لحساب النتيجة السنوية النهائية.';
    } else {
      const reasons = [];
      if (s1.isEmpty) reasons.push('السداسي الأول فارغ');
      else if (!s1.isComplete) reasons.push(`السداسي الأول ينقصه ${s1.missingModulesCount} مقياس غير مكتمل`);
      if (s2.isEmpty) reasons.push('السداسي الثاني فارغ');
      else if (!s2.isComplete) reasons.push(`السداسي الثاني ينقصه ${s2.missingModulesCount} مقياس غير مكتمل`);
      annualStatusDetail = `لا تُعرض نتيجة نهائية قبل اكتمال السداسيين: ${reasons.join(' · ')}.`;
    }

    const annualAppreciation = getAppreciation(rawAnnualGpa);

    // Semester comparison (available when both S1 and S2 have a calculated GPA, clearly labelled)
    const canCompareSemesters = s1.rawGpa !== null && s2.rawGpa !== null;
    const semesterDiff = canCompareSemesters ? round2(s2.gpa - s1.gpa) : null;
    let trend = 'pending'; // 'pending' | 'improved' | 'declined' | 'stable'
    let trendLabel = 'بانتظار علامات السداسيين';
    let bestSemester = null;

    if (canCompareSemesters) {
      if (Math.abs(semesterDiff) < 0.01) {
        trend = 'stable';
        trendLabel = 'أداء مستقر بين السداسيين';
        bestSemester = { key: 'tie', label: 'متعادلان', gpa: s1.gpa };
      } else if (semesterDiff > 0) {
        trend = 'improved';
        trendLabel = `تحسّن بمقدار +${formatScore(semesterDiff)} نقطة`;
        bestSemester = { key: 's2', label: 'السداسي الثاني (S2)', gpa: s2.gpa };
      } else {
        trend = 'declined';
        trendLabel = `انخفض بمقدار ${formatScore(semesterDiff)} نقطة`;
        bestSemester = { key: 's1', label: 'السداسي الأول (S1)', gpa: s1.gpa };
      }
    }

    // Compare matched modules across S1 & S2
    const s2ByBase = new Map();
    s2.modules.filter((m) => m.isComplete).forEach((m) => {
      const base = normalizeBaseName(m.name);
      if (base && !s2ByBase.has(base)) s2ByBase.set(base, m);
    });

    const improvedModules = [];
    const declinedModules = [];
    const stableModules = [];

    s1.modules.filter((m) => m.isComplete).forEach((m1) => {
      const base = normalizeBaseName(m1.name);
      const m2 = s2ByBase.get(base);
      if (!m2) return;
      const diff = round2(m2.average - m1.average);
      const pair = { baseName: base, s1Mod: m1, s2Mod: m2, diff };
      if (diff > 0.01) improvedModules.push(pair);
      else if (diff < -0.01) declinedModules.push(pair);
      else stableModules.push(pair);
    });

    // All modules combined for year-level low scores & high-coeff inspection
    const allModules = [...s1.modules, ...s2.modules];
    const lowScoreModules = allModules
      .filter((m) => m.isComplete && m.rawAverage < CFG.PASS_THRESHOLD - CFG.EPSILON)
      .sort((a, b) => a.rawAverage - b.rawAverage || b.coeff - a.coeff);

    const highCoeffModules = [...allModules]
      .sort((a, b) => b.coeff - a.coeff || (a.rawAverage ?? 99) - (b.rawAverage ?? 99))
      .slice(0, Math.min(6, allModules.length));

    const allCompleted = allModules.filter((m) => m.isComplete);
    const bestOverall = allCompleted.length
      ? [...allCompleted].sort((a, b) => b.rawAverage - a.rawAverage || b.coeff - a.coeff)[0]
      : null;

    const recommendations = buildRecommendations({
      s1,
      s2,
      annualReady,
      annualStatus,
      annualGpa,
      trend,
      semesterDiff,
      lowScoreModules,
      improvedModules,
      declinedModules,
      bestOverall,
      allModules,
    });

    return {
      s1,
      s2,
      totalModules,
      completedCount,
      passingCount,
      failingCount,
      incompleteCount,
      totalRequiredSlots,
      enteredSlots,
      entryProgressPct,
      annualReady,
      rawAnnualGpa,
      annualGpa,
      annualStatus,
      annualStatusLabel,
      annualStatusDetail,
      annualAppreciation,
      canCompareSemesters,
      semesterDiff,
      trend,
      trendLabel,
      bestSemester,
      improvedModules: improvedModules.sort((a, b) => b.diff - a.diff),
      declinedModules: declinedModules.sort((a, b) => a.diff - b.diff),
      stableModules,
      lowScoreModules,
      highCoeffModules,
      bestOverall,
      recommendations,
    };
  }

  function buildRecommendations(ctx) {
    const tips = [];

    if (ctx.allModules.length === 0) {
      return [
        {
          priority: 'info',
          tag: 'بداية سريعة',
          title: 'أضف مقاييس السداسي الأول (S1) والثاني (S2)',
          body: 'عند اختيار نوع التقييم (محاضرة فقط، TD فقط، أو محاضرة + TD) تُعرض الخانات المطلوبة فقط وتُفعّل التحليلات والمعدل السنوي تلقائياً.',
        },
      ];
    }

    // 1. Incomplete semesters alert
    if (!ctx.annualReady) {
      const missingParts = [];
      if (!ctx.s1.isComplete) {
        missingParts.push(
          ctx.s1.isEmpty
            ? 'السداسي الأول (لا يحتوي على مقاييس بعد)'
            : `السداسي الأول (${ctx.s1.missingModulesCount} مقياس غير مكتمل)`
        );
      }
      if (!ctx.s2.isComplete) {
        missingParts.push(
          ctx.s2.isEmpty
            ? 'السداسي الثاني (لا يحتوي على مقاييس بعد)'
            : `السداسي الثاني (${ctx.s2.missingModulesCount} مقياس غير مكتمل)`
        );
      }
      tips.push({
        priority: 'medium',
        tag: 'تنبيه الاكتمال',
        title: 'المعدل السنوي معلّق حتى اكتمال السداسيين',
        body: `أكمل إدخال العلامات الناقصة في: ${missingParts.join(' و')}. لا يُحتسب أي مقياس غير مكتمل كصفر.`,
      });
    }

    // 2. Highest-drag low-score module
    if (ctx.lowScoreModules.length > 0) {
      const topDrag = [...ctx.lowScoreModules].sort(
        (a, b) => (10 - b.rawAverage) * b.coeff - (10 - a.rawAverage) * a.coeff
      )[0];
      const semName = topDrag.semester === 's1' ? 'S1' : 'S2';
      tips.push({
        priority: 'high',
        tag: 'أولوية قصوى',
        title: `ركّز على مقياس «${topDrag.name}» (${semName})`,
        body: `معدله الحالي ${formatScore(topDrag.average)}/20 أقل من 10 بمعامل ${formatCoeff(topDrag.coeff)} (${topDrag.evalShortLabel}). ينقصك ${formatScore(10 - topDrag.rawAverage)} نقطة لتفادي الدين.`,
      });
    }

    // 3. Semester trend insight
    if (ctx.trend === 'improved') {
      tips.push({
        priority: 'positive',
        tag: 'تطوّر إيجابي',
        title: `تحسّن رائع بين S1 وS2 (+${formatScore(ctx.semesterDiff)})`,
        body: `ارتفع معدلك من ${formatScore(ctx.s1.gpa)} في السداسي الأول إلى ${formatScore(ctx.s2.gpa)} في الثاني. واصل نفس أسلوب المراجعة والتنظيم.`,
      });
    } else if (ctx.trend === 'declined') {
      tips.push({
        priority: 'medium',
        tag: 'تراجع ملحوظ',
        title: `تراجع المعدل في S2 مقارنة بـ S1 (${formatScore(ctx.semesterDiff)})`,
        body: `انتقل معدلك من ${formatScore(ctx.s1.gpa)} في S1 إلى ${formatScore(ctx.s2.gpa)} في S2. راجع المقاييس التي انخفضت نتائجها لمعالجة الفجوة مبكراً.`,
      });
    }

    // 4. Incomplete 'both' module with TD entered -> exact exam mark needed
    const tdOnlyBoth = ctx.allModules.find((m) => m.evalType === 'both' && m.td !== null && m.exam === null);
    if (tdOnlyBoth) {
      const req = requiredExamForTarget(tdOnlyBoth.td, CFG.PASS_THRESHOLD);
      const semName = tdOnlyBoth.semester === 's1' ? 'S1' : 'S2';
      const body =
        req <= 0
          ? `علامة TD (${formatScore(tdOnlyBoth.td)}) كافية مبدئياً لضمان 10/20، وأي نقطة إضافية في الامتحان ترفع المعدل.`
          : req > 20
            ? `بعلامة TD (${formatScore(tdOnlyBoth.td)}) تتجاوز العلامة المطلوبة 20/20، استهدف أعلى نتيجة ممكنة لتعويض الفارق.`
            : `لضمان النجاح (10.00/20) في «${tdOnlyBoth.name}» (${semName}) مع TD (${formatScore(tdOnlyBoth.td)})، تحتاج إلى ${formatScore(req)}/20 في الامتحان.`;
      tips.push({
        priority: 'info',
        tag: 'هدف الامتحان',
        title: `علامة الامتحان المطلوبة لـ «${tdOnlyBoth.name}»`,
        body,
      });
    }

    // 5. Strength praise
    if (ctx.bestOverall && ctx.bestOverall.rawAverage >= 13) {
      const semName = ctx.bestOverall.semester === 's1' ? 'S1' : 'S2';
      tips.push({
        priority: 'positive',
        tag: 'نقطة قوة',
        title: `تميّز لافت في «${ctx.bestOverall.name}» (${semName})`,
        body: `حققت أعلى معدل وهو ${formatScore(ctx.bestOverall.average)}/20 بمعامل ${formatCoeff(ctx.bestOverall.coeff)}.`,
      });
    }

    // 6. All passing annual celebration
    if (ctx.annualReady && ctx.annualStatus === 'pass' && ctx.lowScoreModules.length === 0) {
      tips.unshift({
        priority: 'positive',
        tag: 'نتيجة ممتازة',
        title: `نجاح شامل في جميع مقاييس السنة بمعدل ${formatScore(ctx.annualGpa)}/20`,
        body: `أنهيت جميع مقاييس السداسيين S1 وS2 دون أي مقياس راسب وبالتقدير العام «${getAppreciation(ctx.annualGpa).label}».`,
      });
    }

    return tips.slice(0, 6);
  }

  GHU.CALC = {
    parseNumberField,
    round2,
    formatScore,
    formatCoeff,
    normalizeEvalType,
    getEvalMeta,
    getAppreciation,
    evaluateModule,
    requiredExamForTarget,
    analyzeSemester,
    analyzeYear,
  };
})(window.GHU);

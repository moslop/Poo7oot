/* ==========================================================================
   GHU Student — Pure Academic Calculation & Analysis Engine
   ========================================================================== */

window.GHU = window.GHU || {};

(function (GHU) {
  const CFG = GHU.CONFIG;

  /**
   * Parse localized numeric input (supports Arabic comma '،' and French comma ',')
   * Returns:
   *   { valid: true, value: null }           -> empty string
   *   { valid: true, value: number }         -> valid number inside [min, max]
   *   { valid: false, error: string }        -> invalid input
   */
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

  function getAppreciation(gpa) {
    if (gpa === null || gpa === undefined || !Number.isFinite(gpa)) {
      return {
        key: 'pending',
        label: 'قيد الحساب',
        description: 'أدخل علامات TD والامتحان لمقياس واحد على الأقل لعرض التقدير العام.',
      };
    }
    const val = gpa + CFG.EPSILON;
    return (
      CFG.APPRECIATIONS.find((band) => val >= band.min) ||
      CFG.APPRECIATIONS[CFG.APPRECIATIONS.length - 1]
    );
  }

  /**
   * Compute full normalized stats for a single module
   */
  function evaluateModule(mod, totalAllCoeffs, completedCoeffs) {
    const td = typeof mod.td === 'number' && Number.isFinite(mod.td) ? mod.td : null;
    const exam = typeof mod.exam === 'number' && Number.isFinite(mod.exam) ? mod.exam : null;
    const coeff = typeof mod.coeff === 'number' && Number.isFinite(mod.coeff) && mod.coeff > 0 ? mod.coeff : 1;

    const isComplete = td !== null && exam !== null;
    const rawAverage = isComplete ? td * CFG.TD_WEIGHT + exam * CFG.EXAM_WEIGHT : null;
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
        statusLabel = 'يحتاج تحسين';
      }
    }

    const enteredCount = (td !== null ? 1 : 0) + (exam !== null ? 1 : 0);
    const coeffSharePct = totalAllCoeffs > 0 ? (coeff / totalAllCoeffs) * 100 : 0;
    const completedSharePct = isComplete && completedCoeffs > 0 ? (coeff / completedCoeffs) * 100 : 0;

    return {
      id: mod.id,
      name: mod.name,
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
      enteredCount,
      missingField: td === null && exam === null ? 'both' : td === null ? 'td' : exam === null ? 'exam' : null,
      coeffSharePct,
      completedSharePct,
    };
  }

  /**
   * Required Exam score for target average given current TD
   */
  function requiredExamForTarget(td, target = CFG.PASS_THRESHOLD) {
    if (td === null || !Number.isFinite(td)) return null;
    return (target - td * CFG.TD_WEIGHT) / CFG.EXAM_WEIGHT;
  }

  /**
   * Required TD score for target average given current Exam
   */
  function requiredTdForTarget(exam, target = CFG.PASS_THRESHOLD) {
    if (exam === null || !Number.isFinite(exam)) return null;
    return (target - exam * CFG.EXAM_WEIGHT) / CFG.TD_WEIGHT;
  }

  /**
   * Main analysis function returning everything the Dashboard, Charts, Analysis,
   * Recommendations, and PDF Report need.
   */
  function analyzeSemester(rawModules) {
    const modulesList = Array.isArray(rawModules) ? rawModules : [];
    const totalModules = modulesList.length;

    const totalCoeff = modulesList.reduce((acc, m) => acc + (Number(m.coeff) > 0 ? Number(m.coeff) : 0), 0);
    const completedCoeff = modulesList.reduce((acc, m) => {
      const hasTd = typeof m.td === 'number' && Number.isFinite(m.td);
      const hasExam = typeof m.exam === 'number' && Number.isFinite(m.exam);
      return hasTd && hasExam && Number(m.coeff) > 0 ? acc + Number(m.coeff) : acc;
    }, 0);

    const evaluated = modulesList.map((m) => evaluateModule(m, totalCoeff, completedCoeff));
    const completedModules = evaluated.filter((m) => m.isComplete);
    const incompleteModules = evaluated.filter((m) => !m.isComplete);
    const passingModules = completedModules.filter((m) => m.status === 'pass');
    const failingModules = completedModules.filter((m) => m.status === 'fail');

    const totalMarksSlots = totalModules * 2;
    const enteredMarksSlots = evaluated.reduce((acc, m) => acc + m.enteredCount, 0);
    const entryProgressPct = totalMarksSlots > 0 ? Math.round((enteredMarksSlots / totalMarksSlots) * 100) : 0;
    const completionPct = totalModules > 0 ? Math.round((completedModules.length / totalModules) * 100) : 0;

    const weightedSum = completedModules.reduce((acc, m) => acc + m.weightedPoints, 0);
    const rawSemesterGpa = completedCoeff > 0 ? weightedSum / completedCoeff : null;
    const semesterGpa = rawSemesterGpa !== null ? round2(rawSemesterGpa) : null;
    const isProvisional = completedModules.length > 0 && completedModules.length < totalModules;
    const isFinalComplete = totalModules > 0 && completedModules.length === totalModules;

    const appreciation = getAppreciation(rawSemesterGpa);

    // Ranked completed modules from highest average to lowest
    const rankedCompleted = [...completedModules].sort((a, b) => {
      if (Math.abs(b.rawAverage - a.rawAverage) > CFG.EPSILON) return b.rawAverage - a.rawAverage;
      return b.coeff - a.coeff;
    });

    // All ranked (completed first, then incomplete by coefficient desc)
    const rankedAll = [
      ...rankedCompleted,
      ...incompleteModules.sort((a, b) => b.coeff - a.coeff),
    ];

    const bestModule = rankedCompleted.length > 0 ? rankedCompleted[0] : null;
    const weakestModule = rankedCompleted.length > 1 ? rankedCompleted[rankedCompleted.length - 1] : (rankedCompleted.length === 1 && rankedCompleted[0].status === 'fail' ? rankedCompleted[0] : null);
    const lowestModule = rankedCompleted.length > 0 ? rankedCompleted[rankedCompleted.length - 1] : null;

    // High-coefficient / high-impact modules
    const avgCoeff = totalModules > 0 ? totalCoeff / totalModules : 0;
    const highImpactModules = [...evaluated]
      .sort((a, b) => b.coeff - a.coeff || (b.rawAverage ?? -1) - (a.rawAverage ?? -1))
      .filter((m) => m.coeff >= Math.max(avgCoeff, 2) || evaluated.length <= 3)
      .slice(0, Math.min(5, evaluated.length));

    // Gap to pass (if below 10)
    const gapToPass = rawSemesterGpa !== null ? round2(rawSemesterGpa - CFG.PASS_THRESHOLD) : null;

    // Points needed on remaining incomplete modules (if any) to finish semester at >= 10
    let remainingTargetAvg = null;
    const remainingCoeff = Math.max(0, totalCoeff - completedCoeff);
    if (remainingCoeff > 0 && totalModules > 0) {
      const targetTotalPoints = CFG.PASS_THRESHOLD * totalCoeff;
      const neededPoints = targetTotalPoints - weightedSum;
      remainingTargetAvg = neededPoints / remainingCoeff;
    }

    const recommendations = buildRecommendations({
      evaluated,
      completedModules,
      incompleteModules,
      passingModules,
      failingModules,
      rankedCompleted,
      bestModule,
      lowestModule,
      rawSemesterGpa,
      totalCoeff,
      completedCoeff,
      remainingCoeff,
      remainingTargetAvg,
      avgCoeff,
    });

    return {
      modules: evaluated,
      totalModules,
      totalCoeff: round2(totalCoeff) ?? 0,
      completedCoeff: round2(completedCoeff) ?? 0,
      remainingCoeff: round2(remainingCoeff) ?? 0,
      completedCount: completedModules.length,
      incompleteCount: incompleteModules.length,
      passingCount: passingModules.length,
      failingCount: failingModules.length,
      totalMarksSlots,
      enteredMarksSlots,
      entryProgressPct,
      completionPct,
      weightedSum: round2(weightedSum) ?? 0,
      rawSemesterGpa,
      semesterGpa,
      isProvisional,
      isFinalComplete,
      appreciation,
      gapToPass,
      remainingTargetAvg: remainingTargetAvg !== null ? round2(remainingTargetAvg) : null,
      bestModule,
      weakestModule,
      lowestModule,
      passingModules,
      failingModules,
      incompleteModules,
      highImpactModules,
      rankedCompleted,
      rankedAll,
      avgCoeff: round2(avgCoeff) ?? 0,
      recommendations,
    };
  }

  /**
   * Smart rule-based Arabic study recommendations
   */
  function buildRecommendations(ctx) {
    const tips = [];

    if (ctx.evaluated.length === 0) {
      return [
        {
          priority: 'info',
          tag: 'ابدأ الآن',
          title: 'أضف مقاييس السداسي الأول لتفعيل التحليل الذكي',
          body: 'بمجرد إدخال أسماء المقاييس ومعاملاتها وعلامات TD والامتحان، سيقوم النظام بتحديد نقاط قوتك، أضعف المقاييس، وأكثر المواد تأثيراً على معدلك السداسي.',
        },
      ];
    }

    // 1. Critical: Failing modules with high coefficients (biggest GPA drag!)
    const failingSortedByImpact = [...ctx.failingModules].sort((a, b) => {
      const lossA = (CFG.PASS_THRESHOLD - a.rawAverage) * a.coeff;
      const lossB = (CFG.PASS_THRESHOLD - b.rawAverage) * b.coeff;
      return lossB - lossA;
    });

    if (failingSortedByImpact.length > 0) {
      const topDrag = failingSortedByImpact[0];
      const boost2Pts = ctx.completedCoeff > 0 ? (2 * topDrag.coeff) / ctx.completedCoeff : 0;
      const isHighCoeff = topDrag.coeff >= ctx.avgCoeff;
      tips.push({
        priority: 'high',
        tag: isHighCoeff ? 'أولوية قصوى' : 'يحتاج تركيزاً',
        title: `ركّز أكثر على مقياس «${topDrag.name}»`,
        body: isHighCoeff
          ? `نتيجته الحالية (${formatScore(topDrag.average)}/20) أقل من عتبة النجاح، ومعامله مرتفع (${formatCoeff(topDrag.coeff)} — يمثل ${Math.round(topDrag.coeffSharePct)}% من إجمالي المعاملات). رفع معدله بنقطتين فقط يضيف حوالي +${formatScore(boost2Pts)} نقطة إلى معدلك السداسي.`
          : `نتيجته الحالية (${formatScore(topDrag.average)}/20) أقل من 10/20 بفارق ${formatScore(10 - topDrag.rawAverage)} نقطة. مراجعة مركّزة لهذا المقياس ستحمي معدلك وتحسّن توزيع نجاحك.`,
      });
    }

    // 2. Borderline passing opportunity (9.00 - 9.99)
    const borderlineFail = ctx.failingModules
      .filter((m) => m.rawAverage >= 8.5 && m.rawAverage < 10)
      .sort((a, b) => b.rawAverage - a.rawAverage);
    if (borderlineFail.length > 0 && borderlineFail[0].id !== (failingSortedByImpact[0] && failingSortedByImpact[0].id)) {
      const m = borderlineFail[0];
      tips.push({
        priority: 'medium',
        tag: 'فرصة سريعة',
        title: `مقياس «${m.name}» قريب جداً من النجاح`,
        body: `ينقصك فقط ${formatScore(10 - m.rawAverage)} نقطة للوصول إلى معدل 10.00/20 في هذا المقياس. تركيز بسيط في التحضير قد يضمن لك إنقاذه بسهولة.`,
      });
    }

    // 3. Incomplete modules with TD entered -> exact Exam mark needed!
    const tdOnly = ctx.incompleteModules.filter((m) => m.td !== null && m.exam === null);
    if (tdOnly.length > 0) {
      tdOnly.sort((a, b) => b.coeff - a.coeff);
      const targetMod = tdOnly[0];
      const req = requiredExamForTarget(targetMod.td, CFG.PASS_THRESHOLD);
      let advice;
      if (req <= 0) {
        advice = `علامة TD الممتازة (${formatScore(targetMod.td)}) تضمن لك النجاح مبدئياً، وأي تحصيل إضافي في الامتحان سيرفع معدلك السداسي مباشرة (معامل ${formatCoeff(targetMod.coeff)}).`;
      } else if (req > 20) {
        advice = `بعلامة TD (${formatScore(targetMod.td)}) يصعب بلوغ 10.00 منفرداً في الامتحان (${formatScore(req)}/20)، لذا استهدف أعلى علامة ممكنة وحاول تعويض الفارق بمقاييس المعامل المرتفع.`;
      } else {
        advice = `بعلامة TD الحالية (${formatScore(targetMod.td)}/20)، تحتاج إلى ${formatScore(req)}/20 على الأقل في الامتحان لضمان النجاح في هذا المقياس (معامل ${formatCoeff(targetMod.coeff)}).`;
      }
      tips.push({
        priority: 'medium',
        tag: 'تحضير للامتحان',
        title: `هدف الامتحان لمقياس «${targetMod.name}»`,
        body: advice,
      });
    }

    // 4. TD vs Exam imbalance detection
    const imbalanced = ctx.completedModules.find(
      (m) => m.exam !== null && m.td !== null && m.td - m.exam >= 4 && m.exam < 11
    );
    if (imbalanced) {
      tips.push({
        priority: 'medium',
        tag: 'توازن التقييم',
        title: `فجوة بين علامة TD والامتحان في «${imbalanced.name}»`,
        body: `أداؤك في الأعمال الموجهة جيد (${formatScore(imbalanced.td)}) مقارنة بالامتحان (${formatScore(imbalanced.exam)}). بما أن الامتحان يمثل 60% من المعدل، خصص وقتاً أكبر لحل نماذج امتحانات سابقة وضبط إدارة الوقت.`,
      });
    }

    const examStronger = ctx.completedModules.find(
      (m) => m.exam !== null && m.td !== null && m.exam - m.td >= 4 && m.td < 11
    );
    if (examStronger) {
      tips.push({
        priority: 'info',
        tag: 'تحسين مستمر',
        title: `يمكن رفع «${examStronger.name}» عبر الأعمال الموجهة`,
        body: `نتيجة الامتحان جيدة (${formatScore(examStronger.exam)}) بينما TD أقل (${formatScore(examStronger.td)}). الاهتمام بالمشاركة والبحوث في الحصص الموجهة يمنحك نقاطاً أسهل (40% من المعدل).`,
      });
    }

    // 5. Strength reinforcement
    if (ctx.bestModule && ctx.bestModule.rawAverage >= 12) {
      tips.push({
        priority: 'positive',
        tag: 'نقطة قوة',
        title: `تفوّق لافت في «${ctx.bestModule.name}»`,
        body: `حققت أعلى معدل وهو ${formatScore(ctx.bestModule.average)}/20 (معامل ${formatCoeff(ctx.bestModule.coeff)}). حافظ على وتيرة المراجعة نفسها واستفد من طريقة مذاكرتك الناجحة لتطبيقها في بقية المقاييس.`,
      });
    }

    // 6. Remaining modules strategic average (if provisional)
    if (ctx.remainingCoeff > 0 && ctx.completedModules.length > 0 && ctx.remainingTargetAvg !== null) {
      if (ctx.remainingTargetAvg <= 0) {
        tips.push({
          priority: 'positive',
          tag: 'مسار مطمئن',
          title: 'معدلك الحالي يوفّر هامش أمان ممتازاً',
          body: 'بناءً على النقاط المرجحة المكتملة حالياً، لقد قطعت شوطاً مطمئناً نحو النجاح. واصل بنفس الانضباط لرفع تقديرك النهائي.',
        });
      } else if (ctx.remainingTargetAvg <= 20) {
        tips.push({
          priority: 'info',
          tag: 'هدف السداسي',
          title: `المتوسط المطلوب في المقاييس المتبقية: ${formatScore(ctx.remainingTargetAvg)}/20`,
          body: `لإنهاء السداسي بمعدل إجمالي 10.00/20 أو أكثر، يكفي أن تحقق متوسطاً قدره ${formatScore(ctx.remainingTargetAvg)}/20 في المقاييس غير المكتملة المتبقية (مجموع معاملاتها ${formatCoeff(ctx.remainingCoeff)}).`,
        });
      }
    }

    // 7. All passing praise
    if (ctx.completedModules.length > 0 && ctx.failingModules.length === 0 && ctx.incompleteModules.length === 0) {
      tips.unshift({
        priority: 'positive',
        tag: 'إنجاز مكتمل',
        title: `نجاح في جميع المقاييس بمعدل ${formatScore(ctx.rawSemesterGpa)}/20`,
        body: `أكملت جميع مقاييسك (${ctx.completedModules.length}/${ctx.completedModules.length}) وتجاوزت عتبة النجاح في كل واحد منها. تقديرك العام هو «${getAppreciation(ctx.rawSemesterGpa).label}».`,
      });
    }

    return tips.slice(0, 6);
  }

  GHU.CALC = {
    parseNumberField,
    round2,
    formatScore,
    formatCoeff,
    getAppreciation,
    evaluateModule,
    requiredExamForTarget,
    requiredTdForTarget,
    analyzeSemester,
  };
})(window.GHU);

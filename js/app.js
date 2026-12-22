/* ==========================================================================
   GHU Student — Main Application Controller
   Connects DOM, State, LocalStorage, Calculations, Charts, Simulator & PDF
   ========================================================================== */

(function (GHU) {
  'use strict';

  const CFG = GHU.CONFIG;
  const CALC = GHU.CALC;
  const STORAGE = GHU.STORAGE;
  const CHARTS = GHU.CHARTS;

  /* ---------- Application State ---------- */
  const loaded = STORAGE.loadState();
  const state = {
    view: window.location.hash === '#dashboard' ? 'dashboard' : 'landing',
    modules: loaded.modules,
    profile: loaded.profile,
    meta: loaded.meta,
    filter: 'all',
    search: '',
    sort: 'default',
    pendingDeleteId: null,
    inlineErrors: {}, // { [modId]: { td?: string, exam?: string, coeff?: string, name?: string } }
    analysis: null,
  };

  /* ---------- Helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'default') {
    const container = $('#toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast${type !== 'default' ? ' is-' + type : ''}`;
    el.textContent = message;
    container.appendChild(el);
    window.setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(10px)';
      el.style.transition = 'opacity 220ms ease, transform 220ms ease';
      window.setTimeout(() => el.remove(), 240);
    }, 3200);
  }

  function formatTimestamp(iso) {
    if (!iso) return 'الحفظ التلقائي مفعّل';
    try {
      const d = new Date(iso);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `تم الحفظ تلقائياً · ${hh}:${mm}`;
    } catch {
      return 'تم الحفظ تلقائياً';
    }
  }

  function persist() {
    const ts = STORAGE.saveState({
      modules: state.modules,
      profile: state.profile,
      meta: state.meta,
    });
    if (ts) {
      state.meta.lastSaved = ts;
      const el = $('#autosave-text');
      if (el) el.textContent = formatTimestamp(ts);
    }
  }

  function formatGradeInput(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '';
    return Number.isInteger(val) ? String(val) : String(val);
  }

  /* ---------- View Routing (Landing <-> Dashboard) ---------- */
  function setView(viewName, updateHash = true) {
    state.view = viewName === 'dashboard' ? 'dashboard' : 'landing';
    const landingEl = $('#view-landing');
    const dashEl = $('#view-dashboard');
    if (!landingEl || !dashEl) return;

    if (state.view === 'dashboard') {
      landingEl.hidden = true;
      dashEl.hidden = false;
      if (updateHash) window.history.replaceState(null, '', '#dashboard');
      window.scrollTo({ top: 0, behavior: 'auto' });
      // Ensure charts render with correct measured container sizes
      window.requestAnimationFrame(() => {
        CHARTS.updateAll(state.analysis);
        CHARTS.resizeAll();
      });
    } else {
      dashEl.hidden = true;
      landingEl.hidden = false;
      closeSidebar();
      if (updateHash) window.history.replaceState(null, '', '#home');
      window.scrollTo({ top: 0, behavior: 'auto' });
      renderLandingSnapshot();
    }
  }

  function openSidebar() {
    $('#sidebar')?.classList.add('open');
    $('#sidebar-backdrop')?.classList.add('open');
  }

  function closeSidebar() {
    $('#sidebar')?.classList.remove('open');
    $('#sidebar-backdrop')?.classList.remove('open');
  }

  /* ---------- Modals ---------- */
  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    const firstInput = modal.querySelector('input:not([type="hidden"]), select, button[type="submit"]');
    if (firstInput && id !== 'modal-pdf') {
      window.setTimeout(() => firstInput.focus(), 60);
    }
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = true;
    const anyOpen = $$('.modal-overlay').some((m) => !m.hidden);
    if (!anyOpen) document.body.style.overflow = '';
  }

  /* ---------- Render Functions ---------- */
  function recomputeAndRender({ skipTableRebuild = false, skipCharts = false } = {}) {
    state.analysis = CALC.analyzeSemester(state.modules);
    renderProfileHeader();
    renderLandingSnapshot();
    renderDemoBanner();
    renderOverview();
    if (!skipTableRebuild) {
      renderModulesTable();
    } else {
      updateTableDerivedCells();
    }
    if (!skipCharts && state.view === 'dashboard') {
      CHARTS.updateAll(state.analysis);
    }
    renderAnalysisSection();
    renderSimulatorOptions();
    updateSimulatorOutput();

    const countEl = $('#sidebar-module-count');
    if (countEl) countEl.textContent = String(state.analysis.totalModules);
  }

  function renderProfileHeader() {
    const p = state.profile;
    const nameEl = $('#sidebar-student-name');
    const subEl = $('#sidebar-student-sub');
    const avatarEl = $('#sidebar-avatar');
    const dashSub = $('#dash-semester-subtitle');

    const displayName = p.fullName.trim();
    if (nameEl) nameEl.textContent = displayName || 'إعداد ملف الطالب';
    if (subEl) subEl.textContent = p.specialty.trim() || 'أضف تخصصك لتقرير PDF';
    if (avatarEl) avatarEl.textContent = displayName ? displayName.trim().charAt(0) : 'ط';

    const parts = [p.semester || 'السداسي الأول', p.academicYear || '2026 / 2027'];
    if (p.specialty.trim()) parts.unshift(p.specialty.trim());
    if (dashSub) dashSub.textContent = parts.join(' · ');
  }

  function renderLandingSnapshot() {
    const a = state.analysis;
    if (!a) return;
    const valEl = $('#landing-gpa-value');
    const barEl = $('#landing-gpa-bar');
    const pillEl = $('#landing-gpa-pill');
    const noteEl = $('#landing-gpa-note');

    if (a.semesterGpa === null) {
      if (valEl) valEl.textContent = '--.--';
      if (barEl) barEl.style.width = '0%';
      if (pillEl) pillEl.textContent = 'جاهز للإدخال';
      if (noteEl) noteEl.textContent = 'لا تُحتسب العلامات الناقصة كصفر مطلقاً.';
    } else {
      if (valEl) valEl.textContent = CALC.formatScore(a.semesterGpa);
      if (barEl) barEl.style.width = `${Math.min(100, Math.max(0, (a.semesterGpa / 20) * 100))}%`;
      if (pillEl) pillEl.textContent = a.appreciation.label;
      if (noteEl) {
        noteEl.textContent = a.isProvisional
          ? `معدل مؤقت محسوب من ${a.completedCount} من أصل ${a.totalModules} مقاييس.`
          : `محسوب من جميع المقاييس المكتملة (${a.totalModules}/${a.totalModules}).`;
      }
    }
  }

  function renderDemoBanner() {
    const banner = $('#demo-banner');
    const inlineBtn = $('#btn-inline-demo');
    if (banner) {
      banner.hidden = !(state.meta.isDemo && state.modules.length > 0);
    }
    if (inlineBtn) {
      inlineBtn.hidden = state.modules.length > 0;
    }
  }

  function renderOverview() {
    const a = state.analysis;

    // Hero GPA
    const gpaVal = $('#gpa-value');
    const modeBadge = $('#gpa-mode-badge');
    const standingBadge = $('#gpa-standing-badge');
    const descEl = $('#gpa-desc');

    if (gpaVal) gpaVal.textContent = CALC.formatScore(a.semesterGpa);

    if (modeBadge) {
      modeBadge.classList.remove('is-final', 'is-provisional');
      if (a.totalModules === 0) {
        modeBadge.textContent = 'لا توجد مقاييس مضافة بعد';
      } else if (a.completedCount === 0) {
        modeBadge.textContent = 'غير مكتمل — بانتظار علامات TD والامتحان';
      } else if (a.isProvisional) {
        modeBadge.textContent = `معدل مؤقت (${a.completedCount} من ${a.totalModules} مكتملة)`;
        modeBadge.classList.add('is-provisional');
      } else {
        modeBadge.textContent = 'معدل سداسي مكتمل';
        modeBadge.classList.add('is-final');
      }
    }

    if (standingBadge) {
      standingBadge.textContent = a.appreciation.label;
      standingBadge.dataset.standing = a.appreciation.key;
    }

    if (descEl) {
      descEl.textContent = a.appreciation.description;
    }

    // Hero Meta
    $('#hero-completed-coeff').textContent = CALC.formatCoeff(a.completedCoeff);
    $('#hero-total-coeff').textContent = CALC.formatCoeff(a.totalCoeff);
    $('#hero-weighted-sum').textContent = a.completedCount > 0 ? CALC.formatScore(a.weightedSum) : '0.00';

    const gapEl = $('#hero-gap');
    if (gapEl) {
      if (a.gapToPass === null) {
        gapEl.textContent = '--';
      } else {
        const sign = a.gapToPass >= 0 ? '+' : '';
        gapEl.textContent = `${sign}${CALC.formatScore(a.gapToPass)}`;
      }
    }

    // Animated SVG Ring (radius=76 -> circumference = 2 * pi * 76 = 477.522)
    const circ = 2 * Math.PI * 76;
    const ratio = a.rawSemesterGpa !== null ? Math.min(1, Math.max(0, a.rawSemesterGpa / 20)) : 0;
    const ringCircle = $('#gpa-ring-circle');
    if (ringCircle) {
      ringCircle.style.strokeDasharray = String(circ);
      ringCircle.style.strokeDashoffset = String(circ * (1 - ratio));
      ringCircle.classList.remove('is-pass', 'is-fail');
      if (a.rawSemesterGpa !== null) {
        ringCircle.classList.add(a.rawSemesterGpa >= CFG.PASS_THRESHOLD - CFG.EPSILON ? 'is-pass' : 'is-fail');
      }
    }
    const pctEl = $('#gpa-ring-pct');
    if (pctEl) pctEl.textContent = `${Math.round(ratio * 100)}%`;

    // KPI Cards
    $('#kpi-total-modules').textContent = String(a.totalModules);
    $('#kpi-total-coeff').textContent = CALC.formatCoeff(a.totalCoeff);
    $('#kpi-coeff-foot').textContent = `${CALC.formatCoeff(a.completedCoeff)} معامل محتسب حالياً`;
    $('#kpi-completed-modules').textContent = String(a.completedCount);
    $('#kpi-incomplete-foot').textContent = `${a.incompleteCount} مقياس غير مكتمل`;
    $('#kpi-passing-modules').textContent = String(a.passingCount);
    $('#kpi-failing-modules').textContent = String(a.failingCount);
    $('#kpi-appreciation').textContent = a.appreciation.label;
    $('#kpi-appreciation-foot').textContent =
      a.semesterGpa !== null
        ? `على أساس معدل ${CALC.formatScore(a.semesterGpa)} / 20`
        : 'بانتظار إكمال العلامات';

    $('#kpi-progress-pct').textContent = `${a.entryProgressPct}%`;
    $('#kpi-progress-fill').style.width = `${a.entryProgressPct}%`;
    $('#kpi-progress-track').setAttribute('aria-valuenow', String(a.entryProgressPct));
    $('#kpi-progress-foot').textContent = `تم إدخال ${a.enteredMarksSlots} من أصل ${a.totalMarksSlots} علامة (TD وامتحان)`;
  }

  /* ---------- Filtering & Sorting ---------- */
  function getVisibleModules() {
    const list = state.analysis ? [...state.analysis.modules] : [];
    const q = state.search.trim().toLowerCase();

    const filtered = list.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q)) return false;
      if (state.filter === 'complete') return m.isComplete;
      if (state.filter === 'incomplete') return !m.isComplete;
      if (state.filter === 'pass') return m.status === 'pass';
      if (state.filter === 'fail') return m.status === 'fail';
      return true;
    });

    switch (state.sort) {
      case 'avg-desc':
        filtered.sort((a, b) => (b.rawAverage ?? -1) - (a.rawAverage ?? -1));
        break;
      case 'avg-asc':
        filtered.sort((a, b) => (a.rawAverage ?? 99) - (b.rawAverage ?? 99));
        break;
      case 'coeff-desc':
        filtered.sort((a, b) => b.coeff - a.coeff || (b.rawAverage ?? -1) - (a.rawAverage ?? -1));
        break;
      case 'impact-desc':
        filtered.sort((a, b) => (b.weightedPoints ?? -1) - (a.weightedPoints ?? -1));
        break;
      case 'name-asc':
        filtered.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
        break;
      default:
        break;
    }

    return filtered;
  }

  function renderAvgHtml(m) {
    if (!m.isComplete) {
      return `<span class="cell-avg-val is-incomplete">غير مكتمل</span>`;
    }
    const cls = m.status === 'pass' ? 'is-pass' : 'is-fail';
    return `<span class="cell-avg-val ${cls}">${CALC.formatScore(m.average)}</span>`;
  }

  function renderWeightedHtml(m) {
    if (!m.isComplete) {
      return `<div class="cell-weighted-wrap"><strong>--</strong><small>${m.coeffSharePct.toFixed(0)}% من المعاملات</small></div>`;
    }
    return `<div class="cell-weighted-wrap"><strong>${CALC.formatScore(m.weightedDisplay)}</strong><small>${m.completedSharePct.toFixed(1)}% تأثير</small></div>`;
  }

  function renderStatusBadgeHtml(m) {
    const cls = m.status === 'pass' ? 'status-pill-pass' : m.status === 'fail' ? 'status-pill-fail' : 'status-pill-incomplete';
    return `<span class="status-pill ${cls}">${escapeHtml(m.statusLabel)}</span>`;
  }

  function renderModulesTable() {
    const tbody = $('#modules-tbody');
    const mobileList = $('#modules-mobile-list');
    const tableWrap = $('#modules-table-wrapper');
    const toolbar = $('#table-toolbar');
    const emptyEl = $('#modules-empty-state');
    const noMatchEl = $('#modules-no-match');
    const tfoot = $('#modules-tfoot');

    if (!tbody || !mobileList) return;

    const total = state.analysis.totalModules;
    if (total === 0) {
      tbody.innerHTML = '';
      mobileList.innerHTML = '';
      if (tableWrap) tableWrap.hidden = true;
      if (toolbar) toolbar.hidden = true;
      if (tfoot) tfoot.hidden = true;
      if (noMatchEl) noMatchEl.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    if (toolbar) toolbar.hidden = false;

    const visible = getVisibleModules();
    if (visible.length === 0) {
      tbody.innerHTML = '';
      mobileList.innerHTML = '';
      if (tableWrap) tableWrap.hidden = true;
      if (tfoot) tfoot.hidden = true;
      if (noMatchEl) noMatchEl.hidden = false;
      return;
    }

    if (noMatchEl) noMatchEl.hidden = true;
    if (tableWrap) tableWrap.hidden = false;
    if (tfoot) tfoot.hidden = false;

    const editIcon = `<svg viewBox="0 0 24 24" class="icon-xs"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const trashIcon = `<svg viewBox="0 0 24 24" class="icon-xs"><path d="M3 6h18M8 6V4h8v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    tbody.innerHTML = visible
      .map((m, idx) => {
        const errs = state.inlineErrors[m.id] || {};
        return `
          <tr data-mod-id="${escapeHtml(m.id)}">
            <td class="col-index">${idx + 1}</td>
            <td class="col-name">
              <input type="text" class="cell-name-input${errs.name ? ' is-invalid' : ''}" data-field="name" data-id="${escapeHtml(m.id)}" value="${escapeHtml(m.name)}" maxlength="80" aria-label="اسم المقياس" />
              ${errs.name ? `<small class="cell-error-msg">${escapeHtml(errs.name)}</small>` : ''}
            </td>
            <td class="col-coeff">
              <input type="text" inputmode="decimal" class="cell-num-input${errs.coeff ? ' is-invalid' : ''}" data-field="coeff" data-id="${escapeHtml(m.id)}" value="${escapeHtml(formatGradeInput(m.coeff))}" aria-label="معامل ${escapeHtml(m.name)}" />
              ${errs.coeff ? `<small class="cell-error-msg">${escapeHtml(errs.coeff)}</small>` : ''}
            </td>
            <td class="col-grade">
              <input type="text" inputmode="decimal" class="cell-num-input${errs.td ? ' is-invalid' : ''}" data-field="td" data-id="${escapeHtml(m.id)}" value="${escapeHtml(formatGradeInput(m.td))}" placeholder="0 - 20" aria-label="علامة TD لمقياس ${escapeHtml(m.name)}" />
              ${errs.td ? `<small class="cell-error-msg">${escapeHtml(errs.td)}</small>` : ''}
            </td>
            <td class="col-grade">
              <input type="text" inputmode="decimal" class="cell-num-input${errs.exam ? ' is-invalid' : ''}" data-field="exam" data-id="${escapeHtml(m.id)}" value="${escapeHtml(formatGradeInput(m.exam))}" placeholder="0 - 20" aria-label="علامة الامتحان لمقياس ${escapeHtml(m.name)}" />
              ${errs.exam ? `<small class="cell-error-msg">${escapeHtml(errs.exam)}</small>` : ''}
            </td>
            <td class="col-avg" data-cell="avg">${renderAvgHtml(m)}</td>
            <td class="col-weighted" data-cell="weighted">${renderWeightedHtml(m)}</td>
            <td class="col-status" data-cell="status">${renderStatusBadgeHtml(m)}</td>
            <td class="col-actions">
              <div class="row-actions">
                <button type="button" class="row-action-btn" data-action="edit-module" data-id="${escapeHtml(m.id)}" title="تعديل تفاصيل المقياس" aria-label="تعديل ${escapeHtml(m.name)}">${editIcon}</button>
                <button type="button" class="row-action-btn delete" data-action="ask-delete-module" data-id="${escapeHtml(m.id)}" title="حذف المقياس" aria-label="حذف ${escapeHtml(m.name)}">${trashIcon}</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    // Mobile Cards
    mobileList.innerHTML = visible
      .map((m) => {
        const errs = state.inlineErrors[m.id] || {};
        return `
          <article class="mob-module-card" data-mod-id="${escapeHtml(m.id)}">
            <div class="mob-card-head">
              <input type="text" class="cell-name-input${errs.name ? ' is-invalid' : ''}" data-field="name" data-id="${escapeHtml(m.id)}" value="${escapeHtml(m.name)}" maxlength="80" aria-label="اسم المقياس" />
              <div class="row-actions">
                <button type="button" class="row-action-btn" data-action="edit-module" data-id="${escapeHtml(m.id)}" aria-label="تعديل">${editIcon}</button>
                <button type="button" class="row-action-btn delete" data-action="ask-delete-module" data-id="${escapeHtml(m.id)}" aria-label="حذف">${trashIcon}</button>
              </div>
            </div>
            <div class="mob-card-grid">
              <div class="mob-field mob-field-coeff">
                <label>المعامل</label>
                <input type="text" inputmode="decimal" class="cell-num-input${errs.coeff ? ' is-invalid' : ''}" data-field="coeff" data-id="${escapeHtml(m.id)}" value="${escapeHtml(formatGradeInput(m.coeff))}" />
              </div>
              <div class="mob-field">
                <label>TD (40%)</label>
                <input type="text" inputmode="decimal" class="cell-num-input${errs.td ? ' is-invalid' : ''}" data-field="td" data-id="${escapeHtml(m.id)}" value="${escapeHtml(formatGradeInput(m.td))}" placeholder="0 - 20" />
              </div>
              <div class="mob-field">
                <label>الامتحان (60%)</label>
                <input type="text" inputmode="decimal" class="cell-num-input${errs.exam ? ' is-invalid' : ''}" data-field="exam" data-id="${escapeHtml(m.id)}" value="${escapeHtml(formatGradeInput(m.exam))}" placeholder="0 - 20" />
              </div>
            </div>
            <div class="mob-card-foot">
              <div>
                <small style="color:var(--ink-muted);display:block;font-size:0.72rem;">المعدل</small>
                <span data-cell="avg">${renderAvgHtml(m)}</span>
              </div>
              <div data-cell="status">${renderStatusBadgeHtml(m)}</div>
            </div>
          </article>
        `;
      })
      .join('');

    updateTableFooter();
  }

  /* Update only derived cells while user types inline so cursor & focus NEVER jump */
  function updateTableDerivedCells() {
    if (!state.analysis) return;
    const byId = new Map(state.analysis.modules.map((m) => [m.id, m]));

    $$('[data-mod-id]').forEach((row) => {
      const id = row.getAttribute('data-mod-id');
      const m = byId.get(id);
      if (!m) return;

      const avgCell = row.querySelector('[data-cell="avg"]');
      const weightedCell = row.querySelector('[data-cell="weighted"]');
      const statusCell = row.querySelector('[data-cell="status"]');
      if (avgCell) avgCell.innerHTML = renderAvgHtml(m);
      if (weightedCell) weightedCell.innerHTML = renderWeightedHtml(m);
      if (statusCell) statusCell.innerHTML = renderStatusBadgeHtml(m);

      // Sync mirrored input in desktop vs mobile if different
      const activeEl = document.activeElement;
      const errs = state.inlineErrors[id] || {};
      ['name', 'coeff', 'td', 'exam'].forEach((field) => {
        const input = row.querySelector(`[data-field="${field}"]`);
        if (!input) return;
        input.classList.toggle('is-invalid', Boolean(errs[field]));
        if (input !== activeEl) {
          const val = field === 'name' ? m.name : formatGradeInput(m[field]);
          if (input.value !== val) input.value = val;
        }
      });
    });

    updateTableFooter();
  }

  function updateTableFooter() {
    const a = state.analysis;
    $('#tfoot-coeff').textContent = CALC.formatCoeff(a.completedCoeff);
    $('#tfoot-gpa').textContent = CALC.formatScore(a.semesterGpa);
    $('#tfoot-weighted').textContent = a.completedCount > 0 ? CALC.formatScore(a.weightedSum) : '0.00';
    const hint = $('#tfoot-hint');
    if (hint) {
      hint.textContent = a.isProvisional
        ? `معدل مؤقت محسوب من ${a.completedCount} من أصل ${a.totalModules} مقاييس (إجمالي المعاملات: ${CALC.formatCoeff(a.totalCoeff)})`
        : a.isFinalComplete
          ? `جميع المقاييس مكتملة (${a.totalModules}/${a.totalModules})`
          : 'أدخل علامتي TD والامتحان لحساب المعدل';
    }
  }

  /* ---------- Analysis & Smart Recommendations ---------- */
  function renderAnalysisSection() {
    const a = state.analysis;

    // Best Module Spotlight
    const bestBody = $('#spotlight-best-body');
    if (bestBody) {
      if (a.bestModule) {
        const b = a.bestModule;
        bestBody.innerHTML = `
          <h3>${escapeHtml(b.name)}</h3>
          <div class="spotlight-score">${CALC.formatScore(b.average)} <small>/ 20.00</small></div>
          <p>المعامل <strong>${CALC.formatCoeff(b.coeff)}</strong> (${b.coeffSharePct.toFixed(0)}% من إجمالي المعاملات) · الأعمال الموجهة ${CALC.formatScore(b.td)} · الامتحان ${CALC.formatScore(b.exam)}.</p>
        `;
      } else {
        bestBody.innerHTML = `
          <h3>بانتظار النتائج</h3>
          <p>أكمل إدخال علامات مقياس واحد على الأقل لإبراز نقطة قوتك الأساسية.</p>
        `;
      }
    }

    // Weakest Module Spotlight
    const weakBody = $('#spotlight-weak-body');
    if (weakBody) {
      if (a.failingModules.length > 0) {
        // Prioritize weakest weighted gap
        const worst = [...a.failingModules].sort(
          (x, y) => (CFG.PASS_THRESHOLD - y.rawAverage) * y.coeff - (CFG.PASS_THRESHOLD - x.rawAverage) * x.coeff
        )[0];
        weakBody.innerHTML = `
          <h3>${escapeHtml(worst.name)}</h3>
          <div class="spotlight-score">${CALC.formatScore(worst.average)} <small>/ 20.00</small></div>
          <p>ينقصك <strong>${CALC.formatScore(10 - worst.rawAverage)}</strong> نقطة لعتبة النجاح، ومعامله <strong>${CALC.formatCoeff(worst.coeff)}</strong>. منحه أولوية في المراجعة سيحدث أكبر فرق في معدلك.</p>
        `;
      } else if (a.weakestModule && a.completedCount > 1) {
        const w = a.weakestModule;
        weakBody.innerHTML = `
          <h3>${escapeHtml(w.name)}</h3>
          <div class="spotlight-score" style="color:var(--olive-700);">${CALC.formatScore(w.average)} <small>/ 20.00</small></div>
          <p>أنت ناجح في جميع المقاييس المكتملة! يبقى هذا المقياس الأقل نسبياً بينها (معامل ${CALC.formatCoeff(w.coeff)})، ورفعه سيعزز تقديرك العام.</p>
        `;
      } else {
        weakBody.innerHTML = `
          <h3>لا توجد نقاط ضعف مسجلة</h3>
          <p>${a.completedCount === 1 ? 'أكمل إدخال مقياس آخر لإجراء مقارنة واضحة بين مقاييسك.' : 'سيظهر هنا المقياس الذي يحتاج إلى أكبر قدر من التركيز بناءً على معدله ومعامله.'}</p>
        `;
      }
    }

    // 3 Lists
    $('#list-pass-count').textContent = String(a.passingModules.length);
    $('#list-fail-count').textContent = String(a.failingModules.length);
    $('#list-impact-count').textContent = String(a.highImpactModules.length);

    $('#list-passing-modules').innerHTML = a.passingModules.length
      ? [...a.passingModules]
          .sort((x, y) => y.rawAverage - x.rawAverage)
          .map(
            (m) => `
          <li class="mini-module-item">
            <strong>${escapeHtml(m.name)}</strong>
            <span class="mini-module-meta is-pass">${CALC.formatScore(m.average)} / 20</span>
          </li>`
          )
          .join('')
      : `<li class="mini-empty">لا توجد مقاييس ناجحة مكتملة بعد.</li>`;

    $('#list-failing-modules').innerHTML = a.failingModules.length
      ? [...a.failingModules]
          .sort((x, y) => x.rawAverage - y.rawAverage)
          .map(
            (m) => `
          <li class="mini-module-item">
            <strong>${escapeHtml(m.name)}</strong>
            <span class="mini-module-meta is-fail">${CALC.formatScore(m.average)} / 20</span>
          </li>`
          )
          .join('')
      : `<li class="mini-empty">${a.completedCount > 0 ? 'ممتاز! لا توجد مقاييس دون المعدل حالياً.' : 'بانتظار إدخال علامات المقاييس.'}</li>`;

    $('#list-impact-modules').innerHTML = a.highImpactModules.length
      ? a.highImpactModules
          .map(
            (m) => `
          <li class="mini-module-item">
            <strong>${escapeHtml(m.name)}</strong>
            <span class="mini-module-meta is-olive">معامل ${CALC.formatCoeff(m.coeff)} · ${Math.round(m.coeffSharePct)}%</span>
          </li>`
          )
          .join('')
      : `<li class="mini-empty">أضف مقاييسك لعرض المواد الأعلى تأثيراً.</li>`;

    // Ranked Leaderboard
    const rankingEl = $('#ranking-list');
    if (rankingEl) {
      if (!a.rankedAll.length) {
        rankingEl.innerHTML = `<li class="mini-empty">لا توجد مقاييس لترتيبها بعد.</li>`;
      } else {
        rankingEl.innerHTML = a.rankedAll
          .map((m, idx) => {
            const pct = m.isComplete ? Math.min(100, Math.max(0, (m.rawAverage / 20) * 100)) : 0;
            const cls = m.status === 'pass' ? 'is-pass' : m.status === 'fail' ? 'is-fail' : 'is-incomplete';
            return `
              <li class="rank-item">
                <span class="rank-num ${m.isComplete ? 'has-score' : ''}">${idx + 1}</span>
                <div class="rank-body">
                  <div class="rank-title-row">
                    <strong>${escapeHtml(m.name)}</strong>
                    <small>معامل ${CALC.formatCoeff(m.coeff)}</small>
                  </div>
                  <div class="rank-bar-track">
                    <div class="rank-bar-fill ${cls}" style="width:${pct}%"></div>
                  </div>
                </div>
                <span class="rank-score ${cls}">${m.isComplete ? CALC.formatScore(m.average) : 'غير مكتمل'}</span>
              </li>
            `;
          })
          .join('');
      }
    }

    // Smart Recommendations
    const recEl = $('#recommendations-list');
    if (recEl) {
      recEl.innerHTML = a.recommendations
        .map(
          (tip) => `
          <article class="rec-card priority-${escapeHtml(tip.priority)}">
            <span class="rec-tag">${escapeHtml(tip.tag)}</span>
            <h4>${escapeHtml(tip.title)}</h4>
            <p>${escapeHtml(tip.body)}</p>
          </article>
        `
        )
        .join('');
    }
  }

  /* ---------- Target Exam Simulator ---------- */
  function renderSimulatorOptions() {
    const select = $('#sim-module-select');
    if (!select) return;
    const prev = select.value;
    select.innerHTML = `<option value="">إدخال يدوي حر (أو اختر مقياساً)</option>`;
    state.modules.forEach((m) => {
      const opt = document.createElement('option');
      opt.value = m.id;
      const tdTxt = typeof m.td === 'number' ? ` · TD: ${CALC.formatScore(m.td)}` : ' · بدون TD';
      opt.textContent = `${m.name} (معامل ${CALC.formatCoeff(m.coeff)})${tdTxt}`;
      select.appendChild(opt);
    });
    if (prev && state.modules.some((m) => m.id === prev)) {
      select.value = prev;
    }
  }

  function updateSimulatorOutput() {
    const tdInput = $('#sim-td-input');
    const targetRange = $('#sim-target-range');
    const targetDisplay = $('#sim-target-display');
    const valEl = $('#sim-result-value');
    const noteEl = $('#sim-result-note');
    if (!tdInput || !targetRange || !valEl || !noteEl) return;

    const target = Number(targetRange.value);
    if (targetDisplay) targetDisplay.textContent = CALC.formatScore(target);

    const parsed = CALC.parseNumberField(tdInput.value, {
      min: CFG.MIN_GRADE,
      max: CFG.MAX_GRADE,
      allowEmpty: true,
      label: 'علامة TD',
    });

    valEl.classList.remove('is-impossible', 'is-easy');

    if (!parsed.valid) {
      valEl.textContent = '--.--';
      noteEl.textContent = parsed.error;
      return;
    }
    if (parsed.value === null) {
      valEl.textContent = '--.--';
      noteEl.textContent = 'أدخل علامة TD أو اختر مقياساً لعرض العلامة المطلوبة في الامتحان.';
      return;
    }

    const req = CALC.requiredExamForTarget(parsed.value, target);
    if (req <= 0) {
      valEl.textContent = '0.00';
      valEl.classList.add('is-easy');
      noteEl.textContent = `مبارك! علامة TD الحالية (${CALC.formatScore(parsed.value)}) تكفي وحدها لبلوغ ${CALC.formatScore(target)}/20.`;
    } else if (req > 20) {
      valEl.textContent = CALC.formatScore(req);
      valEl.classList.add('is-impossible');
      const maxPossible = parsed.value * CFG.TD_WEIGHT + 20 * CFG.EXAM_WEIGHT;
      noteEl.textContent = `تتجاوز 20/20! أعلى معدل ممكن في هذا المقياس هو ${CALC.formatScore(maxPossible)}/20 (لو حصلت على 20 في الامتحان).`;
    } else {
      valEl.textContent = `${CALC.formatScore(req)} / 20`;
      if (req <= 10) valEl.classList.add('is-easy');
      noteEl.textContent = `لتحقيق معدل ${CALC.formatScore(target)}/20 مع TD (${CALC.formatScore(parsed.value)})، تحتاج إلى ${CALC.formatScore(req)} في الامتحان.`;
    }
  }

  /* ---------- Inline Table Editing Handler ---------- */
  function setInlineErrorDom(input, message) {
    const parent = input.parentElement;
    if (!parent) return;
    let errEl = parent.querySelector('.cell-error-msg');
    if (message) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
      input.title = message;
      if (!errEl) {
        errEl = document.createElement('small');
        errEl.className = 'cell-error-msg';
        parent.appendChild(errEl);
      }
      errEl.textContent = message;
    } else {
      input.classList.remove('is-invalid');
      input.removeAttribute('aria-invalid');
      input.removeAttribute('title');
      if (errEl) errEl.remove();
    }
  }

  function handleInlineInput(e) {
    const input = e.target;
    if (!input.matches('[data-field][data-id]')) return;
    const id = input.getAttribute('data-id');
    const field = input.getAttribute('data-field');
    const mod = state.modules.find((m) => m.id === id);
    if (!mod) return;

    state.inlineErrors[id] = state.inlineErrors[id] || {};

    if (field === 'name') {
      const trimmed = input.value.trim();
      if (!trimmed) {
        state.inlineErrors[id].name = 'الاسم مطلوب';
        setInlineErrorDom(input, 'الاسم مطلوب');
        return;
      }
      delete state.inlineErrors[id].name;
      setInlineErrorDom(input, '');
      mod.name = trimmed.slice(0, 80);
      persist();
      recomputeAndRender({ skipTableRebuild: true });
      return;
    }

    if (field === 'coeff') {
      const res = CALC.parseNumberField(input.value, {
        min: CFG.MIN_COEFF,
        max: CFG.MAX_COEFF,
        allowEmpty: false,
        label: 'المعامل',
      });
      if (!res.valid) {
        state.inlineErrors[id].coeff = res.error;
        setInlineErrorDom(input, res.error);
        return;
      }
      delete state.inlineErrors[id].coeff;
      setInlineErrorDom(input, '');
      mod.coeff = res.value;
      persist();
      recomputeAndRender({ skipTableRebuild: true });
      return;
    }

    if (field === 'td' || field === 'exam') {
      const label = field === 'td' ? 'علامة TD' : 'الامتحان';
      const res = CALC.parseNumberField(input.value, {
        min: CFG.MIN_GRADE,
        max: CFG.MAX_GRADE,
        allowEmpty: true,
        label,
      });
      if (!res.valid) {
        state.inlineErrors[id][field] = res.error;
        setInlineErrorDom(input, res.error);
        return;
      }
      delete state.inlineErrors[id][field];
      setInlineErrorDom(input, '');
      mod[field] = res.value;
      persist();
      recomputeAndRender({ skipTableRebuild: true });
    }
  }

  /* ---------- Add / Edit Module Modal ---------- */
  function openAddModuleModal() {
    $('#modal-module-title').textContent = 'إضافة مقياس جديد';
    $('#modal-module-submit').textContent = 'إضافة المقياس';
    $('#mod-id').value = '';
    $('#mod-name').value = '';
    $('#mod-coeff').value = '1';
    $('#mod-td').value = '';
    $('#mod-exam').value = '';
    clearModalErrors();
    updateModalPreview();
    openModal('modal-module');
  }

  function openEditModuleModal(id) {
    const mod = state.modules.find((m) => m.id === id);
    if (!mod) return;
    $('#modal-module-title').textContent = 'تعديل المقياس';
    $('#modal-module-submit').textContent = 'حفظ التعديلات';
    $('#mod-id').value = mod.id;
    $('#mod-name').value = mod.name;
    $('#mod-coeff').value = formatGradeInput(mod.coeff);
    $('#mod-td').value = formatGradeInput(mod.td);
    $('#mod-exam').value = formatGradeInput(mod.exam);
    clearModalErrors();
    updateModalPreview();
    openModal('modal-module');
  }

  function clearModalErrors() {
    ['name', 'coeff', 'td', 'exam'].forEach((k) => {
      const err = $(`#err-mod-${k}`);
      const inp = $(`#mod-${k}`);
      if (err) err.textContent = '';
      if (inp) inp.classList.remove('is-invalid');
    });
  }

  function updateModalPreview() {
    const td = CALC.parseNumberField($('#mod-td').value, { min: 0, max: 20, allowEmpty: true });
    const exam = CALC.parseNumberField($('#mod-exam').value, { min: 0, max: 20, allowEmpty: true });
    const out = $('#modal-preview-avg');
    if (!out) return;
    if (!td.valid || !exam.valid) {
      out.textContent = 'تحقق من القيم';
      out.style.color = 'var(--fail)';
    } else if (td.value === null || exam.value === null) {
      out.textContent = 'غير مكتمل';
      out.style.color = 'var(--amber)';
    } else {
      const avg = td.value * CFG.TD_WEIGHT + exam.value * CFG.EXAM_WEIGHT;
      out.textContent = `${CALC.formatScore(avg)} / 20`;
      out.style.color = avg >= 10 - CFG.EPSILON ? 'var(--pass)' : 'var(--fail)';
    }
  }

  function handleModuleSubmit(e) {
    e.preventDefault();
    clearModalErrors();

    const id = $('#mod-id').value.trim();
    const nameRaw = $('#mod-name').value.trim();
    const coeffRes = CALC.parseNumberField($('#mod-coeff').value, {
      min: CFG.MIN_COEFF,
      max: CFG.MAX_COEFF,
      allowEmpty: false,
      label: 'المعامل',
    });
    const tdRes = CALC.parseNumberField($('#mod-td').value, {
      min: CFG.MIN_GRADE,
      max: CFG.MAX_GRADE,
      allowEmpty: true,
      label: 'علامة TD',
    });
    const examRes = CALC.parseNumberField($('#mod-exam').value, {
      min: CFG.MIN_GRADE,
      max: CFG.MAX_GRADE,
      allowEmpty: true,
      label: 'علامة الامتحان',
    });

    let hasErr = false;
    if (!nameRaw) {
      $('#err-mod-name').textContent = 'يرجى إدخال اسم المقياس.';
      $('#mod-name').classList.add('is-invalid');
      hasErr = true;
    }
    if (!coeffRes.valid) {
      $('#err-mod-coeff').textContent = coeffRes.error;
      $('#mod-coeff').classList.add('is-invalid');
      hasErr = true;
    }
    if (!tdRes.valid) {
      $('#err-mod-td').textContent = tdRes.error;
      $('#mod-td').classList.add('is-invalid');
      hasErr = true;
    }
    if (!examRes.valid) {
      $('#err-mod-exam').textContent = examRes.error;
      $('#mod-exam').classList.add('is-invalid');
      hasErr = true;
    }
    if (hasErr) return;

    if (id) {
      const existing = state.modules.find((m) => m.id === id);
      if (existing) {
        existing.name = nameRaw.slice(0, 80);
        existing.coeff = coeffRes.value;
        existing.td = tdRes.value;
        existing.exam = examRes.value;
        delete state.inlineErrors[id];
        showToast(`تم تحديث مقياس «${existing.name}».`, 'success');
      }
    } else {
      state.modules.push({
        id: STORAGE.generateId(),
        name: nameRaw.slice(0, 80),
        coeff: coeffRes.value,
        td: tdRes.value,
        exam: examRes.value,
      });
      showToast(`تمت إضافة مقياس «${nameRaw}».`, 'success');
    }

    persist();
    recomputeAndRender();
    closeModal('modal-module');
  }

  /* ---------- Profile Modal ---------- */
  function openProfileModal() {
    const p = state.profile;
    $('#prof-name').value = p.fullName || '';
    $('#prof-reg').value = p.registrationId || '';
    $('#prof-faculty').value = p.faculty || '';
    $('#prof-specialty').value = p.specialty || '';
    $('#prof-level').value = p.level || '';
    $('#prof-semester').value = p.semester || 'السداسي الأول';
    $('#prof-year').value = p.academicYear || '2026 / 2027';
    openModal('modal-profile');
  }

  function handleProfileSubmit(e) {
    e.preventDefault();
    state.profile = STORAGE.sanitizeProfile({
      fullName: $('#prof-name').value,
      registrationId: $('#prof-reg').value,
      faculty: $('#prof-faculty').value,
      specialty: $('#prof-specialty').value,
      level: $('#prof-level').value,
      semester: $('#prof-semester').value,
      academicYear: $('#prof-year').value,
    });
    persist();
    renderProfileHeader();
    closeModal('modal-profile');
    showToast('تم حفظ معلومات الطالب بنجاح.', 'success');
  }

  /* ---------- PDF Report Builder ---------- */
  function buildPdfReportHtml() {
    const a = state.analysis;
    const p = state.profile;
    const today = new Date().toLocaleDateString('ar-DZ', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const rowsHtml = a.modules.length
      ? a.modules
          .map((m, idx) => {
            const stCls = m.status === 'pass' ? 'pdf-status-pass' : m.status === 'fail' ? 'pdf-status-fail' : 'pdf-status-inc';
            return `
              <tr>
                <td>${idx + 1}</td>
                <td class="name-cell">${escapeHtml(m.name)}</td>
                <td>${CALC.formatCoeff(m.coeff)}</td>
                <td>${m.td !== null ? CALC.formatScore(m.td) : '—'}</td>
                <td>${m.exam !== null ? CALC.formatScore(m.exam) : '—'}</td>
                <td><strong>${m.isComplete ? CALC.formatScore(m.average) : 'غير مكتمل'}</strong></td>
                <td>${m.isComplete ? CALC.formatScore(m.weightedDisplay) : '—'}</td>
                <td class="${stCls}">${escapeHtml(m.statusLabel)}</td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="8" style="padding:18px;color:#7C8279;">لا توجد مقاييس مسجّلة حالياً.</td></tr>`;

    const tipsHtml = a.recommendations
      .slice(0, 4)
      .map((t) => `<li><strong>${escapeHtml(t.title)}:</strong> ${escapeHtml(t.body)}</li>`)
      .join('');

    return `
      <div class="pdf-header">
        <div class="pdf-header-brand">
          <div class="pdf-logo-box">
            <img src="${CFG.LOGO_PATH}" alt="شعار جامعة غرداية" />
          </div>
          <div>
            <h2 class="pdf-uni-title">جامعة غرداية</h2>
            <div class="pdf-uni-sub">GHU Student · تقرير المعدل السداسي وتحليل الأداء</div>
          </div>
        </div>
        <div class="pdf-doc-meta">
          <strong>${escapeHtml(p.semester || 'السداسي الأول')}</strong>
          <div>السنة الجامعية: ${escapeHtml(p.academicYear || '2026 / 2027')}</div>
          <div>تاريخ الإصدار: ${escapeHtml(today)}</div>
        </div>
      </div>

      <div class="pdf-profile-grid">
        <div><span>الاسم واللقب</span><strong>${escapeHtml(p.fullName || 'غير محدد')}</strong></div>
        <div><span>رقم التسجيل</span><strong>${escapeHtml(p.registrationId || '—')}</strong></div>
        <div><span>التخصص</span><strong>${escapeHtml(p.specialty || '—')}</strong></div>
        <div><span>الكلية</span><strong>${escapeHtml(p.faculty || '—')}</strong></div>
        <div><span>المستوى / الطور</span><strong>${escapeHtml(p.level || '—')}</strong></div>
        <div><span>نوع الحساب</span><strong>${a.isFinalComplete ? 'معدل نهائي مكتمل' : a.isProvisional ? 'معدل مؤقت (جزئي)' : 'قيد الإدخال'}</strong></div>
      </div>

      <div class="pdf-summary-strip">
        <div class="pdf-kpi pdf-kpi-main">
          <span>المعدل السداسي</span>
          <strong>${CALC.formatScore(a.semesterGpa)} / 20</strong>
        </div>
        <div class="pdf-kpi">
          <span>التقدير العام</span>
          <strong>${escapeHtml(a.appreciation.label)}</strong>
        </div>
        <div class="pdf-kpi">
          <span>المقاييس المكتملة</span>
          <strong>${a.completedCount} / ${a.totalModules}</strong>
        </div>
        <div class="pdf-kpi">
          <span>الناجحة / الراسبة</span>
          <strong>${a.passingCount} / ${a.failingCount}</strong>
        </div>
        <div class="pdf-kpi">
          <span>المعاملات المحتسبة</span>
          <strong>${CALC.formatCoeff(a.completedCoeff)} / ${CALC.formatCoeff(a.totalCoeff)}</strong>
        </div>
      </div>

      <table class="pdf-table">
        <thead>
          <tr>
            <th>#</th>
            <th>اسم المقياس</th>
            <th>المعامل</th>
            <th>TD (40%)</th>
            <th>الامتحان (60%)</th>
            <th>المعدل</th>
            <th>النقاط المرجحة</th>
            <th>الحالة</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        ${
          a.completedCount > 0
            ? `<tfoot>
                <tr>
                  <td colspan="2">المجموع / المعدل السداسي</td>
                  <td>${CALC.formatCoeff(a.completedCoeff)}</td>
                  <td colspan="2">معدل المقياس = (TD × 0.4) + (الامتحان × 0.6)</td>
                  <td>${CALC.formatScore(a.semesterGpa)}</td>
                  <td>${CALC.formatScore(a.weightedSum)}</td>
                  <td>${escapeHtml(a.appreciation.label)}</td>
                </tr>
              </tfoot>`
            : ''
        }
      </table>

      <div class="pdf-analysis-box">
        <h4>ملخص التحليل والتوصيات الدراسية</h4>
        <p>
          ${a.bestModule ? `<strong>أفضل مقياس:</strong> ${escapeHtml(a.bestModule.name)} (${CALC.formatScore(a.bestModule.average)}/20)` : 'لا توجد نتائج مكتملة لتحديد أفضل مقياس بعد.'}
          ${a.failingModules.length > 0 ? ` · <strong>مقاييس تحتاج تحسين:</strong> ${a.failingModules.map((m) => escapeHtml(m.name)).join('، ')}` : ''}
        </p>
        ${tipsHtml ? `<ul>${tipsHtml}</ul>` : ''}
      </div>

      <div class="pdf-footer">
        <span>تم إنشاء هذا التقرير بواسطة منصة GHU Student — جامعة غرداية</span>
        <span>© 2026 كل الحقوق محفوظة لدى مصطفى ريغي (Mustapha Righi · @righi_001)</span>
      </div>
    `;
  }

  function openPdfModal() {
    const html = buildPdfReportHtml();
    $('#pdf-preview-container').innerHTML = html;
    $('#print-root').innerHTML = html;
    openModal('modal-pdf');
  }

  function triggerPrintPdf() {
    $('#print-root').innerHTML = buildPdfReportHtml();
    window.print();
  }

  /* ---------- JSON Export / Import ---------- */
  function exportJson() {
    const payload = STORAGE.buildExportPayload(state.modules, state.profile);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const datePart = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `ghu-student-backup-${datePart}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('تم تصدير النسخة الاحتياطية (JSON) بنجاح.', 'success');
  }

  function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 1024 * 1024 * 2) {
      showToast('حجم الملف كبير جداً (الحد الأقصى 2MB).', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = STORAGE.validateImportJson(String(reader.result || ''));
      if (!result.ok) {
        showToast(result.error, 'error');
        return;
      }
      state.modules = result.modules;
      if (result.profile) state.profile = result.profile;
      state.meta.isDemo = false;
      state.inlineErrors = {};
      persist();
      recomputeAndRender();
      const extra = result.skipped > 0 ? ` (تم تجاهل ${result.skipped} عنصر غير صالح)` : '';
      showToast(`تم استيراد ${result.modules.length} مقياس بنجاح${extra}.`, 'success');
    };
    reader.onerror = () => showToast('تعذر قراءة الملف المحدد.', 'error');
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- Demo Data & Reset ---------- */
  function loadDemoData(enterDashboard = false) {
    state.modules = CFG.DEMO_MODULES.map((m) => ({ ...m }));
    if (!state.profile.fullName.trim()) {
      state.profile = { ...CFG.DEMO_PROFILE };
    }
    state.meta.isDemo = true;
    state.inlineErrors = {};
    persist();
    recomputeAndRender();
    if (enterDashboard) {
      setView('dashboard');
    }
    showToast('تم تحميل البيانات التجريبية الاختيارية — يمكنك حذفها في أي وقت.', 'warning');
  }

  function clearDemoData() {
    state.modules = [];
    if (state.profile.fullName === CFG.DEMO_PROFILE.fullName) {
      state.profile = { ...CFG.DEFAULT_PROFILE };
    }
    state.meta.isDemo = false;
    state.inlineErrors = {};
    persist();
    recomputeAndRender();
    showToast('تم حذف البيانات التجريبية. يمكنك الآن إضافة مقاييسك الخاصة.', 'success');
  }

  function confirmResetAll() {
    state.modules = [];
    state.profile = { ...CFG.DEFAULT_PROFILE };
    state.meta = { isDemo: false, lastSaved: null };
    state.inlineErrors = {};
    state.filter = 'all';
    state.search = '';
    state.sort = 'default';
    $('#search-modules').value = '';
    $('#sort-modules').value = 'default';
    $$('.filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
    STORAGE.clearAll();
    recomputeAndRender();
    $('#autosave-text').textContent = 'الحفظ التلقائي مفعّل';
    closeModal('modal-reset');
    showToast('تمت إعادة ضبط جميع البيانات بنجاح.', 'success');
  }

  /* ---------- Scroll Spy for Sidebar & Mobile Bottom Nav ---------- */
  function initScrollSpy() {
    const sections = $$('.dash-section[id]');
    const links = $$('.sidebar-link[data-section], .mobile-tab-link[data-section]');
    if (!sections.length || !links.length || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (state.view !== 'dashboard') return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (!visible.length) return;
        const activeId = visible[0].target.id;
        links.forEach((link) => {
          link.classList.toggle('active', link.dataset.section === activeId);
        });
      },
      { rootMargin: '-22% 0px -58% 0px', threshold: [0.08, 0.25, 0.55] }
    );

    sections.forEach((sec) => observer.observe(sec));
  }

  /* ---------- Event Delegation ---------- */
  function bindEvents() {
    document.addEventListener('click', (e) => {
      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) {
        // Sidebar nav smooth close on mobile
        const sideLink = e.target.closest('.sidebar-link');
        if (sideLink) {
          closeSidebar();
        }
        return;
      }

      const action = actionEl.dataset.action;
      switch (action) {
        case 'open-dashboard':
          setView('dashboard');
          break;
        case 'go-home':
          e.preventDefault();
          setView('landing');
          break;
        case 'load-demo-and-enter':
          loadDemoData(true);
          break;
        case 'load-demo':
          loadDemoData(false);
          break;
        case 'keep-demo-as-own':
          state.meta.isDemo = false;
          persist();
          renderDemoBanner();
          showToast('تم اعتماد المقاييس كبياناتك الخاصة.', 'success');
          break;
        case 'clear-demo':
          clearDemoData();
          break;
        case 'open-sidebar':
          openSidebar();
          break;
        case 'close-sidebar':
          closeSidebar();
          break;
        case 'open-add-module':
          closeSidebar();
          openAddModuleModal();
          break;
        case 'edit-module':
          openEditModuleModal(actionEl.dataset.id);
          break;
        case 'ask-delete-module': {
          const id = actionEl.dataset.id;
          const mod = state.modules.find((m) => m.id === id);
          if (!mod) return;
          state.pendingDeleteId = id;
          $('#delete-mod-name-label').textContent = `«${mod.name}»`;
          openModal('modal-delete-mod');
          break;
        }
        case 'confirm-delete-mod': {
          if (state.pendingDeleteId) {
            const idx = state.modules.findIndex((m) => m.id === state.pendingDeleteId);
            if (idx !== -1) {
              const removed = state.modules.splice(idx, 1)[0];
              delete state.inlineErrors[removed.id];
              persist();
              recomputeAndRender();
              showToast(`تم حذف مقياس «${removed.name}».`, 'success');
            }
            state.pendingDeleteId = null;
          }
          closeModal('modal-delete-mod');
          break;
        }
        case 'open-profile-modal':
          closeSidebar();
          openProfileModal();
          break;
        case 'open-pdf-modal':
          openPdfModal();
          break;
        case 'print-pdf':
          triggerPrintPdf();
          break;
        case 'export-json':
          exportJson();
          break;
        case 'trigger-import':
          $('#import-json-input')?.click();
          break;
        case 'open-reset-modal':
          openModal('modal-reset');
          break;
        case 'confirm-reset':
          confirmResetAll();
          break;
        case 'close-modal':
          closeModal(actionEl.dataset.target);
          break;
        case 'reset-filters':
          state.filter = 'all';
          state.search = '';
          state.sort = 'default';
          $('#search-modules').value = '';
          $('#sort-modules').value = 'default';
          $$('.filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.filter === 'all'));
          renderModulesTable();
          break;
        default:
          break;
      }
    });

    // Click outside modal card closes modal
    $$('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });

    // Escape closes active modal or sidebar
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const openModalEl = $$('.modal-overlay').find((m) => !m.hidden);
      if (openModalEl) {
        closeModal(openModalEl.id);
      } else {
        closeSidebar();
      }
    });

    // Inline editing (live!)
    $('#modules-tbody')?.addEventListener('input', handleInlineInput);
    $('#modules-mobile-list')?.addEventListener('input', handleInlineInput);

    // Search / Filter / Sort
    $('#search-modules')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      renderModulesTable();
    });

    $('#sort-modules')?.addEventListener('change', (e) => {
      state.sort = e.target.value;
      renderModulesTable();
    });

    $$('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = btn.dataset.filter || 'all';
        $$('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
        renderModulesTable();
      });
    });

    // Chart 4 toggle (Coefficients % vs Weighted Points)
    $$('.seg-btn[data-impact-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.impactMode;
        $$('.seg-btn[data-impact-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        CHARTS.setImpactMode(mode, state.analysis);
      });
    });

    // Module form submit & live preview
    $('#form-module')?.addEventListener('submit', handleModuleSubmit);
    $('#mod-td')?.addEventListener('input', updateModalPreview);
    $('#mod-exam')?.addEventListener('input', updateModalPreview);

    // Profile form
    $('#form-profile')?.addEventListener('submit', handleProfileSubmit);

    // JSON import
    $('#import-json-input')?.addEventListener('change', handleImportFile);

    // Target Exam Simulator
    $('#sim-module-select')?.addEventListener('change', (e) => {
      const id = e.target.value;
      const mod = state.modules.find((m) => m.id === id);
      if (mod && typeof mod.td === 'number') {
        $('#sim-td-input').value = formatGradeInput(mod.td);
      }
      updateSimulatorOutput();
    });
    $('#sim-td-input')?.addEventListener('input', updateSimulatorOutput);
    $('#sim-target-range')?.addEventListener('input', updateSimulatorOutput);
    $$('.quick-target-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const range = $('#sim-target-range');
        if (range) range.value = btn.dataset.target;
        updateSimulatorOutput();
      });
    });

    // Update print container even if user hits Ctrl+P directly
    window.addEventListener('beforeprint', () => {
      const printRoot = $('#print-root');
      if (printRoot) printRoot.innerHTML = buildPdfReportHtml();
    });

    // Browser back/forward hash handling
    window.addEventListener('hashchange', () => {
      const next = window.location.hash === '#dashboard' ? 'dashboard' : 'landing';
      if (next !== state.view) setView(next, false);
    });

    // Resize / orientation change keeps Chart.js canvases crisp across phone & desktop
    let resizeTimer = null;
    const handleViewportResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (state.view === 'dashboard') {
          CHARTS.resizeAll();
        }
      }, 150);
    };
    window.addEventListener('resize', handleViewportResize, { passive: true });
    window.addEventListener('orientationchange', handleViewportResize, { passive: true });
  }

  /* ---------- Initialize ---------- */
  function init() {
    if (state.meta.lastSaved) {
      const el = $('#autosave-text');
      if (el) el.textContent = formatTimestamp(state.meta.lastSaved);
    }
    bindEvents();
    recomputeAndRender({ skipCharts: true });
    setView(state.view, false);
    initScrollSpy();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window.GHU);

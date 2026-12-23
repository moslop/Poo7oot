/* ==========================================================================
   GHU Student v2 — Mobile-First Application Controller
   6 Ordered Pages: dashboard, s1, s2, annual, analysis, settings
   3 Eval Types: cours (Exam*1), td (TD*1), both (TD*0.4 + Exam*0.6)
   PWA Service Worker + Install Prompt + Annual PDF Transcript
   ========================================================================== */

(function (GHU) {
  'use strict';

  const CFG = GHU.CONFIG;
  const CALC = GHU.CALC;
  const STORAGE = GHU.STORAGE;
  const CHARTS = GHU.CHARTS;

  const PAGE_TITLES = {
    dashboard: 'الرئيسية',
    s1: 'السداسي الأول S1',
    s2: 'السداسي الثاني S2',
    annual: 'المعدل السنوي',
    analysis: 'تحليل الأداء الدراسي',
    settings: 'الإعدادات',
  };

  const loaded = STORAGE.loadState();
  const validPages = Object.keys(PAGE_TITLES);
  const initialHash = window.location.hash.replace('#', '');

  const state = {
    page: validPages.includes(initialHash) ? initialHash : 'dashboard',
    semesters: loaded.semesters,
    profile: loaded.profile,
    meta: loaded.meta,
    filters: { s1: 'all', s2: 'all' },
    searches: { s1: '', s2: '' },
    analysisChartSem: 's1',
    pendingDelete: null, // { sem, id }
    deferredInstallPrompt: null,
    analysis: null,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg, type = 'default') {
    const c = $('#toast-container');
    if (!c) return;
    const t = document.createElement('div');
    t.className = `toast${type !== 'default' ? ' is-' + type : ''}`;
    t.textContent = msg;
    c.appendChild(t);
    window.setTimeout(() => {
      t.style.opacity = '0';
      t.style.transition = 'opacity 200ms ease';
      window.setTimeout(() => t.remove(), 220);
    }, 3000);
  }

  function persist() {
    const ts = STORAGE.saveState({
      semesters: state.semesters,
      profile: state.profile,
      meta: state.meta,
    });
    if (ts) {
      state.meta.lastSaved = ts;
      const d = new Date(ts);
      const label = `حُفظ تلقائياً · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      const el = $('#autosave-text-desk');
      if (el) el.textContent = label;
    }
  }

  function formatInputNum(v) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '';
    return Number.isInteger(v) ? String(v) : String(v);
  }

  /* ---------- Navigation ---------- */
  function navigate(page, updateHash = true) {
    const target = validPages.includes(page) ? page : 'dashboard';
    state.page = target;

    $$('.app-page').forEach((sec) => {
      const active = sec.dataset.page === target;
      sec.hidden = !active;
      sec.classList.toggle('active', active);
    });

    // Update desktop sidebar & mobile bottom nav
    $$('.nav-item[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === target);
    });
    $$('.bnav-item[data-nav]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === target);
    });
    // Highlight "المزيد" when on Analysis or Settings
    $('#bnav-more')?.classList.toggle('active', target === 'analysis' || target === 'settings');

    const titleEl = $('#topbar-page-label');
    if (titleEl) titleEl.textContent = PAGE_TITLES[target] || '';

    closeModal('modal-more');

    if (updateHash) {
      window.history.replaceState(null, '', `#${target}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });

    window.requestAnimationFrame(() => {
      CHARTS.updateForPage(target, state.analysis, state.analysisChartSem);
      CHARTS.resizeAll();
    });
  }

  /* ---------- Modals / Sheets ---------- */
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.hidden = true;
    if (!$$('.sheet-overlay').some((m) => !m.hidden)) {
      document.body.style.overflow = '';
    }
  }

  /* ---------- Core Render Pipeline ---------- */
  function renderAll() {
    state.analysis = CALC.analyzeYear(state.semesters);
    const y = state.analysis;

    // Sidebar badges
    const b1 = $('#side-badge-s1');
    const b2 = $('#side-badge-s2');
    if (b1) b1.textContent = String(y.s1.totalModules);
    if (b2) b2.textContent = String(y.s2.totalModules);

    // Demo banner
    const demoBanner = $('#demo-banner');
    if (demoBanner) {
      demoBanner.hidden = !(state.meta.isDemo && y.totalModules > 0);
    }

    renderDashboard();
    renderSemesterPage('s1');
    renderSemesterPage('s2');
    renderAnnualPage();
    renderAnalysisPage();
    fillProfileForm();

    window.requestAnimationFrame(() => {
      CHARTS.updateForPage(state.page, state.analysis, state.analysisChartSem);
    });
  }

  function statusPillClass(stateKey) {
    if (stateKey === 'pass') return 'status-pill-pass';
    if (stateKey === 'fail') return 'status-pill-fail';
    return 'status-pill-amber';
  }

  function statusLabelForSem(sem) {
    if (sem.isEmpty) return 'فارغ';
    if (!sem.isComplete) return 'غير مكتمل';
    return sem.statusState === 'pass' ? 'ناجح' : 'راسب';
  }

  function renderRecsHtml(recs) {
    return recs
      .map(
        (r) => `
      <div class="rec-item priority-${esc(r.priority)}">
        <span class="rec-tag">${esc(r.tag)}</span>
        <h4>${esc(r.title)}</h4>
        <p>${esc(r.body)}</p>
      </div>`
      )
      .join('');
  }

  /* ---------- PAGE 1: Dashboard ---------- */
  function renderDashboard() {
    const y = state.analysis;
    const p = state.profile;

    $('#dash-academic-year').textContent = `السنة الجامعية ${p.academicYear || '2026 / 2027'}`;
    $('#dash-greeting').textContent = p.fullName.trim()
      ? `مرحباً، ${p.fullName.trim()}`
      : 'مرحباً بك في منصتك الأكاديمية';

    const metaParts = [CFG.UNIVERSITY_NAME];
    if (p.specialty.trim()) metaParts.push(p.specialty.trim());
    if (p.branch.trim()) metaParts.push(p.branch.trim());
    if (p.level.trim()) metaParts.push(p.level.trim());
    $('#dash-student-meta').textContent = metaParts.join(' · ');

    // Annual Hero Card
    const hero = $('#dash-annual-hero');
    hero.dataset.state = y.annualStatus;
    $('#dash-annual-pill').textContent = y.annualStatusLabel;
    $('#dash-annual-standing').textContent = y.annualReady ? y.annualAppreciation.label : 'بانتظار السداسيين';
    $('#dash-annual-val').textContent = CALC.formatScore(y.annualGpa);
    $('#dash-annual-desc').textContent = y.annualStatusDetail;
    const demoBtn = $('#btn-dash-demo');
    if (demoBtn) demoBtn.hidden = y.totalModules > 0;

    // S1 & S2 Compact Cards
    ['s1', 's2'].forEach((k) => {
      const sem = y[k];
      const card = $(`#dash-card-${k}`);
      card.dataset.state = sem.statusState;
      const stEl = $(`#dash-${k}-status`);
      stEl.className = `status-pill ${statusPillClass(sem.statusState)}`;
      stEl.textContent = statusLabelForSem(sem);
      $(`#dash-${k}-gpa`).textContent = CALC.formatScore(sem.gpa);
      $(`#dash-${k}-bar`).style.width = `${sem.entryProgressPct}%`;
      $(`#dash-${k}-foot`).textContent =
        sem.isEmpty
          ? '0 مقياس · اضغط للإضافة'
          : sem.isProvisional
            ? `مؤقت · ${sem.completedCount}/${sem.totalModules} مكتملة`
            : `${sem.passingCount} ناجح · ${sem.failingCount} راسب`;
    });

    // Progress Bar
    $('#dash-progress-pct').textContent = `${y.entryProgressPct}%`;
    $('#dash-progress-fill').style.width = `${y.entryProgressPct}%`;
    $('#dash-progress-track').setAttribute('aria-valuenow', String(y.entryProgressPct));
    $('#dash-progress-sub').textContent = `تم إدخال ${y.enteredSlots} من أصل ${y.totalRequiredSlots} علامة مطلوبة`;

    // 4 Stat Tiles
    $('#dash-stat-total').textContent = String(y.totalModules);
    $('#dash-stat-pass').textContent = String(y.passingCount);
    $('#dash-stat-fail').textContent = String(y.failingCount);
    $('#dash-stat-inc').textContent = String(y.incompleteCount);

    // Recommendations
    $('#dash-recs').innerHTML = renderRecsHtml(y.recommendations.slice(0, 3));
  }

  /* ---------- PAGES 2 & 3: Semester S1 & S2 ---------- */
  function renderSemesterPage(semKey) {
    const container = document.getElementById(`page-${semKey}`);
    if (!container) return;
    const sem = state.analysis[semKey];
    const filter = state.filters[semKey] || 'all';
    const search = (state.searches[semKey] || '').trim().toLowerCase();

    const visible = sem.modules.filter((m) => {
      if (search && !m.name.toLowerCase().includes(search)) return false;
      if (filter === 'complete') return m.isComplete;
      if (filter === 'incomplete') return !m.isComplete;
      if (filter === 'pass') return m.status === 'pass';
      if (filter === 'fail') return m.status === 'fail';
      return true;
    });

    // Smart column hiding on desktop table:
    // If NO module in this semester uses TD -> hide TD column completely!
    // If NO module in this semester uses Exam -> hide Exam column completely!
    const showTdCol = sem.usesAnyTd;
    const showExamCol = sem.usesAnyExam;

    const editSvg = `<svg viewBox="0 0 24 24" class="icon-xs"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const trashSvg = `<svg viewBox="0 0 24 24" class="icon-xs"><path d="M3 6h18M8 6V4h8v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    const mobileCardsHtml = visible
      .map((m) => {
        const marksHtml = [];
        if (m.usesTd) {
          marksHtml.push(`
            <div class="mark-box">
              <span>${m.evalType === 'td' ? 'علامة TD (100%)' : 'TD (40%)'}</span>
              <strong class="${m.td === null ? 'is-missing' : ''}">${m.td !== null ? CALC.formatScore(m.td) : 'غير مدخلة'}</strong>
            </div>`);
        }
        if (m.usesExam) {
          marksHtml.push(`
            <div class="mark-box">
              <span>${m.evalType === 'cours' ? 'الامتحان (100%)' : 'الامتحان (60%)'}</span>
              <strong class="${m.exam === null ? 'is-missing' : ''}">${m.exam !== null ? CALC.formatScore(m.exam) : 'غير مدخلة'}</strong>
            </div>`);
        }

        const pillCls = m.status === 'pass' ? 'status-pill-pass' : m.status === 'fail' ? 'status-pill-fail' : 'status-pill-amber';
        return `
          <article class="mod-card" data-status="${m.status}">
            <div class="mod-card-top">
              <div class="mod-card-title">
                <h3>${esc(m.name)}</h3>
                <div class="mod-chips">
                  <span class="chip-meta">${esc(m.evalLabel)}</span>
                  <span class="chip-meta">معامل ${CALC.formatCoeff(m.coeff)}</span>
                </div>
              </div>
              <span class="status-pill ${pillCls}">${esc(m.statusLabel)}</span>
            </div>

            <div class="mod-card-marks">${marksHtml.join('')}</div>

            <div class="mod-card-bottom">
              <div class="mod-avg-block">
                <small style="font-size:0.74rem;color:var(--ink-3);">المعدل:</small>
                <strong class="mod-avg-num is-${m.status}">${m.isComplete ? `${CALC.formatScore(m.average)} / 20` : 'غير مكتمل'}</strong>
              </div>
              <div class="mod-actions">
                <button type="button" class="act-btn" data-action="edit-module" data-sem="${semKey}" data-id="${esc(m.id)}" aria-label="تعديل ${esc(m.name)}">${editSvg}</button>
                <button type="button" class="act-btn danger" data-action="ask-delete-module" data-sem="${semKey}" data-id="${esc(m.id)}" aria-label="حذف ${esc(m.name)}">${trashSvg}</button>
              </div>
            </div>
          </article>`;
      })
      .join('');

    const tableRowsHtml = visible
      .map((m) => {
        const pillCls = m.status === 'pass' ? 'status-pill-pass' : m.status === 'fail' ? 'status-pill-fail' : 'status-pill-amber';
        const tdCell = showTdCol
          ? `<td>${m.usesTd ? (m.td !== null ? `<strong>${CALC.formatScore(m.td)}</strong>` : '<span class="na-cell">فارغة</span>') : '<span class="na-cell">—</span>'}</td>`
          : '';
        const examCell = showExamCol
          ? `<td>${m.usesExam ? (m.exam !== null ? `<strong>${CALC.formatScore(m.exam)}</strong>` : '<span class="na-cell">فارغة</span>') : '<span class="na-cell">—</span>'}</td>`
          : '';
        return `
          <tr>
            <td class="name-col"><strong>${esc(m.name)}</strong></td>
            <td><span class="chip-meta">${esc(m.evalShortLabel)}</span></td>
            <td>${CALC.formatCoeff(m.coeff)}</td>
            ${tdCell}
            ${examCell}
            <td><strong class="mod-avg-num is-${m.status}" style="font-size:1rem;">${m.isComplete ? CALC.formatScore(m.average) : 'غير مكتمل'}</strong></td>
            <td><span class="status-pill ${pillCls}">${esc(m.statusLabel)}</span></td>
            <td>
              <div class="mod-actions" style="justify-content:center;">
                <button type="button" class="act-btn" data-action="edit-module" data-sem="${semKey}" data-id="${esc(m.id)}" aria-label="تعديل">${editSvg}</button>
                <button type="button" class="act-btn danger" data-action="ask-delete-module" data-sem="${semKey}" data-id="${esc(m.id)}" aria-label="حذف">${trashSvg}</button>
              </div>
            </td>
          </tr>`;
      })
      .join('');

    const extraCols = (showTdCol ? 1 : 0) + (showExamCol ? 1 : 0);

    const filterBtns = [
      { k: 'all', label: 'الكل' },
      { k: 'complete', label: 'مكتملة' },
      { k: 'incomplete', label: 'غير مكتملة' },
      { k: 'pass', label: 'ناجحة' },
      { k: 'fail', label: 'راسبة' },
    ]
      .map(
        (f) => `<button type="button" class="filter-chip${filter === f.k ? ' active' : ''}" data-sem-filter="${semKey}" data-filter="${f.k}">${f.label}</button>`
      )
      .join('');

    container.innerHTML = `
      <div class="sem-hero" data-state="${sem.statusState}">
        <div class="sem-hero-top">
          <div class="sem-hero-title">
            <h1>${esc(sem.label)} (${sem.shortLabel})</h1>
            <small>${
              sem.isEmpty
                ? 'أضف مقاييس هذا السداسي للبدء'
                : sem.isProvisional
                  ? `معدل مؤقت · ${sem.completedCount} من ${sem.totalModules} مكتملة`
                  : `معدل مكتمل · التقدير: ${sem.appreciation.label}`
            }</small>
          </div>
          <div class="sem-hero-score">${CALC.formatScore(sem.gpa)}</div>
        </div>
        <div class="sem-hero-meta">
          <div><span>المقاييس</span><strong>${sem.totalModules}</strong></div>
          <div><span>المعاملات</span><strong>${CALC.formatCoeff(sem.totalCoeff)}</strong></div>
          <div><span>ناجحة</span><strong>${sem.passingCount}</strong></div>
          <div><span>راسبة</span><strong>${sem.failingCount}</strong></div>
        </div>
      </div>

      <div class="sem-toolbar">
        <div class="sem-toolbar-top">
          <input type="search" data-sem-search="${semKey}" value="${esc(state.searches[semKey] || '')}" placeholder="ابحث في مقاييس ${sem.shortLabel}..." aria-label="بحث في ${sem.label}" />
          <button type="button" class="btn btn-primary btn-sm" style="flex-shrink:0;" data-action="open-add-module" data-sem="${semKey}">+ إضافة</button>
        </div>
        ${sem.totalModules > 0 ? `<div class="filter-ribbon">${filterBtns}</div>` : ''}
      </div>

      ${
        sem.isEmpty
          ? `
        <div class="empty-box">
          <h3>لا توجد مقاييس في ${esc(sem.label)} بعد</h3>
          <p>اضغط على «إضافة مقياس» واختر نوع التقييم (محاضرة فقط، TD فقط، أو محاضرة + TD).</p>
          <div class="empty-actions">
            <button type="button" class="btn btn-primary" data-action="open-add-module" data-sem="${semKey}">+ إضافة مقياس إلى ${sem.shortLabel}</button>
            <button type="button" class="btn btn-secondary" data-action="load-demo">مثال تجريبي (S1 وS2)</button>
          </div>
        </div>`
          : visible.length === 0
            ? `
        <div class="empty-box">
          <h3>لا توجد نتائج مطابقة</h3>
          <p>جرّب إزالة البحث أو تغيير حالة التصفية.</p>
          <button type="button" class="btn btn-ghost btn-sm" data-action="clear-sem-filter" data-sem="${semKey}">عرض جميع مقاييس ${sem.shortLabel}</button>
        </div>`
            : `
        <div class="mod-cards-list">${mobileCardsHtml}</div>
        <div class="desk-table-wrap">
          <table class="desk-table">
            <thead>
              <tr>
                <th class="name-col">اسم المقياس</th>
                <th>نوع التقييم</th>
                <th>المعامل</th>
                ${showTdCol ? '<th>علامة TD</th>' : ''}
                ${showExamCol ? '<th>علامة الامتحان</th>' : ''}
                <th>معدل المقياس</th>
                <th>الحالة</th>
                <th>التعديل والحذف</th>
              </tr>
            </thead>
            <tbody>${tableRowsHtml}</tbody>
            <tfoot>
              <tr>
                <td class="name-col" colspan="2">ملخص ${esc(sem.label)}</td>
                <td>${CALC.formatCoeff(sem.completedCoeff)} / ${CALC.formatCoeff(sem.totalCoeff)}</td>
                ${extraCols > 0 ? `<td colspan="${extraCols}" style="font-size:0.78rem;color:var(--ink-3);font-weight:500;">المقاييس غير المكتملة لا تُحتسب صفراً</td>` : ''}
                <td>${CALC.formatScore(sem.gpa)}</td>
                <td><span class="status-pill ${statusPillClass(sem.statusState)}">${statusLabelForSem(sem)}</span></td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>`
      }

      <article class="card chart-card">
        <div class="card-head">
          <div>
            <h2>مخطط معدلات ${sem.shortLabel}</h2>
            <p>مقارنة جميع المقاييس المكتملة مع خط النجاح 10/20</p>
          </div>
          <span class="tag-pill">أعمدة</span>
        </div>
        <div class="chart-scroll-x" id="chart-${semKey}-bar-wrap" hidden>
          <div class="chart-scroll-inner">
            <canvas id="chart-${semKey}-bar" aria-label="مخطط معدلات ${esc(sem.label)}"></canvas>
          </div>
        </div>
        <div class="chart-empty" id="chart-${semKey}-bar-empty">
          <p>أكمل مقياساً واحداً على الأقل لعرض المخطط.</p>
        </div>
      </article>
    `;
  }

  /* ---------- PAGE 4: Annual GPA ---------- */
  function renderAnnualPage() {
    const y = state.analysis;
    const card = $('#annual-hero-card');
    card.dataset.state = y.annualStatus;

    $('#annual-verdict-pill').textContent = y.annualStatusLabel;
    $('#annual-appreciation-tag').textContent = y.annualReady ? y.annualAppreciation.label : 'قيد الإدخال';
    $('#annual-score-val').textContent = CALC.formatScore(y.annualGpa);
    $('#annual-verdict-desc').textContent = y.annualStatusDetail;

    const s1Txt = y.s1.gpa !== null ? CALC.formatScore(y.s1.gpa) : '--.--';
    const s2Txt = y.s2.gpa !== null ? CALC.formatScore(y.s2.gpa) : '--.--';
    const annTxt = y.annualGpa !== null ? CALC.formatScore(y.annualGpa) : '--.--';
    $('#annual-equation-box').textContent = `(${s1Txt} + ${s2Txt}) ÷ 2 = ${annTxt}`;

    ['s1', 's2'].forEach((k) => {
      const sem = y[k];
      const box = $(`#annual-${k}-box`);
      const color = sem.statusState === 'pass' ? 'var(--pass)' : sem.statusState === 'fail' ? 'var(--fail)' : 'var(--warn-dark)';
      box.innerHTML = `
        <div class="sem-detail-top">
          <strong>${esc(sem.label)} (${sem.shortLabel})</strong>
          <span class="status-pill ${statusPillClass(sem.statusState)}">${statusLabelForSem(sem)}</span>
        </div>
        <div class="sem-detail-gpa" style="color:${color};">${CALC.formatScore(sem.gpa)} <small style="font-size:0.9rem;color:var(--ink-3);">/ 20</small></div>
        <div class="sem-detail-grid">
          <div><span>المقاييس المكتملة</span><strong>${sem.completedCount} / ${sem.totalModules}</strong></div>
          <div><span>مجموع المعاملات</span><strong>${CALC.formatCoeff(sem.totalCoeff)}</strong></div>
          <div><span>ناجحة</span><strong class="txt-pass">${sem.passingCount}</strong></div>
          <div><span>راسبة</span><strong class="txt-fail">${sem.failingCount}</strong></div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm btn-block" data-nav="${k}">إدارة ${sem.shortLabel}</button>
      `;
    });
  }

  /* ---------- PAGE 5: Analysis ---------- */
  function renderAnalysisPage() {
    const y = state.analysis;

    // Trend Card
    const trendVal = $('#analysis-trend-val');
    const trendDesc = $('#analysis-trend-desc');
    if (y.canCompareSemesters) {
      const sign = y.semesterDiff > 0 ? '+' : '';
      trendVal.textContent = y.trend === 'improved' ? `تحسّن (${sign}${CALC.formatScore(y.semesterDiff)})` : y.trend === 'declined' ? `انخفاض (${CALC.formatScore(y.semesterDiff)})` : 'مستقر (0.00)';
      trendVal.style.color = y.trend === 'improved' ? 'var(--pass)' : y.trend === 'declined' ? 'var(--fail)' : 'var(--forest-950)';
      trendDesc.textContent = `S1: ${CALC.formatScore(y.s1.gpa)} ← S2: ${CALC.formatScore(y.s2.gpa)}${!y.annualReady ? ' (مؤقت حتى اكتمال السداسيين)' : ''}`;
    } else {
      trendVal.textContent = '--';
      trendVal.style.color = 'var(--ink-3)';
      trendDesc.textContent = 'أدخل علامات السداسيين لحساب الفرق بين المعدلين.';
    }

    // Best Semester
    if (y.bestSemester) {
      $('#analysis-best-sem').textContent = y.bestSemester.label;
      $('#analysis-best-sem-desc').textContent = `بمعدل ${CALC.formatScore(y.bestSemester.gpa)} / 20`;
    } else {
      $('#analysis-best-sem').textContent = '--';
      $('#analysis-best-sem-desc').textContent = 'بانتظار مقارنة المعدلين.';
    }

    // Best Overall Module
    if (y.bestOverall) {
      $('#analysis-best-mod').textContent = y.bestOverall.name;
      $('#analysis-best-mod-desc').textContent = `${CALC.formatScore(y.bestOverall.average)} / 20 · ${y.bestOverall.semester.toUpperCase()}`;
    } else {
      $('#analysis-best-mod').textContent = '--';
      $('#analysis-best-mod-desc').textContent = 'أكمل إدخال العلامات لإبرازه.';
    }

    // Lists
    $('#count-improved').textContent = String(y.improvedModules.length);
    $('#list-improved').innerHTML = y.improvedModules.length
      ? y.improvedModules.map((p) => `<li><strong>${esc(p.s2Mod.name)}</strong><span class="txt-pass">+${CALC.formatScore(p.diff)} (${CALC.formatScore(p.s1Mod.average)}←${CALC.formatScore(p.s2Mod.average)})</span></li>`).join('')
      : `<li class="is-empty">لا توجد مقاييس متطابقة بالاسم تحسّنت بين S1 وS2 بعد.</li>`;

    $('#count-declined').textContent = String(y.declinedModules.length);
    $('#list-declined').innerHTML = y.declinedModules.length
      ? y.declinedModules.map((p) => `<li><strong>${esc(p.s2Mod.name)}</strong><span class="txt-fail">${CALC.formatScore(p.diff)} (${CALC.formatScore(p.s1Mod.average)}←${CALC.formatScore(p.s2Mod.average)})</span></li>`).join('')
      : `<li class="is-empty">لا توجد مقاييس متطابقة تراجعت بين السداسيين.</li>`;

    $('#count-low').textContent = String(y.lowScoreModules.length);
    $('#list-low').innerHTML = y.lowScoreModules.length
      ? y.lowScoreModules.map((m) => `<li><strong>${esc(m.name)} (${m.semester.toUpperCase()})</strong><span class="txt-fail">${CALC.formatScore(m.average)} / 20</span></li>`).join('')
      : `<li class="is-empty">${y.completedCount > 0 ? 'ممتاز! لا توجد علامات دون 10/20 حالياً.' : 'أكمل علامات مقاييسك لعرض القائمة.'}</li>`;

    $('#count-high-coeff').textContent = String(y.highCoeffModules.length);
    $('#list-high-coeff').innerHTML = y.highCoeffModules.length
      ? y.highCoeffModules.map((m) => `<li><strong>${esc(m.name)} (${m.semester.toUpperCase()})</strong><span class="txt-olive">معامل ${CALC.formatCoeff(m.coeff)}</span></li>`).join('')
      : `<li class="is-empty">أضف مقاييسك لعرض المواد ذات المعامل المرتفع.</li>`;

    $('#analysis-recs').innerHTML = renderRecsHtml(y.recommendations);
  }

  /* ---------- Add / Edit Module Sheet (Dynamic Evaluation Types!) ---------- */
  function getSelectedRadio(name, fallback) {
    const el = document.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : fallback;
  }

  function setSelectedRadio(name, val) {
    const el = document.querySelector(`input[name="${name}"][value="${val}"]`);
    if (el) el.checked = true;
  }

  function syncEvalTypeFields() {
    const evalType = getSelectedRadio('mod-eval-type', 'both');
    const meta = CALC.getEvalMeta(evalType);
    const tdWrap = $('#field-wrap-td');
    const examWrap = $('#field-wrap-exam');
    const tdLabel = $('#label-mod-td');
    const examLabel = $('#label-mod-exam');

    if (tdWrap) tdWrap.hidden = !meta.usesTd;
    if (examWrap) examWrap.hidden = !meta.usesExam;
    if (tdLabel) tdLabel.textContent = evalType === 'td' ? 'علامة TD (100%)' : 'علامة TD (40%)';
    if (examLabel) examLabel.textContent = evalType === 'cours' ? 'علامة الامتحان (100%)' : 'علامة الامتحان (60%)';

    const grid = $('#mod-marks-grid');
    if (grid) {
      grid.style.gridTemplateColumns = meta.usesTd && meta.usesExam ? '' : '1fr';
    }

    $('#modal-preview-formula').textContent = meta.formula;
    updateModalPreview();
  }

  function clearModalErrors() {
    ['name', 'coeff', 'td', 'exam'].forEach((k) => {
      const e = $(`#err-mod-${k}`);
      const i = $(`#mod-${k}`);
      if (e) e.textContent = '';
      if (i) i.classList.remove('is-invalid');
    });
  }

  function updateModalPreview() {
    const evalType = getSelectedRadio('mod-eval-type', 'both');
    const meta = CALC.getEvalMeta(evalType);
    const out = $('#modal-preview-avg');
    if (!out) return;

    const tdRes = meta.usesTd ? CALC.parseNumberField($('#mod-td').value, { min: 0, max: 20, allowEmpty: true }) : { valid: true, value: null };
    const exRes = meta.usesExam ? CALC.parseNumberField($('#mod-exam').value, { min: 0, max: 20, allowEmpty: true }) : { valid: true, value: null };

    if (!tdRes.valid || !exRes.valid) {
      out.textContent = 'قيمة غير صالحة';
      out.style.color = 'var(--fail)';
      return;
    }

    const temp = CALC.evaluateModule({ id: 'tmp', name: 'tmp', evalType, coeff: 1, td: tdRes.value, exam: exRes.value }, 's1', 1, 1);
    if (!temp.isComplete) {
      out.textContent = 'غير مكتمل';
      out.style.color = 'var(--warn-dark)';
    } else {
      out.textContent = `${CALC.formatScore(temp.average)} / 20`;
      out.style.color = temp.status === 'pass' ? 'var(--pass)' : 'var(--fail)';
    }
  }

  function openAddModuleModal(preferredSem) {
    const defaultSem = preferredSem === 's1' || preferredSem === 's2'
      ? preferredSem
      : state.page === 's2'
        ? 's2'
        : 's1';

    $('#modal-module-title').textContent = 'إضافة مقياس جديد';
    $('#modal-module-submit').textContent = 'إضافة المقياس';
    $('#mod-id').value = '';
    $('#mod-orig-sem').value = '';
    setSelectedRadio('mod-semester', defaultSem);
    setSelectedRadio('mod-eval-type', 'both');
    $('#mod-name').value = '';
    $('#mod-coeff').value = '1';
    $('#mod-td').value = '';
    $('#mod-exam').value = '';
    clearModalErrors();
    syncEvalTypeFields();
    closeModal('modal-more');
    openModal('modal-module');
  }

  function openEditModuleModal(semKey, id) {
    const list = state.semesters[semKey] || [];
    const mod = list.find((m) => m.id === id);
    if (!mod) return;

    $('#modal-module-title').textContent = 'تعديل المقياس';
    $('#modal-module-submit').textContent = 'حفظ التعديلات';
    $('#mod-id').value = mod.id;
    $('#mod-orig-sem').value = semKey;
    setSelectedRadio('mod-semester', semKey);
    setSelectedRadio('mod-eval-type', CALC.normalizeEvalType(mod.evalType));
    $('#mod-name').value = mod.name;
    $('#mod-coeff').value = formatInputNum(mod.coeff);
    $('#mod-td').value = formatInputNum(mod.td);
    $('#mod-exam').value = formatInputNum(mod.exam);
    clearModalErrors();
    syncEvalTypeFields();
    openModal('modal-module');
  }

  function handleModuleSubmit(e) {
    e.preventDefault();
    clearModalErrors();

    const id = $('#mod-id').value.trim();
    const origSem = $('#mod-orig-sem').value.trim();
    const targetSem = getSelectedRadio('mod-semester', 's1') === 's2' ? 's2' : 's1';
    const evalType = CALC.normalizeEvalType(getSelectedRadio('mod-eval-type', 'both'));
    const meta = CALC.getEvalMeta(evalType);

    const name = $('#mod-name').value.trim();
    const coeffRes = CALC.parseNumberField($('#mod-coeff').value, { min: CFG.MIN_COEFF, max: CFG.MAX_COEFF, allowEmpty: false, label: 'المعامل' });
    const tdRes = meta.usesTd ? CALC.parseNumberField($('#mod-td').value, { min: 0, max: 20, allowEmpty: true, label: 'علامة TD' }) : { valid: true, value: null };
    const exRes = meta.usesExam ? CALC.parseNumberField($('#mod-exam').value, { min: 0, max: 20, allowEmpty: true, label: 'علامة الامتحان' }) : { valid: true, value: null };

    let bad = false;
    if (!name) { $('#err-mod-name').textContent = 'يرجى إدخال اسم المقياس.'; $('#mod-name').classList.add('is-invalid'); bad = true; }
    if (!coeffRes.valid) { $('#err-mod-coeff').textContent = coeffRes.error; $('#mod-coeff').classList.add('is-invalid'); bad = true; }
    if (!tdRes.valid) { $('#err-mod-td').textContent = tdRes.error; $('#mod-td').classList.add('is-invalid'); bad = true; }
    if (!exRes.valid) { $('#err-mod-exam').textContent = exRes.error; $('#mod-exam').classList.add('is-invalid'); bad = true; }
    if (bad) return;

    const record = {
      id: id || STORAGE.generateId(),
      name: name.slice(0, 80),
      evalType,
      coeff: coeffRes.value,
      td: meta.usesTd ? tdRes.value : null,
      exam: meta.usesExam ? exRes.value : null,
    };

    if (id && (origSem === 's1' || origSem === 's2')) {
      if (origSem === targetSem) {
        const idx = state.semesters[origSem].findIndex((m) => m.id === id);
        if (idx !== -1) state.semesters[origSem][idx] = record;
      } else {
        state.semesters[origSem] = state.semesters[origSem].filter((m) => m.id !== id);
        state.semesters[targetSem].push(record);
      }
      showToast(`تم تحديث «${record.name}».`, 'success');
    } else {
      state.semesters[targetSem].push(record);
      showToast(`تمت إضافة «${record.name}» إلى ${targetSem.toUpperCase()}.`, 'success');
    }

    persist();
    renderAll();
    closeModal('modal-module');
  }

  /* ---------- Profile ---------- */
  function fillProfileForm() {
    const p = state.profile;
    $('#prof-name').value = p.fullName || '';
    $('#prof-reg').value = p.registrationId || '';
    $('#prof-faculty').value = p.faculty || '';
    $('#prof-specialty').value = p.specialty || '';
    $('#prof-branch').value = p.branch || '';
    $('#prof-level').value = p.level || '';
    $('#prof-year').value = p.academicYear || '2026 / 2027';
  }

  function handleProfileSubmit(e) {
    e.preventDefault();
    state.profile = STORAGE.sanitizeProfile({
      fullName: $('#prof-name').value,
      registrationId: $('#prof-reg').value,
      faculty: $('#prof-faculty').value,
      specialty: $('#prof-specialty').value,
      branch: $('#prof-branch').value,
      level: $('#prof-level').value,
      academicYear: $('#prof-year').value,
    });
    persist();
    renderAll();
    showToast('تم حفظ معلومات الطالب بنجاح.', 'success');
  }

  /* ---------- Annual PDF Transcript ---------- */
  function buildSemPdfTable(sem) {
    if (sem.isEmpty) {
      return `<p style="font-size:0.78rem;color:#788076;margin-bottom:10px;">لا توجد مقاييس مسجّلة في ${esc(sem.label)}.</p>`;
    }
    const rows = sem.modules
      .map((m, idx) => {
        const cls = m.status === 'pass' ? 'pdf-pass' : m.status === 'fail' ? 'pdf-fail' : 'pdf-inc';
        return `
          <tr>
            <td>${idx + 1}</td>
            <td class="name-cell">${esc(m.name)}</td>
            <td>${esc(m.evalShortLabel)}</td>
            <td>${CALC.formatCoeff(m.coeff)}</td>
            <td>${m.usesTd ? (m.td !== null ? CALC.formatScore(m.td) : '—') : 'غير مطلوب'}</td>
            <td>${m.usesExam ? (m.exam !== null ? CALC.formatScore(m.exam) : '—') : 'غير مطلوب'}</td>
            <td><strong>${m.isComplete ? CALC.formatScore(m.average) : 'غير مكتمل'}</strong></td>
            <td class="${cls}">${esc(m.statusLabel)}</td>
          </tr>`;
      })
      .join('');

    return `
      <div class="pdf-table-wrap">
        <table class="pdf-table">
          <thead>
            <tr>
              <th>#</th>
              <th>المقياس</th>
              <th>نوع التقييم</th>
              <th>المعامل</th>
              <th>TD</th>
              <th>الامتحان</th>
              <th>المعدل</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function buildPdfHtml() {
    const y = state.analysis;
    const p = state.profile;
    const today = new Date().toLocaleDateString('ar-DZ', { year: 'numeric', month: 'long', day: 'numeric' });
    const vCls = y.annualStatus === 'pass' ? 'is-pass' : y.annualStatus === 'fail' ? 'is-fail' : '';

    return `
      <div class="pdf-header">
        <div class="pdf-brand">
          <div class="pdf-logo"><img src="${CFG.LOGO_PATH}" alt="شعار جامعة غرداية" /></div>
          <div>
            <h2>جامعة غرداية</h2>
            <span>GHU Student · كشف النتائج السنوي</span>
          </div>
        </div>
        <div class="pdf-meta">
          <div><strong>السنة الجامعية:</strong> ${esc(p.academicYear || '2026 / 2027')}</div>
          <div><strong>تاريخ الإصدار:</strong> ${esc(today)}</div>
        </div>
      </div>

      <div class="pdf-profile">
        <div><span>الاسم واللقب</span><strong>${esc(p.fullName || 'غير محدد')}</strong></div>
        <div><span>رقم التسجيل</span><strong>${esc(p.registrationId || '—')}</strong></div>
        <div><span>الكلية</span><strong>${esc(p.faculty || '—')}</strong></div>
        <div><span>التخصص</span><strong>${esc(p.specialty || '—')}</strong></div>
        <div><span>الشعبة</span><strong>${esc(p.branch || '—')}</strong></div>
        <div><span>المستوى / الطور</span><strong>${esc(p.level || '—')}</strong></div>
      </div>

      <div class="pdf-verdict-box ${vCls}">
        <div>
          <small style="opacity:0.85;display:block;font-size:0.74rem;">المعدل السنوي النهائي (S1 + S2) ÷ 2</small>
          <strong>${CALC.formatScore(y.annualGpa)} / 20.00</strong>
        </div>
        <div style="text-align:left;">
          <strong style="font-size:1.15rem;">${esc(y.annualStatusLabel)}</strong>
          <small style="display:block;font-size:0.74rem;opacity:0.9;">${y.annualReady ? esc(y.annualAppreciation.label) : 'بانتظار إكمال السداسيين'}</small>
        </div>
      </div>

      <div class="pdf-sem-title">
        <span>السداسي الأول (S1)</span>
        <span>المعدل: ${CALC.formatScore(y.s1.gpa)} / 20 · ${esc(statusLabelForSem(y.s1))}</span>
      </div>
      ${buildSemPdfTable(y.s1)}

      <div class="pdf-sem-title">
        <span>السداسي الثاني (S2)</span>
        <span>المعدل: ${CALC.formatScore(y.s2.gpa)} / 20 · ${esc(statusLabelForSem(y.s2))}</span>
      </div>
      ${buildSemPdfTable(y.s2)}

      <div class="pdf-footer">
        <span>GHU Student — جامعة غرداية · وثيقة استرشادية شخصية</span>
        <span>© 2026 كل الحقوق محفوظة لدى ${CFG.AUTHOR_NAME} (${CFG.AUTHOR_NAME_EN} · ${CFG.AUTHOR_IG_HANDLE})</span>
      </div>
    `;
  }

  function openPdfModal() {
    closeModal('modal-more');
    const html = buildPdfHtml();
    $('#pdf-preview-container').innerHTML = html;
    $('#print-root').innerHTML = html;
    openModal('modal-pdf');
  }

  /* ---------- JSON Export / Import ---------- */
  function exportJson() {
    const payload = STORAGE.buildExportPayload(state.semesters, state.profile);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghu-student-annual-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('تم تصدير النسخة الاحتياطية (JSON).', 'success');
  }

  function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('حجم الملف يتجاوز 2MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = STORAGE.validateImportJson(String(reader.result || ''));
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      state.semesters = res.semesters;
      if (res.profile) state.profile = res.profile;
      state.meta.isDemo = false;
      persist();
      renderAll();
      showToast(`تم استيراد ${res.totalImported} مقياس بنجاح.`, 'success');
    };
    reader.onerror = () => showToast('تعذر قراءة الملف.', 'error');
    reader.readAsText(file, 'utf-8');
  }

  /* ---------- Demo Data & Reset ---------- */
  function loadDemo() {
    state.semesters = {
      s1: CFG.DEMO_SEMESTERS.s1.map((m) => ({ ...m })),
      s2: CFG.DEMO_SEMESTERS.s2.map((m) => ({ ...m })),
    };
    if (!state.profile.fullName.trim()) {
      state.profile = { ...CFG.DEMO_PROFILE };
    }
    state.meta.isDemo = true;
    persist();
    renderAll();
    showToast('تم تحميل مثال تجريبي للسداسيين S1 وS2 (قابل للحذف).', 'warning');
  }

  function clearDemo() {
    state.semesters = { s1: [], s2: [] };
    if (state.profile.fullName === CFG.DEMO_PROFILE.fullName) {
      state.profile = { ...CFG.DEFAULT_PROFILE };
    }
    state.meta.isDemo = false;
    persist();
    renderAll();
    showToast('تم حذف البيانات التجريبية.', 'success');
  }

  function confirmReset() {
    state.semesters = { s1: [], s2: [] };
    state.profile = { ...CFG.DEFAULT_PROFILE };
    state.meta = { isDemo: false, lastSaved: null };
    state.filters = { s1: 'all', s2: 'all' };
    state.searches = { s1: '', s2: '' };
    STORAGE.clearAll();
    renderAll();
    closeModal('modal-reset');
    showToast('تمت إعادة ضبط جميع البيانات.', 'success');
  }

  /* ---------- PWA Registration & Install Prompt ---------- */
  function initPwa() {
    const canRegister =
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1');

    if (canRegister) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      const btn = $('#btn-pwa-install');
      const desc = $('#pwa-install-desc');
      if (btn) btn.textContent = 'تثبيت التطبيق الآن';
      if (desc) desc.textContent = 'التطبيق جاهز للتثبيت مباشرة على شاشة هاتفك الرئيسية!';
    });
  }

  async function handleInstallPwa() {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      try {
        const choice = await state.deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          showToast('تم تثبيت GHU Student على جهازك!', 'success');
        }
      } catch {
        // Ignore prompt cancellation
      }
      state.deferredInstallPrompt = null;
      return;
    }
    openModal('modal-pwa');
  }

  /* ---------- Event Delegation ---------- */
  function bindEvents() {
    document.addEventListener('click', (e) => {
      const navBtn = e.target.closest('[data-nav]');
      if (navBtn) {
        navigate(navBtn.dataset.nav);
        return;
      }

      const filterBtn = e.target.closest('[data-sem-filter]');
      if (filterBtn) {
        const sk = filterBtn.dataset.semFilter;
        state.filters[sk] = filterBtn.dataset.filter;
        renderSemesterPage(sk);
        CHARTS.updateForPage(state.page, state.analysis, state.analysisChartSem);
        return;
      }

      const segBtn = e.target.closest('[data-analysis-sem]');
      if (segBtn) {
        state.analysisChartSem = segBtn.dataset.analysisSem;
        $$('[data-analysis-sem]').forEach((b) => b.classList.toggle('active', b === segBtn));
        CHARTS.updateForPage('analysis', state.analysis, state.analysisChartSem);
        return;
      }

      const actEl = e.target.closest('[data-action]');
      if (!actEl) return;

      switch (actEl.dataset.action) {
        case 'open-more-sheet':
          openModal('modal-more');
          break;
        case 'open-add-module':
          openAddModuleModal(actEl.dataset.sem);
          break;
        case 'edit-module':
          openEditModuleModal(actEl.dataset.sem, actEl.dataset.id);
          break;
        case 'ask-delete-module': {
          const sk = actEl.dataset.sem;
          const mod = (state.semesters[sk] || []).find((m) => m.id === actEl.dataset.id);
          if (!mod) return;
          state.pendingDelete = { sem: sk, id: mod.id };
          $('#delete-mod-label').textContent = `«${mod.name}» (${sk.toUpperCase()})`;
          openModal('modal-delete-mod');
          break;
        }
        case 'confirm-delete-mod':
          if (state.pendingDelete) {
            const { sem, id } = state.pendingDelete;
            state.semesters[sem] = (state.semesters[sem] || []).filter((m) => m.id !== id);
            state.pendingDelete = null;
            persist();
            renderAll();
            showToast('تم حذف المقياس.', 'success');
          }
          closeModal('modal-delete-mod');
          break;
        case 'clear-sem-filter': {
          const sk = actEl.dataset.sem;
          state.filters[sk] = 'all';
          state.searches[sk] = '';
          renderSemesterPage(sk);
          CHARTS.updateForPage(state.page, state.analysis, state.analysisChartSem);
          break;
        }
        case 'load-demo':
          loadDemo();
          break;
        case 'keep-demo':
          state.meta.isDemo = false;
          persist();
          renderAll();
          showToast('تم اعتماد البيانات كبياناتك الخاصة.', 'success');
          break;
        case 'clear-demo':
          clearDemo();
          break;
        case 'open-reset-modal':
          openModal('modal-reset');
          break;
        case 'confirm-reset':
          confirmReset();
          break;
        case 'open-pdf-modal':
          openPdfModal();
          break;
        case 'print-pdf':
          $('#print-root').innerHTML = buildPdfHtml();
          window.print();
          break;
        case 'export-json':
          exportJson();
          break;
        case 'trigger-import':
          $('#import-json-input')?.click();
          break;
        case 'install-pwa':
          handleInstallPwa();
          break;
        case 'close-modal':
          closeModal(actEl.dataset.target);
          break;
        default:
          break;
      }
    });

    // Live search in S1 / S2
    document.addEventListener('input', (e) => {
      if (e.target.matches('[data-sem-search]')) {
        const sk = e.target.getAttribute('data-sem-search');
        state.searches[sk] = e.target.value;
        const caret = e.target.selectionStart;
        renderSemesterPage(sk);
        CHARTS.updateForPage(state.page, state.analysis, state.analysisChartSem);
        const ref = document.querySelector(`[data-sem-search="${sk}"]`);
        if (ref) {
          ref.focus();
          try { ref.setSelectionRange(caret, caret); } catch { /* ignore */ }
        }
      }
    });

    // Evaluation type change inside Add/Edit sheet
    $$('input[name="mod-eval-type"]').forEach((r) => {
      r.addEventListener('change', syncEvalTypeFields);
    });
    $('#mod-td')?.addEventListener('input', updateModalPreview);
    $('#mod-exam')?.addEventListener('input', updateModalPreview);

    $('#form-module')?.addEventListener('submit', handleModuleSubmit);
    $('#form-profile')?.addEventListener('submit', handleProfileSubmit);
    $('#import-json-input')?.addEventListener('change', handleImportFile);

    // Backdrop click & Escape close sheets
    $$('.sheet-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = $$('.sheet-overlay').find((m) => !m.hidden);
      if (open) closeModal(open.id);
    });

    window.addEventListener('beforeprint', () => {
      $('#print-root').innerHTML = buildPdfHtml();
    });

    window.addEventListener('hashchange', () => {
      const next = window.location.hash.replace('#', '');
      if (validPages.includes(next) && next !== state.page) navigate(next, false);
    });

    let resizeTimer = null;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => CHARTS.resizeAll(), 160);
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onResize, { passive: true });
  }

  function init() {
    bindEvents();
    renderAll();
    navigate(state.page, false);
    initPwa();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window.GHU);

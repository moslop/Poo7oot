/* ==========================================================================
   GHU Student v2 — Mobile-First Interactive Charts (Chart.js)
   Charts:
     1. Annual Comparison Bar (S1 vs S2 vs Annual GPA — Dashboard, Annual, Analysis)
     2. Year Status Doughnut (Passing / Failing / Incomplete)
     3. Per-Semester Modules Bar (S1, S2, and selectable chart in Analysis)
   ========================================================================== */

window.GHU = window.GHU || {};

(function (GHU) {
  const CALC = GHU.CALC;

  const PALETTE = {
    forest: '#1E2F26',
    olive: '#5E7051',
    oliveSoft: 'rgba(94, 112, 81, 0.85)',
    pass: '#2F6448',
    passSoft: 'rgba(47, 100, 72, 0.88)',
    fail: '#A3423B',
    failSoft: 'rgba(163, 66, 59, 0.88)',
    amber: '#C77D1A',
    amberSoft: 'rgba(199, 125, 26, 0.86)',
    sand: '#DFD5C5',
    grid: 'rgba(30, 47, 38, 0.08)',
    ink: '#1D231F',
    muted: '#666B63',
  };

  const instances = {};

  function applyDefaults() {
    if (typeof window.Chart === 'undefined') return;
    window.Chart.defaults.font.family = "'IBM Plex Sans Arabic', 'Cairo', system-ui, sans-serif";
    window.Chart.defaults.font.size = 11.5;
    window.Chart.defaults.color = PALETTE.muted;
    window.Chart.defaults.plugins.tooltip.rtl = true;
    window.Chart.defaults.plugins.tooltip.textDirection = 'rtl';
    window.Chart.defaults.plugins.tooltip.backgroundColor = PALETTE.forest;
    window.Chart.defaults.plugins.tooltip.titleColor = '#FAF8F3';
    window.Chart.defaults.plugins.tooltip.bodyColor = '#E9EDE4';
    window.Chart.defaults.plugins.tooltip.padding = 10;
    window.Chart.defaults.plugins.tooltip.cornerRadius = 10;
  }

  function truncate(str, max = 14) {
    if (!str) return '';
    return str.length > max ? str.slice(0, max - 1) + '…' : str;
  }

  const passLinePlugin = {
    id: 'ghuPassLine',
    afterDatasetsDraw(chart, args, opts) {
      if (!opts || typeof opts.value !== 'number') return;
      const yScale = chart.scales.y;
      const { ctx, chartArea } = chart;
      if (!yScale || !chartArea) return;
      const y = yScale.getPixelForValue(opts.value);
      if (y < chartArea.top || y > chartArea.bottom) return;

      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = opts.color || PALETTE.fail;
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();
      ctx.setLineDash([]);

      if (opts.label) {
        ctx.font = "700 10px 'IBM Plex Sans Arabic', sans-serif";
        const w = ctx.measureText(opts.label).width + 10;
        const x = chartArea.left + 4;
        const by = Math.max(chartArea.top + 2, y - 18);
        ctx.fillStyle = '#FAF8F3';
        ctx.strokeStyle = opts.color || PALETTE.fail;
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, by, w, 16, 5);
        else ctx.rect(x, by, w, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = opts.color || PALETTE.fail;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(opts.label, x + w / 2, by + 8.5);
      }
      ctx.restore();
    },
  };

  function toggleEmpty(prefix, isEmpty, message) {
    const emptyEl = document.getElementById(`${prefix}-empty`);
    const wrapEl = document.getElementById(`${prefix}-wrap`);
    if (emptyEl) {
      emptyEl.hidden = !isEmpty;
      if (isEmpty && message) {
        const p = emptyEl.querySelector('p');
        if (p) p.textContent = message;
      }
    }
    if (wrapEl) wrapEl.hidden = isEmpty;
  }

  function destroy(key) {
    if (instances[key]) {
      instances[key].destroy();
      instances[key] = null;
    }
  }

  function renderOrUpdateComparisonChart(key, canvasId, emptyPrefix, yearAnalysis) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    if (typeof window.Chart === 'undefined') {
      toggleEmpty(emptyPrefix, true, 'تعذر تحميل Chart.js — تحقق من الاتصال بالإنترنت.');
      return;
    }

    const s1 = yearAnalysis.s1;
    const s2 = yearAnalysis.s2;
    const hasAny = s1.rawGpa !== null || s2.rawGpa !== null;
    if (!hasAny) {
      destroy(key);
      toggleEmpty(emptyPrefix, true, 'أدخل علامات S1 أو S2 لعرض مخطط المقارنة.');
      return;
    }

    toggleEmpty(emptyPrefix, false);

    const labels = ['السداسي S1', 'السداسي S2'];
    const data = [s1.gpa ?? 0, s2.gpa ?? 0];
    const flags = [
      s1.gpa === null ? 'missing' : s1.isComplete ? (s1.gpa >= 10 - 1e-9 ? 'pass' : 'fail') : 'partial',
      s2.gpa === null ? 'missing' : s2.isComplete ? (s2.gpa >= 10 - 1e-9 ? 'pass' : 'fail') : 'partial',
    ];

    if (yearAnalysis.annualReady) {
      labels.push('المعدل السنوي');
      data.push(yearAnalysis.annualGpa);
      flags.push(yearAnalysis.annualStatus);
    }

    const bgColors = flags.map((f) => {
      if (f === 'pass') return PALETTE.passSoft;
      if (f === 'fail') return PALETTE.failSoft;
      if (f === 'partial') return PALETTE.amberSoft;
      return 'rgba(207, 194, 174, 0.35)';
    });

    const config = {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'المعدل من 20',
            data,
            backgroundColor: bgColors,
            borderRadius: 10,
            maxBarThickness: 58,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 380 },
        scales: {
          y: {
            min: 0,
            max: 20,
            ticks: { stepSize: 5 },
            grid: { color: PALETTE.grid },
            border: { display: false },
          },
          x: {
            ticks: { color: PALETTE.ink, font: { weight: '700', size: 11.5 } },
            grid: { display: false },
            border: { display: false },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => {
                const f = flags[item.dataIndex];
                if (f === 'missing') return ' لم تُدخل علامات هذا السداسي بعد';
                const suffix = f === 'partial' ? ' (مؤقت — غير مكتمل)' : '';
                return ` المعدل: ${CALC.formatScore(item.raw)} / 20${suffix}`;
              },
            },
          },
          ghuPassLine: { value: 10, color: PALETTE.fail, label: 'النجاح 10' },
        },
      },
      plugins: [passLinePlugin],
    };

    if (instances[key]) {
      instances[key].data = config.data;
      instances[key].options.plugins.tooltip.callbacks = config.options.plugins.tooltip.callbacks;
      instances[key].update();
    } else {
      instances[key] = new window.Chart(canvas, config);
    }
  }

  function renderSemesterBarChart(key, canvasId, emptyPrefix, semAnalysis) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    if (typeof window.Chart === 'undefined') {
      toggleEmpty(emptyPrefix, true, 'تعذر تحميل Chart.js.');
      return;
    }

    const completed = semAnalysis.modules.filter((m) => m.isComplete);
    if (completed.length === 0) {
      destroy(key);
      toggleEmpty(
        emptyPrefix,
        true,
        semAnalysis.totalModules === 0
          ? `أضف مقاييس ${semAnalysis.shortLabel} لعرض المخطط.`
          : `أكمل علامة مقياس واحد على الأقل في ${semAnalysis.shortLabel}.`
      );
      return;
    }

    toggleEmpty(emptyPrefix, false);

    // Adjust scroll width gracefully on mobile if > 6 modules
    const innerScroll = canvas.parentElement;
    if (innerScroll && innerScroll.classList.contains('chart-scroll-inner')) {
      innerScroll.style.minWidth = completed.length > 5 ? `${completed.length * 64}px` : '100%';
    }

    const labels = completed.map((m) => truncate(m.name, 13));
    const fullNames = completed.map((m) => m.name);
    const data = completed.map((m) => m.average);
    const colors = completed.map((m) => (m.status === 'fail' ? PALETTE.failSoft : PALETTE.passSoft));

    const config = {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'المعدل',
            data,
            backgroundColor: colors,
            borderRadius: 8,
            maxBarThickness: 42,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 360 },
        scales: {
          y: {
            min: 0,
            max: 20,
            ticks: { stepSize: 5 },
            grid: { color: PALETTE.grid },
            border: { display: false },
          },
          x: {
            ticks: { color: PALETTE.ink, font: { size: 10.5, weight: '600' }, maxRotation: 24 },
            grid: { display: false },
            border: { display: false },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => fullNames[items[0].dataIndex] || '',
              label: (item) => {
                const m = completed[item.dataIndex];
                return [
                  ` المعدل: ${CALC.formatScore(m.average)} / 20 (${m.statusLabel})`,
                  ` النوع: ${m.evalShortLabel} · المعامل: ${CALC.formatCoeff(m.coeff)}`,
                ];
              },
            },
          },
          ghuPassLine: { value: 10, color: PALETTE.fail, label: '10/20' },
        },
      },
      plugins: [passLinePlugin],
    };

    if (instances[key]) {
      instances[key].data = config.data;
      instances[key].options.plugins.tooltip.callbacks = config.options.plugins.tooltip.callbacks;
      instances[key].update();
    } else {
      instances[key] = new window.Chart(canvas, config);
    }
  }

  function renderStatusDoughnut(key, canvasId, emptyPrefix, legendId, yearAnalysis) {
    const canvas = document.getElementById(canvasId);
    const legendEl = document.getElementById(legendId);
    if (!canvas) return;
    if (typeof window.Chart === 'undefined') {
      toggleEmpty(emptyPrefix, true, 'تعذر تحميل Chart.js.');
      return;
    }

    if (yearAnalysis.totalModules === 0) {
      destroy(key);
      toggleEmpty(emptyPrefix, true, 'أضف مقاييسك لعرض توزيع النجاح والرسوب.');
      if (legendEl) legendEl.innerHTML = '';
      return;
    }

    toggleEmpty(emptyPrefix, false);

    const items = [
      { label: 'ناجحة (≥ 10)', value: yearAnalysis.passingCount, color: PALETTE.pass },
      { label: 'راسبة (< 10)', value: yearAnalysis.failingCount, color: PALETTE.fail },
      { label: 'غير مكتملة', value: yearAnalysis.incompleteCount, color: PALETTE.amberSoft },
    ];

    const config = {
      type: 'doughnut',
      data: {
        labels: items.map((i) => i.label),
        datasets: [
          {
            data: items.map((i) => i.value),
            backgroundColor: items.map((i) => i.color),
            borderColor: '#FFFFFF',
            borderWidth: 3,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '65%',
        animation: { duration: 400 },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => {
                const pct = Math.round((item.raw / yearAnalysis.totalModules) * 100);
                return ` ${item.label}: ${item.raw} (${pct}%)`;
              },
            },
          },
        },
      },
    };

    if (instances[key]) {
      instances[key].data = config.data;
      instances[key].update();
    } else {
      instances[key] = new window.Chart(canvas, config);
    }

    if (legendEl) {
      legendEl.innerHTML = items
        .map((i) => {
          const pct = Math.round((i.value / yearAnalysis.totalModules) * 100);
          return `
            <div class="legend-row">
              <span class="legend-dot" style="background:${i.color}"></span>
              <span class="legend-name">${i.label}</span>
              <strong>${i.value} <small>(${pct}%)</small></strong>
            </div>
          `;
        })
        .join('');
    }
  }

  function updateForPage(page, yearAnalysis, analysisChartSem = 's1') {
    applyDefaults();
    if (page === 'dashboard') {
      renderOrUpdateComparisonChart('dashComp', 'chart-dash-compare', 'chart-dash-compare', yearAnalysis);
    } else if (page === 's1') {
      renderSemesterBarChart('s1Bar', 'chart-s1-bar', 'chart-s1-bar', yearAnalysis.s1);
    } else if (page === 's2') {
      renderSemesterBarChart('s2Bar', 'chart-s2-bar', 'chart-s2-bar', yearAnalysis.s2);
    } else if (page === 'annual') {
      renderOrUpdateComparisonChart('annualComp', 'chart-annual-compare', 'chart-annual-compare', yearAnalysis);
    } else if (page === 'analysis') {
      renderOrUpdateComparisonChart('analysisComp', 'chart-analysis-compare', 'chart-analysis-compare', yearAnalysis);
      renderStatusDoughnut('yearDoughnut', 'chart-year-doughnut', 'chart-year-doughnut', 'chart-year-doughnut-legend', yearAnalysis);
      const targetSem = analysisChartSem === 's2' ? yearAnalysis.s2 : yearAnalysis.s1;
      renderSemesterBarChart('analysisSemBar', 'chart-analysis-sem-bar', 'chart-analysis-sem-bar', targetSem);
    }
  }

  function resizeAll() {
    Object.values(instances).forEach((inst) => {
      if (inst && typeof inst.resize === 'function') inst.resize();
    });
  }

  GHU.CHARTS = { updateForPage, resizeAll };
})(window.GHU);

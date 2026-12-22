/* ==========================================================================
   GHU Student — Interactive Chart.js Visualizations
   4 Live Charts:
     1. Bar Chart: Module Averages (with 10/20 passing threshold line)
     2. Doughnut Chart: Distribution of Passing / Failing / Incomplete Modules
     3. Line/Area Chart: Student Performance Trend vs Semester GPA line
     4. Coefficients & Impact Chart: Toggle between Coeff % and Weighted Points
   ========================================================================== */

window.GHU = window.GHU || {};

(function (GHU) {
  const CALC = GHU.CALC;

  const PALETTE = {
    forest: '#1E2F26',
    olive: '#5E7051',
    oliveLight: '#8EA07E',
    oliveSoft: 'rgba(94, 112, 81, 0.16)',
    pass: '#35664B',
    passSoft: 'rgba(53, 102, 75, 0.86)',
    excellent: '#1E5641',
    fail: '#A3423B',
    failSoft: 'rgba(163, 66, 59, 0.86)',
    incomplete: '#B8A68E',
    incompleteSoft: 'rgba(184, 166, 142, 0.42)',
    amber: '#B5842C',
    sand: '#DFD5C5',
    grid: 'rgba(30, 47, 38, 0.08)',
    ink: '#1F2420',
    muted: '#666B63',
  };

  let instances = {
    bar: null,
    doughnut: null,
    line: null,
    impact: null,
  };

  let currentImpactMode = 'coeff'; // 'coeff' | 'weighted'

  function truncateLabel(text, max = 16) {
    if (!text) return '';
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  }

  function applyGlobalDefaults() {
    if (typeof window.Chart === 'undefined') return;
    window.Chart.defaults.font.family = "'IBM Plex Sans Arabic', 'Cairo', system-ui, sans-serif";
    window.Chart.defaults.font.size = 12;
    window.Chart.defaults.color = PALETTE.muted;
    window.Chart.defaults.plugins.tooltip.rtl = true;
    window.Chart.defaults.plugins.tooltip.textDirection = 'rtl';
    window.Chart.defaults.plugins.tooltip.backgroundColor = PALETTE.forest;
    window.Chart.defaults.plugins.tooltip.titleColor = '#FAF8F3';
    window.Chart.defaults.plugins.tooltip.bodyColor = '#E9EDE4';
    window.Chart.defaults.plugins.tooltip.padding = 12;
    window.Chart.defaults.plugins.tooltip.cornerRadius = 12;
    window.Chart.defaults.plugins.tooltip.displayColors = true;
    window.Chart.defaults.plugins.tooltip.boxPadding = 5;
  }

  /* Custom plugin: horizontal dashed reference line (e.g., 10/20 threshold or GPA) */
  const horizontalLinePlugin = {
    id: 'ghuHorizontalLine',
    afterDatasetsDraw(chart, args, pluginOptions) {
      if (!pluginOptions || typeof pluginOptions.value !== 'number') return;
      const yScale = chart.scales.y;
      if (!yScale) return;
      const { ctx, chartArea } = chart;
      if (!chartArea) return;
      const y = yScale.getPixelForValue(pluginOptions.value);
      if (y < chartArea.top || y > chartArea.bottom) return;

      ctx.save();
      ctx.beginPath();
      ctx.setLineDash(pluginOptions.dash || [6, 5]);
      ctx.lineWidth = pluginOptions.lineWidth || 1.5;
      ctx.strokeStyle = pluginOptions.color || PALETTE.fail;
      ctx.moveTo(chartArea.left, y);
      ctx.lineTo(chartArea.right, y);
      ctx.stroke();

      if (pluginOptions.label) {
        ctx.setLineDash([]);
        ctx.font = "600 11px 'IBM Plex Sans Arabic', sans-serif";
        const text = pluginOptions.label;
        const textWidth = ctx.measureText(text).width;
        const padX = 7;
        const boxW = textWidth + padX * 2;
        const boxH = 20;
        const bx = pluginOptions.align === 'right' ? chartArea.right - boxW - 4 : chartArea.left + 4;
        const by = Math.max(chartArea.top + 2, y - boxH - 4);

        ctx.fillStyle = pluginOptions.badgeBg || '#FAF8F3';
        ctx.strokeStyle = pluginOptions.color || PALETTE.fail;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx, by, boxW, boxH, 6) : ctx.rect(bx, by, boxW, boxH);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = pluginOptions.color || PALETTE.fail;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + boxW / 2, by + boxH / 2 + 0.5);
      }
      ctx.restore();
    },
  };

  /* Custom plugin: centered KPI inside Doughnut */
  const doughnutCenterPlugin = {
    id: 'ghuDoughnutCenter',
    afterDraw(chart, args, pluginOptions) {
      if (!pluginOptions || pluginOptions.total === undefined) return;
      const meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data || !meta.data.length) return;
      const { x, y } = meta.data[0];
      const { ctx } = chart;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = "700 28px 'Cairo', 'IBM Plex Sans Arabic', sans-serif";
      ctx.fillStyle = PALETTE.forest;
      ctx.fillText(String(pluginOptions.total), x, y - 8);
      ctx.font = "500 12px 'IBM Plex Sans Arabic', sans-serif";
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(pluginOptions.caption || 'مقياس', x, y + 16);
      ctx.restore();
    },
  };

  function toggleEmptyState(chartKey, isEmpty, message) {
    const emptyEl = document.getElementById(`chart-${chartKey}-empty`);
    const wrapEl = document.getElementById(`chart-${chartKey}-wrap`);
    if (!emptyEl || !wrapEl) return;
    if (isEmpty) {
      emptyEl.hidden = false;
      wrapEl.hidden = true;
      if (message) {
        const p = emptyEl.querySelector('p');
        if (p) p.textContent = message;
      }
    } else {
      emptyEl.hidden = true;
      wrapEl.hidden = false;
    }
  }

  function destroyInstance(key) {
    if (instances[key]) {
      instances[key].destroy();
      instances[key] = null;
    }
  }

  /* 1. Bar Chart: Average per Module */
  function renderBarChart(analysis) {
    const canvas = document.getElementById('chart-bar');
    if (!canvas) return;
    const completed = analysis.modules.filter((m) => m.isComplete);

    if (completed.length === 0) {
      destroyInstance('bar');
      toggleEmptyState(
        'bar',
        true,
        analysis.totalModules === 0
          ? 'أضف مقاييسك لعرض مخطط المعدلات.'
          : 'أكمل إدخال علامتي TD والامتحان لمقياس واحد على الأقل.'
      );
      return;
    }

    toggleEmptyState('bar', false);

    const labels = completed.map((m) => truncateLabel(m.name, 18));
    const fullNames = completed.map((m) => m.name);
    const data = completed.map((m) => m.average);
    const bgColors = completed.map((m) =>
      m.status === 'fail' ? PALETTE.failSoft : m.average >= 14 ? PALETTE.excellent : PALETTE.passSoft
    );
    const borderColors = completed.map((m) =>
      m.status === 'fail' ? PALETTE.fail : m.average >= 14 ? '#163F30' : PALETTE.pass
    );

    const config = {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'معدل المقياس',
            data,
            backgroundColor: bgColors,
            borderColor: borderColors,
            borderWidth: 1.5,
            borderRadius: { topLeft: 10, topRight: 10, bottomLeft: 2, bottomRight: 2 },
            borderSkipped: false,
            maxBarThickness: 48,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 450, easing: 'easeOutQuart' },
        scales: {
          y: {
            min: 0,
            max: 20,
            ticks: { stepSize: 4, color: PALETTE.muted },
            grid: { color: PALETTE.grid, drawBorder: false },
            border: { display: false },
          },
          x: {
            ticks: { color: PALETTE.ink, font: { weight: '500', size: 11.5 }, maxRotation: 28, minRotation: 0 },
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
                const mod = completed[item.dataIndex];
                return [
                  ` المعدل: ${CALC.formatScore(mod.average)} / 20`,
                  ` المعامل: ${CALC.formatCoeff(mod.coeff)} · الحالة: ${mod.statusLabel}`,
                  ` TD: ${CALC.formatScore(mod.td)} · الامتحان: ${CALC.formatScore(mod.exam)}`,
                ];
              },
            },
          },
          ghuHorizontalLine: {
            value: 10,
            color: PALETTE.fail,
            badgeBg: '#FAF8F3',
            label: 'عتبة النجاح 10',
            dash: [6, 5],
            align: 'left',
          },
        },
      },
      plugins: [horizontalLinePlugin],
    };

    if (instances.bar) {
      instances.bar.data = config.data;
      instances.bar.options.plugins.tooltip.callbacks = config.options.plugins.tooltip.callbacks;
      instances.bar.update();
    } else {
      instances.bar = new window.Chart(canvas, config);
    }
  }

  /* 2. Doughnut Chart: Passing / Failing / Incomplete */
  function renderDoughnutChart(analysis) {
    const canvas = document.getElementById('chart-doughnut');
    const legendEl = document.getElementById('chart-doughnut-legend');
    if (!canvas) return;

    if (analysis.totalModules === 0) {
      destroyInstance('doughnut');
      toggleEmptyState('doughnut', true, 'أضف مقاييسك لعرض توزيع النجاح والرسوب.');
      if (legendEl) legendEl.innerHTML = '';
      return;
    }

    toggleEmptyState('doughnut', false);

    const items = [
      { label: 'ناجحة (≥ 10)', value: analysis.passingCount, color: PALETTE.pass },
      { label: 'تحتاج تحسين (< 10)', value: analysis.failingCount, color: PALETTE.fail },
      { label: 'غير مكتملة', value: analysis.incompleteCount, color: PALETTE.sand },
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
            hoverOffset: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        animation: { duration: 480, easing: 'easeOutQuart' },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => {
                const count = item.raw;
                const pct = analysis.totalModules > 0 ? Math.round((count / analysis.totalModules) * 100) : 0;
                return ` ${item.label}: ${count} مقياس (${pct}%)`;
              },
            },
          },
          ghuDoughnutCenter: {
            total: analysis.totalModules,
            caption: analysis.totalModules === 1 ? 'مقياس واحد' : analysis.totalModules === 2 ? 'مقياسان' : 'مقاييس',
          },
        },
      },
      plugins: [doughnutCenterPlugin],
    };

    if (instances.doughnut) {
      instances.doughnut.data = config.data;
      instances.doughnut.options.plugins.ghuDoughnutCenter.total = analysis.totalModules;
      instances.doughnut.options.plugins.ghuDoughnutCenter.caption =
        analysis.totalModules === 1 ? 'مقياس واحد' : analysis.totalModules === 2 ? 'مقياسان' : 'مقاييس';
      instances.doughnut.update();
    } else {
      instances.doughnut = new window.Chart(canvas, config);
    }

    if (legendEl) {
      legendEl.innerHTML = items
        .map((item) => {
          const pct = analysis.totalModules > 0 ? Math.round((item.value / analysis.totalModules) * 100) : 0;
          return `
            <div class="chart-legend-item">
              <span class="chart-legend-dot" style="background:${item.color}"></span>
              <span class="chart-legend-name">${item.label}</span>
              <strong class="chart-legend-val">${item.value} <span>(${pct}%)</span></strong>
            </div>
          `;
        })
        .join('');
    }
  }

  /* 3. Line/Area Chart: Student Level Curve across Modules */
  function renderLineChart(analysis) {
    const canvas = document.getElementById('chart-line');
    if (!canvas) return;
    const completed = analysis.modules.filter((m) => m.isComplete);

    if (completed.length < 2) {
      destroyInstance('line');
      toggleEmptyState(
        'line',
        true,
        completed.length === 0
          ? 'أدخل علامات مقاييسك لرسم منحنى المستوى الأكاديمي.'
          : 'أكمل مقياساً إضافياً على الأقل لرسم منحنى المقارنة.'
      );
      return;
    }

    toggleEmptyState('line', false);

    const labels = completed.map((m) => truncateLabel(m.name, 15));
    const fullNames = completed.map((m) => m.name);
    const values = completed.map((m) => m.average);
    const pointColors = completed.map((m) => (m.status === 'fail' ? PALETTE.fail : PALETTE.forest));

    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 260);
    gradient.addColorStop(0, 'rgba(94, 112, 81, 0.28)');
    gradient.addColorStop(1, 'rgba(94, 112, 81, 0.01)');

    const config = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'المعدل',
            data: values,
            borderColor: PALETTE.olive,
            backgroundColor: gradient,
            borderWidth: 2.5,
            fill: true,
            tension: 0.36,
            pointRadius: 5.5,
            pointHoverRadius: 8,
            pointBackgroundColor: pointColors,
            pointBorderColor: '#FFFFFF',
            pointBorderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 480, easing: 'easeOutQuart' },
        scales: {
          y: {
            min: 0,
            max: 20,
            ticks: { stepSize: 4, color: PALETTE.muted },
            grid: { color: PALETTE.grid, drawBorder: false },
            border: { display: false },
          },
          x: {
            ticks: { color: PALETTE.ink, font: { size: 11.5 }, maxRotation: 25, minRotation: 0 },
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
                const mod = completed[item.dataIndex];
                const diff = analysis.rawSemesterGpa !== null ? mod.rawAverage - analysis.rawSemesterGpa : 0;
                const sign = diff >= 0 ? '+' : '';
                return [
                  ` معدل المقياس: ${CALC.formatScore(mod.average)} / 20`,
                  ` الفرق عن المعدل السداسي: ${sign}${CALC.formatScore(diff)}`,
                ];
              },
            },
          },
          ghuHorizontalLine:
            analysis.semesterGpa !== null
              ? {
                  value: analysis.semesterGpa,
                  color: PALETTE.amber,
                  badgeBg: '#FBF3E2',
                  label: `المعدل السداسي ${CALC.formatScore(analysis.semesterGpa)}`,
                  dash: [5, 4],
                  align: 'right',
                }
              : null,
        },
      },
      plugins: [horizontalLinePlugin],
    };

    if (instances.line) {
      instances.line.data = config.data;
      instances.line.options.plugins.tooltip.callbacks = config.options.plugins.tooltip.callbacks;
      instances.line.options.plugins.ghuHorizontalLine = config.options.plugins.ghuHorizontalLine;
      instances.line.update();
    } else {
      instances.line = new window.Chart(canvas, config);
    }
  }

  /* 4. Impact & Coefficient Distribution Chart */
  function renderImpactChart(analysis) {
    const canvas = document.getElementById('chart-impact');
    if (!canvas) return;

    const showWeighted = currentImpactMode === 'weighted';
    const items = showWeighted
      ? analysis.modules.filter((m) => m.isComplete).sort((a, b) => b.weightedPoints - a.weightedPoints)
      : [...analysis.modules].sort((a, b) => b.coeff - a.coeff);

    if (items.length === 0) {
      destroyInstance('impact');
      toggleEmptyState(
        'impact',
        true,
        showWeighted
          ? 'أكمل علامات مقياس واحد على الأقل لعرض النقاط المرجحة.'
          : 'أضف مقاييسك لعرض توزيع المعاملات وتأثيرها.'
      );
      return;
    }

    toggleEmptyState('impact', false);

    const labels = items.map((m) => truncateLabel(m.name, 20));
    const fullNames = items.map((m) => m.name);
    const data = showWeighted
      ? items.map((m) => m.weightedDisplay)
      : items.map((m) => Number(m.coeffSharePct.toFixed(1)));

    const maxCoeff = Math.max(...items.map((m) => m.coeff), 1);
    const colors = items.map((m) => {
      if (showWeighted) {
        return m.status === 'fail' ? PALETTE.failSoft : PALETTE.olive;
      }
      const ratio = m.coeff / maxCoeff;
      return ratio >= 0.9 ? PALETTE.forest : ratio >= 0.6 ? PALETTE.olive : PALETTE.oliveLight;
    });

    const config = {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: showWeighted ? 'النقاط المرجحة (المعدل × المعامل)' : 'الوزن النسبي من المعدل (%)',
            data,
            backgroundColor: colors,
            borderRadius: 8,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 450, easing: 'easeOutQuart' },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              color: PALETTE.muted,
              callback: (v) => (showWeighted ? v : v + '%'),
            },
            grid: { color: PALETTE.grid, drawBorder: false },
            border: { display: false },
          },
          y: {
            ticks: { color: PALETTE.ink, font: { weight: '500', size: 11.5 } },
            grid: { display: false },
            border: { display: false },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (tItems) => fullNames[tItems[0].dataIndex] || '',
              label: (item) => {
                const m = items[item.dataIndex];
                if (showWeighted) {
                  return [
                    ` النقاط المرجحة: ${CALC.formatScore(m.weightedDisplay)} نقطة`,
                    ` الحساب: ${CALC.formatScore(m.average)} × ${CALC.formatCoeff(m.coeff)}`,
                    ` التأثير في المعدل المكتمل: ${m.completedSharePct.toFixed(1)}%`,
                  ];
                }
                return [
                  ` المعامل: ${CALC.formatCoeff(m.coeff)}`,
                  ` نسبة التأثير من إجمالي المعاملات: ${m.coeffSharePct.toFixed(1)}%`,
                  m.isComplete ? ` المعدل الحالي: ${CALC.formatScore(m.average)} / 20` : ' الحالة: غير مكتمل',
                ];
              },
            },
          },
        },
      },
    };

    if (instances.impact) {
      instances.impact.data = config.data;
      instances.impact.options.scales.x.ticks.callback = config.options.scales.x.ticks.callback;
      instances.impact.options.plugins.tooltip.callbacks = config.options.plugins.tooltip.callbacks;
      instances.impact.update();
    } else {
      instances.impact = new window.Chart(canvas, config);
    }
  }

  function updateAll(analysis) {
    if (typeof window.Chart === 'undefined') {
      ['bar', 'doughnut', 'line', 'impact'].forEach((key) => {
        toggleEmptyState(key, true, 'تعذر تحميل مكتبة Chart.js — تحقق من اتصال الإنترنت ثم أعد التحميل.');
      });
      return;
    }
    applyGlobalDefaults();
    renderBarChart(analysis);
    renderDoughnutChart(analysis);
    renderLineChart(analysis);
    renderImpactChart(analysis);
  }

  function setImpactMode(mode, analysis) {
    currentImpactMode = mode === 'weighted' ? 'weighted' : 'coeff';
    if (analysis && typeof window.Chart !== 'undefined') {
      renderImpactChart(analysis);
    }
  }

  function resizeAll() {
    Object.values(instances).forEach((inst) => {
      if (inst && typeof inst.resize === 'function') inst.resize();
    });
  }

  GHU.CHARTS = {
    updateAll,
    setImpactMode,
    resizeAll,
  };
})(window.GHU);

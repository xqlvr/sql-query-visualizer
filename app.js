/* ==========================================================================
   SQL Query Visualizer — In-Memory Relational Engine & Execution Pipeline
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_KEY = 'sqlv_workspace_v1';
  const THEME_KEY = 'sqlv_theme_v1';
  const SOUND_KEY = 'sqlv_sound_v1';

  /* ---------- Relational Sample Dataset ---------- */
  const DB = {
    customers: [
      { id: 1, name: 'Nadia Putri', tier: 'enterprise', country: 'ID' },
      { id: 2, name: 'Raka Pratama', tier: 'growth', country: 'ID' },
      { id: 3, name: 'Elena Tan', tier: 'enterprise', country: 'SG' },
      { id: 4, name: 'Kenji Sato', tier: 'starter', country: 'JP' },
      { id: 5, name: 'Maya Lin', tier: 'growth', country: 'MY' }
    ],
    products: [
      { id: 101, sku: 'CLOUD-PRO', category: 'Compute', unit_price: 240 },
      { id: 102, sku: 'DB-CLUSTER', category: 'Storage', unit_price: 420 },
      { id: 103, sku: 'EDGE-CDN', category: 'Network', unit_price: 95 },
      { id: 104, sku: 'AI-GATEWAY', category: 'Compute', unit_price: 310 }
    ],
    orders: [
      { id: 501, customer_id: 1, product_id: 102, qty: 2, total: 840, status: 'paid' },
      { id: 502, customer_id: 2, product_id: 101, qty: 1, total: 240, status: 'paid' },
      { id: 503, customer_id: 3, product_id: 104, qty: 3, total: 930, status: 'paid' },
      { id: 504, customer_id: 1, product_id: 103, qty: 4, total: 380, status: 'paid' },
      { id: 505, customer_id: 4, product_id: 103, qty: 1, total: 95, status: 'pending' },
      { id: 506, customer_id: 5, product_id: 101, qty: 2, total: 480, status: 'paid' },
      { id: 507, customer_id: 3, product_id: 102, qty: 1, total: 420, status: 'refunded' },
      { id: 508, customer_id: 2, product_id: 104, qty: 1, total: 310, status: 'paid' }
    ]
  };

  const PRESETS = {
    'tier-revenue': `SELECT customers.tier, COUNT(orders.id) AS order_count, SUM(orders.total) AS revenue, AVG(orders.total) AS avg_ticket
FROM orders
INNER JOIN customers ON orders.customer_id = customers.id
WHERE orders.status = 'paid'
GROUP BY customers.tier
ORDER BY revenue DESC
LIMIT 5`,
    'join-orders': `SELECT orders.id, customers.name, customers.tier, orders.total, orders.status
FROM orders
INNER JOIN customers ON orders.customer_id = customers.id
WHERE orders.total >= 300
ORDER BY orders.total DESC
LIMIT 10`,
    'category-margin': `SELECT products.category, COUNT(orders.id) AS units_sold, SUM(orders.total) AS gross_sales
FROM orders
INNER JOIN products ON orders.product_id = products.id
WHERE orders.status != 'refunded'
GROUP BY products.category
ORDER BY gross_sales DESC`,
    'top-customers': `SELECT customers.name, customers.country, SUM(orders.total) AS lifetime_spend
FROM orders
INNER JOIN customers ON orders.customer_id = customers.id
WHERE orders.status = 'paid'
GROUP BY customers.name
ORDER BY lifetime_spend DESC
LIMIT 3`
  };

  const Sound = {
    ctx: null,
    enabled: true,
    init() {
      try {
        const s = localStorage.getItem(SOUND_KEY);
        if (s !== null) this.enabled = s === 'true';
      } catch (_) {}
      this.sync();
    },
    play(kind) {
      if (!this.enabled) return;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.type = kind === 'error' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(kind === 'run' ? 580 : kind === 'error' ? 200 : 480, now);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.09);
    },
    toggle() {
      this.enabled = !this.enabled;
      try { localStorage.setItem(SOUND_KEY, String(this.enabled)); } catch (_) {}
      this.sync();
      if (this.enabled) this.play('click');
    },
    sync() {
      const btn = document.getElementById('btn-sound');
      const icon = document.getElementById('sound-icon');
      if (btn) btn.setAttribute('aria-pressed', String(this.enabled));
      if (icon) icon.setAttribute('data-lucide', this.enabled ? 'volume-2' : 'volume-x');
      refreshIcons();
    }
  };

  const state = {
    sql: PRESETS['tier-revenue'],
    stages: [],
    activeStageIdx: 0,
    tableView: false
  };

  let pipelineChart = null;

  const els = {
    presetSelect: document.getElementById('preset-select'),
    sqlEditor: document.getElementById('sql-editor'),
    sqlError: document.getElementById('sql-error'),
    queryLatency: document.getElementById('query-latency'),
    schemaSvg: document.getElementById('schema-svg'),
    pipelineTrack: document.getElementById('pipeline-track'),
    stageKicker: document.getElementById('stage-kicker'),
    stageTitle: document.getElementById('stage-title'),
    stageRowBadge: document.getElementById('stage-row-badge'),
    stageExplanation: document.getElementById('stage-explanation'),
    stageTableWrap: document.getElementById('stage-table-wrap'),
    chartWrap: document.getElementById('chart-wrap'),
    chartTable: document.getElementById('chart-table'),
    btnToggleTable: document.getElementById('btn-toggle-table'),
    confirmModal: document.getElementById('confirm-modal'),
    toastBox: document.getElementById('toast-box')
  };

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function showToast(msg) {
    const d = document.createElement('div');
    d.className = 'toast-pill';
    d.textContent = msg;
    els.toastBox.appendChild(d);
    setTimeout(() => d.remove(), 2500);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Theme ---------- */
  function getEffectiveTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function applyTheme(theme) {
    if (theme === 'dark' || theme === 'light') {
      document.documentElement.setAttribute('data-theme', theme);
      try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const eff = getEffectiveTheme();
    document.getElementById('btn-theme').setAttribute('aria-pressed', String(eff === 'dark'));
    document.getElementById('theme-icon').setAttribute('data-lucide', eff === 'dark' ? 'sun' : 'moon');
    refreshIcons();
    renderSchemaDiagram();
    renderChart();
  }

  /* ---------- SQL Parser & Stage-by-Stage Executor ---------- */
  function parseSQL(raw) {
    const cleaned = raw.replace(/--.*$/gm, '').replace(/;\s*$/, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) throw new Error('SQL statement cannot be empty.');

    const regex = /^SELECT\s+(.+?)\s+FROM\s+([a-zA-Z_][\w]*)(?:\s+(INNER|LEFT)\s+JOIN\s+([a-zA-Z_][\w]*)\s+ON\s+([^\s]+)\s*=\s*([^\s]+))?(?:\s+WHERE\s+(.+?))?(?:\s+GROUP\s+BY\s+([a-zA-Z_][\w.]*))?(?:\s+ORDER\s+BY\s+([a-zA-Z_][\w.]*)(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i;
    const m = cleaned.match(regex);
    if (!m) {
      throw new Error('Could not parse SQL. Use SELECT ... FROM <table> [INNER/LEFT JOIN ... ON a=b] [WHERE ...] [GROUP BY ...] [ORDER BY ... ASC|DESC] [LIMIT N].');
    }

    return {
      selectClause: m[1].trim(),
      fromTable: m[2].toLowerCase(),
      joinType: m[3] ? m[3].toUpperCase() : null,
      joinTable: m[4] ? m[4].toLowerCase() : null,
      joinLeft: m[5] || null,
      joinRight: m[6] || null,
      whereClause: m[7] ? m[7].trim() : null,
      groupBy: m[8] ? m[8].trim() : null,
      orderBy: m[9] ? m[9].trim() : null,
      orderDir: (m[10] || 'ASC').toUpperCase(),
      limit: m[11] ? Number(m[11]) : null
    };
  }

  function prefixRow(tableName, row) {
    const out = {};
    Object.entries(row).forEach(([k, v]) => {
      out[`${tableName}.${k}`] = v;
      if (!(k in out)) out[k] = v;
    });
    return out;
  }

  function resolveCol(row, col) {
    if (col in row) return row[col];
    const short = col.includes('.') ? col.split('.').pop() : col;
    for (const k of Object.keys(row)) {
      if (k.endsWith(`.${short}`)) return row[k];
    }
    return undefined;
  }

  function parseLiteral(tok) {
    const t = tok.trim();
    if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) {
      return t.slice(1, -1);
    }
    if (!Number.isNaN(Number(t))) return Number(t);
    return t;
  }

  function evalCondition(row, cond) {
    const orParts = cond.split(/\s+OR\s+/i);
    return orParts.some((orPart) => {
      const andParts = orPart.split(/\s+AND\s+/i);
      return andParts.every((atom) => {
        const m = atom.trim().match(/^([a-zA-Z_][\w.]*)\s*(=|!=|>=|<=|>|<|LIKE)\s*(.+)$/i);
        if (!m) return true;
        const leftVal = resolveCol(row, m[1]);
        const op = m[2].toUpperCase();
        const rightVal = parseLiteral(m[3]);
        if (op === '=') return leftVal == rightVal;
        if (op === '!=') return leftVal != rightVal;
        if (op === '>') return Number(leftVal) > Number(rightVal);
        if (op === '<') return Number(leftVal) < Number(rightVal);
        if (op === '>=') return Number(leftVal) >= Number(rightVal);
        if (op === '<=') return Number(leftVal) <= Number(rightVal);
        if (op === 'LIKE') {
          const pattern = '^' + String(rightVal).replace(/%/g, '.*').replace(/_/g, '.') + '$';
          return new RegExp(pattern, 'i').test(String(leftVal ?? ''));
        }
        return false;
      });
    });
  }

  function executePipeline(ast) {
    const baseData = DB[ast.fromTable];
    if (!baseData) throw new Error(`Unknown table "${ast.fromTable}". Available: customers, orders, products.`);

    const stages = [];

    // 1. FROM
    let working = baseData.map((r) => prefixRow(ast.fromTable, r));
    stages.push({
      order: 1,
      clause: 'FROM',
      active: true,
      rows: working.map((r) => ({ ...r })),
      explanation: `Loads all ${working.length} base rows from table "${ast.fromTable}".`
    });

    // 2. JOIN
    if (ast.joinTable) {
      const rightData = DB[ast.joinTable];
      if (!rightData) throw new Error(`Unknown JOIN table "${ast.joinTable}".`);
      const joined = [];
      working.forEach((lRow) => {
        const lVal = resolveCol(lRow, ast.joinLeft);
        let matchedAny = false;
        rightData.forEach((rRaw) => {
          const rRow = prefixRow(ast.joinTable, rRaw);
          const rVal = resolveCol(rRow, ast.joinRight);
          if (lVal === rVal) {
            matchedAny = true;
            joined.push({ ...lRow, ...rRow });
          }
        });
        if (!matchedAny && ast.joinType === 'LEFT') {
          joined.push({ ...lRow });
        }
      });
      working = joined;
      stages.push({
        order: 2,
        clause: `${ast.joinType} JOIN`,
        active: true,
        rows: working.map((r) => ({ ...r })),
        explanation: `Combined "${ast.fromTable}" with "${ast.joinTable}" where ${ast.joinLeft} = ${ast.joinRight}, producing ${working.length} rows.`
      });
    } else {
      stages.push({
        order: 2,
        clause: 'JOIN',
        active: false,
        rows: working.map((r) => ({ ...r })),
        explanation: 'No JOIN clause in this query — passes base rows unchanged.'
      });
    }

    // 3. WHERE
    if (ast.whereClause) {
      const before = working.length;
      working = working.filter((r) => evalCondition(r, ast.whereClause));
      stages.push({
        order: 3,
        clause: 'WHERE',
        active: true,
        rows: working.map((r) => ({ ...r })),
        explanation: `Filtered ${before} rows down to ${working.length} rows matching: ${ast.whereClause}.`
      });
    } else {
      stages.push({
        order: 3,
        clause: 'WHERE',
        active: false,
        rows: working.map((r) => ({ ...r })),
        explanation: 'No WHERE filter — all rows advance.'
      });
    }

    // 4. GROUP BY & SELECT projection
    const selectCols = ast.selectClause === '*'
      ? null
      : ast.selectClause.split(',').map((s) => s.trim());

    if (ast.groupBy) {
      const groups = new Map();
      working.forEach((r) => {
        const keyVal = resolveCol(r, ast.groupBy);
        if (!groups.has(keyVal)) groups.set(keyVal, []);
        groups.get(keyVal).push(r);
      });
      const groupedRows = [];
      groups.forEach((bucket, keyVal) => {
        const rowOut = { [ast.groupBy]: keyVal };
        if (selectCols) {
          selectCols.forEach((expr) => {
            const asMatch = expr.match(/^(.+?)\s+AS\s+([a-zA-Z_][\w]*)$/i);
            const rawExpr = asMatch ? asMatch[1].trim() : expr;
            const alias = asMatch ? asMatch[2].trim() : rawExpr;
            const agg = rawExpr.match(/^(COUNT|SUM|AVG|MIN|MAX)\((.+)\)$/i);
            if (agg) {
              const fn = agg[1].toUpperCase();
              const target = agg[2].trim();
              const vals = bucket.map((b) => Number(resolveCol(b, target))).filter((n) => !Number.isNaN(n));
              if (fn === 'COUNT') rowOut[alias] = bucket.length;
              else if (fn === 'SUM') rowOut[alias] = Number(vals.reduce((a, b) => a + b, 0).toFixed(2));
              else if (fn === 'AVG') rowOut[alias] = vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)) : 0;
              else if (fn === 'MIN') rowOut[alias] = vals.length ? Math.min(...vals) : null;
              else if (fn === 'MAX') rowOut[alias] = vals.length ? Math.max(...vals) : null;
            } else {
              rowOut[alias] = resolveCol(bucket[0], rawExpr);
            }
          });
        }
        groupedRows.push(rowOut);
      });
      working = groupedRows;
      stages.push({
        order: 4,
        clause: 'GROUP BY',
        active: true,
        rows: working.map((r) => ({ ...r })),
        explanation: `Collapsed rows into ${working.length} distinct "${ast.groupBy}" buckets and computed aggregates.`
      });
      stages.push({
        order: 5,
        clause: 'SELECT',
        active: true,
        rows: working.map((r) => ({ ...r })),
        explanation: `Projected final ${selectCols ? selectCols.length : 'all'} columns per group.`
      });
    } else {
      stages.push({
        order: 4,
        clause: 'GROUP BY',
        active: false,
        rows: working.map((r) => ({ ...r })),
        explanation: 'No GROUP BY aggregation — row granularity preserved.'
      });

      if (selectCols) {
        working = working.map((r) => {
          const out = {};
          selectCols.forEach((expr) => {
            const asMatch = expr.match(/^(.+?)\s+AS\s+([a-zA-Z_][\w]*)$/i);
            const rawExpr = asMatch ? asMatch[1].trim() : expr;
            const alias = asMatch ? asMatch[2].trim() : rawExpr;
            out[alias] = resolveCol(r, rawExpr);
          });
          return out;
        });
      }
      stages.push({
        order: 5,
        clause: 'SELECT',
        active: true,
        rows: working.map((r) => ({ ...r })),
        explanation: `Projected ${selectCols ? selectCols.length : 'all'} columns across ${working.length} rows.`
      });
    }

    // 6. ORDER BY
    if (ast.orderBy) {
      const dir = ast.orderDir === 'DESC' ? -1 : 1;
      working = [...working].sort((a, b) => {
        const va = resolveCol(a, ast.orderBy);
        const vb = resolveCol(b, ast.orderBy);
        if (va === vb) return 0;
        if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
        return String(va).localeCompare(String(vb)) * dir;
      });
      stages.push({
        order: 6,
        clause: 'ORDER BY',
        active: true,
        rows: working.map((r) => ({ ...r })),
        explanation: `Sorted ${working.length} rows by "${ast.orderBy}" (${ast.orderDir}).`
      });
    } else {
      stages.push({
        order: 6,
        clause: 'ORDER BY',
        active: false,
        rows: working.map((r) => ({ ...r })),
        explanation: 'No ORDER BY — original scan order kept.'
      });
    }

    // 7. LIMIT
    if (typeof ast.limit === 'number') {
      working = working.slice(0, ast.limit);
      stages.push({
        order: 7,
        clause: 'LIMIT',
        active: true,
        rows: working.map((r) => ({ ...r })),
        explanation: `Truncated output to at most ${ast.limit} rows (${working.length} returned).`
      });
    } else {
      stages.push({
        order: 7,
        clause: 'LIMIT',
        active: false,
        rows: working.map((r) => ({ ...r })),
        explanation: 'No LIMIT cap applied.'
      });
    }

    return stages;
  }

  /* ---------- Render SVG Relational Schema Diagram ---------- */
  function renderSchemaDiagram(ast) {
    const svg = els.schemaSvg;
    const st = getComputedStyle(document.documentElement);
    const surf = st.getPropertyValue('--surface').trim() || '#ffffff';
    const text = st.getPropertyValue('--text').trim() || '#1c1917';
    const muted = st.getPropertyValue('--border-strong').trim() || '#c8bca8';
    const accent = st.getPropertyValue('--accent').trim() || '#b45309';
    const blue = st.getPropertyValue('--series-1').trim() || '#257de0';

    const used = new Set();
    if (ast) {
      used.add(ast.fromTable);
      if (ast.joinTable) used.add(ast.joinTable);
    }

    const boxes = [
      { name: 'customers', x: 18, y: 20, cols: ['id (PK)', 'name', 'tier', 'country'] },
      { name: 'orders', x: 210, y: 20, cols: ['id (PK)', 'customer_id (FK)', 'product_id (FK)', 'total, status'] },
      { name: 'products', x: 425, y: 20, cols: ['id (PK)', 'sku', 'category', 'unit_price'] }
    ];

    const parts = [];
    // Join lines
    const custOrderActive = used.has('customers') && used.has('orders');
    const prodOrderActive = used.has('products') && used.has('orders');

    parts.push(`<path d="M 168 62 L 210 62" stroke="${custOrderActive ? accent : muted}" stroke-width="${custOrderActive ? 3 : 1.5}" stroke-dasharray="${custOrderActive ? '' : '4 4'}" fill="none" />`);
    parts.push(`<path d="M 380 82 L 425 82" stroke="${prodOrderActive ? accent : muted}" stroke-width="${prodOrderActive ? 3 : 1.5}" stroke-dasharray="${prodOrderActive ? '' : '4 4'}" fill="none" />`);

    boxes.forEach((b) => {
      const active = used.has(b.name);
      const w = b.name === 'orders' ? 170 : 150;
      const h = 150;
      parts.push(`<rect x="${b.x}" y="${b.y}" width="${w}" height="${h}" rx="6" fill="${surf}" stroke="${active ? accent : muted}" stroke-width="${active ? 2.2 : 1.2}" />`);
      parts.push(`<rect x="${b.x}" y="${b.y}" width="${w}" height="28" rx="6" fill="${active ? accent : blue}" />`);
      parts.push(`<text x="${b.x + 10}" y="${b.y + 18}" fill="#ffffff" font-family="JetBrains Mono, monospace" font-size="11.5" font-weight="700">${b.name}</text>`);
      b.cols.forEach((col, ci) => {
        parts.push(`<text x="${b.x + 10}" y="${b.y + 52 + ci * 24}" fill="${text}" font-family="JetBrains Mono, monospace" font-size="10.5">${escapeHtml(col)}</text>`);
      });
    });

    svg.setAttribute('width', '595');
    svg.setAttribute('height', '192');
    svg.setAttribute('viewBox', '0 0 595 192');
    svg.innerHTML = parts.join('');
  }

  /* ---------- Render Pipeline Track & Stage Snapshot ---------- */
  function renderPipeline() {
    els.pipelineTrack.innerHTML = '';
    state.stages.forEach((st, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = `stage-step ${idx === state.activeStageIdx ? 'active' : ''} ${st.active ? '' : 'skipped'}`;
      btn.setAttribute('aria-selected', String(idx === state.activeStageIdx));
      btn.innerHTML = `
        <span class="step-order">STEP 0${st.order}</span>
        <span class="step-clause">${escapeHtml(st.clause)}</span>
        <span class="step-rows">${st.rows.length} rows</span>`;
      btn.addEventListener('click', () => {
        state.activeStageIdx = idx;
        Sound.play('click');
        renderPipeline();
        renderActiveStageTable();
      });
      els.pipelineTrack.appendChild(btn);
    });
  }

  function renderActiveStageTable() {
    const stage = state.stages[state.activeStageIdx];
    if (!stage) return;

    els.stageKicker.textContent = `Step 0${stage.order} · ${stage.clause}`;
    els.stageTitle.textContent = stage.order === 7 ? 'Final Query Output' : `Intermediate Snapshot after ${stage.clause}`;
    els.stageRowBadge.textContent = `${stage.rows.length} ${stage.rows.length === 1 ? 'row' : 'rows'}`;
    els.stageExplanation.textContent = stage.explanation;

    els.stageTableWrap.innerHTML = '';
    if (stage.rows.length === 0) {
      els.stageTableWrap.innerHTML = '<p style="padding:12px;margin:0;color:var(--text-muted)">0 rows matched at this stage.</p>';
      return;
    }

    const cols = Object.keys(stage.rows[0]).filter((k) => {
      if (stage.order >= 4) return true;
      return k.includes('.');
    });
    const displayCols = cols.length ? cols : Object.keys(stage.rows[0]);

    const tbl = document.createElement('table');
    tbl.className = 'result-table';
    const thead = document.createElement('thead');
    thead.innerHTML = '<tr>' + displayCols.map((c) => `<th>${escapeHtml(c)}</th>`).join('') + '</tr>';
    const tbody = document.createElement('tbody');
    stage.rows.forEach((r) => {
      const tr = document.createElement('tr');
      tr.innerHTML = displayCols.map((c) => `<td>${escapeHtml(r[c] ?? 'NULL')}</td>`).join('');
      tbody.appendChild(tr);
    });
    tbl.appendChild(thead);
    tbl.appendChild(tbody);
    els.stageTableWrap.appendChild(tbl);
  }

  function renderChart() {
    const rows = state.stages.map((s) => ({ clause: s.clause, count: s.rows.length, active: s.active }));

    const tbl = document.createElement('table');
    tbl.className = 'result-table';
    tbl.innerHTML = '<thead><tr><th>Stage</th><th>Status</th><th>Row Count</th></tr></thead><tbody></tbody>';
    const tbody = tbl.querySelector('tbody');
    rows.forEach((r) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeHtml(r.clause)}</td><td>${r.active ? 'Executed' : 'Pass-through'}</td><td>${r.count}</td>`;
      tbody.appendChild(tr);
    });
    els.chartTable.innerHTML = '';
    els.chartTable.appendChild(tbl);

    const canvas = document.getElementById('pipeline-chart');
    if (!canvas || !window.Chart) return;
    if (pipelineChart) { pipelineChart.destroy(); pipelineChart = null; }

    const st = getComputedStyle(document.documentElement);
    const activeCol = st.getPropertyValue('--series-2').trim() || '#f47230';
    const passCol = st.getPropertyValue('--series-1').trim() || '#257de0';
    const textCol = st.getPropertyValue('--text-secondary').trim() || '#57534e';
    const gridCol = st.getPropertyValue('--border').trim() || '#e3dacb';

    pipelineChart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: rows.map((r) => r.clause),
        datasets: [{
          label: 'Rows Surviving Stage',
          data: rows.map((r) => r.count),
          backgroundColor: rows.map((r) => r.active ? activeCol : passCol),
          borderRadius: 4,
          maxBarThickness: 28
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: textCol, font: { family: 'JetBrains Mono, monospace', size: 10.5 } } },
          y: { beginAtZero: true, ticks: { precision: 0, color: textCol, font: { size: 11 } }, grid: { color: gridCol } }
        }
      }
    });
  }

  function runTrace(withSound = false) {
    state.sql = els.sqlEditor.value;
    const t0 = performance.now();
    try {
      const ast = parseSQL(state.sql);
      const stages = executePipeline(ast);
      const elapsed = performance.now() - t0;
      els.sqlError.hidden = true;
      els.queryLatency.textContent = `${elapsed.toFixed(2)} ms`;
      state.stages = stages;
      state.activeStageIdx = stages.length - 1;
      renderSchemaDiagram(ast);
      renderPipeline();
      renderActiveStageTable();
      renderChart();
      saveWorkspace();
      if (withSound) Sound.play('run');
    } catch (err) {
      els.sqlError.textContent = err.message;
      els.sqlError.hidden = false;
      renderSchemaDiagram(null);
      if (withSound) Sound.play('error');
    }
  }

  /* ---------- Persistence & Exports ---------- */
  function saveWorkspace() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ sql: state.sql })); } catch (_) {}
  }

  function loadWorkspace() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d && typeof d.sql === 'string') state.sql = d.sql;
    } catch (_) {}
  }

  function downloadFile(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /* ---------- Events ---------- */
  function bindEvents() {
    document.getElementById('btn-run').addEventListener('click', () => runTrace(true));

    els.presetSelect.addEventListener('change', () => {
      state.sql = PRESETS[els.presetSelect.value] || PRESETS['tier-revenue'];
      els.sqlEditor.value = state.sql;
      runTrace(true);
      showToast('Loaded SQL preset');
    });

    document.getElementById('btn-demo').addEventListener('click', () => {
      els.presetSelect.value = 'tier-revenue';
      state.sql = PRESETS['tier-revenue'];
      els.sqlEditor.value = state.sql;
      runTrace(true);
      showToast('Demo SQL query loaded');
    });

    document.getElementById('btn-format-sql').addEventListener('click', () => {
      const formatted = els.sqlEditor.value
        .replace(/\s+/g, ' ')
        .replace(/\s+(FROM|INNER JOIN|LEFT JOIN|WHERE|GROUP BY|ORDER BY|LIMIT)\s+/gi, (m, kw) => `\n${kw.toUpperCase()} `)
        .trim();
      els.sqlEditor.value = formatted;
      Sound.play('click');
      runTrace(false);
    });

    els.btnToggleTable.addEventListener('click', () => {
      state.tableView = !state.tableView;
      els.btnToggleTable.setAttribute('aria-pressed', String(state.tableView));
      els.chartWrap.hidden = state.tableView;
      els.chartTable.hidden = !state.tableView;
      Sound.play('click');
    });

    document.getElementById('btn-export-csv').addEventListener('click', () => {
      const stg = state.stages[state.activeStageIdx];
      if (!stg || stg.rows.length === 0) {
        showToast('No rows available to export');
        return;
      }
      const cols = Object.keys(stg.rows[0]);
      const rows = [cols, ...stg.rows.map((r) => cols.map((c) => r[c] ?? ''))];
      const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      downloadFile(`sql-stage-${stg.clause.toLowerCase().replace(/\s+/g, '-')}.csv`, csv, 'text/csv;charset=utf-8;');
      Sound.play('run');
      showToast(`Exported ${stg.clause} rows to CSV`);
    });

    document.getElementById('btn-export-json').addEventListener('click', () => {
      downloadFile('sql-trace-workspace.json', JSON.stringify({
        sql: state.sql,
        stages: state.stages.map((s) => ({ order: s.order, clause: s.clause, rowCount: s.rows.length, rows: s.rows }))
      }, null, 2), 'application/json');
      Sound.play('run');
      showToast('Exported SQL trace JSON');
    });

    const importInput = document.getElementById('import-json');
    document.getElementById('btn-import-json').addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const txt = String(reader.result);
        try {
          const j = JSON.parse(txt);
          els.sqlEditor.value = j.sql || txt;
        } catch (_) {
          els.sqlEditor.value = txt;
        }
        runTrace(true);
        showToast('Imported SQL query');
        importInput.value = '';
      };
      reader.readAsText(f);
    });

    document.getElementById('btn-print').addEventListener('click', () => { Sound.play('click'); window.print(); });
    document.getElementById('btn-sound').addEventListener('click', () => Sound.toggle());
    document.getElementById('btn-theme').addEventListener('click', () => {
      applyTheme(getEffectiveTheme() === 'dark' ? 'light' : 'dark');
      Sound.play('click');
    });

    document.getElementById('btn-reset').addEventListener('click', () => { els.confirmModal.hidden = false; });
    document.getElementById('confirm-cancel').addEventListener('click', () => { els.confirmModal.hidden = true; });
    document.getElementById('confirm-ok').addEventListener('click', () => {
      els.confirmModal.hidden = true;
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      els.presetSelect.value = 'tier-revenue';
      els.sqlEditor.value = PRESETS['tier-revenue'];
      runTrace(true);
      showToast('SQL Workbench reset');
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runTrace(true);
      } else if (e.key === 'Escape') {
        els.confirmModal.hidden = true;
      }
    });
  }

  function init() {
    let savedTheme = null;
    try { savedTheme = localStorage.getItem(THEME_KEY); } catch (_) {}
    applyTheme(savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : null);
    Sound.init();
    loadWorkspace();
    els.sqlEditor.value = state.sql;
    bindEvents();
    runTrace(false);
    refreshIcons();
  }

  document.addEventListener('DOMContentLoaded', init);
})();

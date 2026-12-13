/* Employee's Assistance — fair, consistent performance evaluation.
   Everything runs locally in the browser; data is saved in localStorage. */
(function () {
  'use strict';

  // ---------- constants ----------
  const STORE = 'ea_state_v1';
  const SCALE = [
    { v: 1, label: 'Unsatisfactory', hint: 'Did not meet the standard; repeated problems or SOP breaches.' },
    { v: 2, label: 'Needs Improvement', hint: 'Met the standard only sometimes; clear gaps.' },
    { v: 3, label: 'Meets Expectations', hint: 'Consistently met the standard.' },
    { v: 4, label: 'Exceeds Expectations', hint: 'Often went beyond the standard.' },
    { v: 5, label: 'Outstanding', hint: 'Consistently far beyond the standard; a role model.' },
  ];
  const BAND_COLORS = { 1: [208, 71, 63], 2: [239, 138, 60], 3: [201, 154, 14], 4: [75, 174, 122], 5: [58, 123, 213] };
  const RULES = {
    minEvidence: 15,        // characters for scores 3-4
    minEvidenceExtreme: 30, // characters for scores 1, 2, 5
    vagueLen: 40,           // evidence shorter than this with no number/date is "vague"
    outlierGap: 0.75,       // difference from same-position average
    evaluatorGap: 0.75,     // difference between an evaluator's average and other evaluators'
  };
  const STEPS = ['Load files', 'Check data', 'Evaluate', 'Consistency check', 'Download PDF'];
  const STOP = new Set('with from that this must have will their they each every into when which within than also been were your about after before over under such only more most other some them then there these those what where while shall should would could being does done made make the and for are not all any but can has its our out per use uses used company employee employees staff time times year years day days ensure including following follows follow'.split(' '));

  // When published on claude.ai, downloads go through the platform's "downloads" capability.
  const hostDownloads = (window.claude && claude.use) ? claude.use('downloads').catch(() => null) : Promise.resolve(null);

  // ---------- state ----------
  let state = load() || blank();
  let ui = { step: 0, selected: null, files: { emp: null, crit: null, sop: null }, parseMsgs: [] };
  if (state.dataConfirmed) ui.step = 2;

  function blank() {
    return { settings: { company: '', period: '', hrName: '' }, employees: [], criteria: [], sop: [], dataConfirmed: false, evaluations: {}, source: '' };
  }
  function load() { try { return JSON.parse(localStorage.getItem(STORE)); } catch (e) { return null; } }
  let warnedStore = false;
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch (e) { if (!warnedStore) { warnedStore = true; setTimeout(() => toast('This browser is blocking storage, so work will be lost when you close the page. Open the file in Chrome or Edge.'), 50); } }
  }

  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const round2 = (n) => Math.round(n * 100) / 100;
  function bandOf(score) {
    if (score == null || isNaN(score)) return null;
    if (score >= 4.5) return SCALE[4]; if (score >= 3.5) return SCALE[3]; if (score >= 2.5) return SCALE[2]; if (score >= 1.5) return SCALE[1]; return SCALE[0];
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2600); }
  function confirmBox(title, html, okLabel = 'Confirm', danger = false) {
    return new Promise((resolve) => {
      $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html;
      const ok = $('#modalOk'), cancel = $('#modalCancel');
      ok.textContent = okLabel; ok.className = 'btn' + (danger ? ' danger' : '');
      $('#modalBg').hidden = false; ok.focus();
      const done = (v) => { $('#modalBg').hidden = true; ok.onclick = cancel.onclick = null; resolve(v); };
      ok.onclick = () => done(true); cancel.onclick = () => done(false);
    });
  }
  function words(s) {
    return (String(s).toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5));
  }

  // ---------- domain logic ----------
  function appliesTo(crit, position) {
    const a = String(crit.appliesTo || '').trim().toLowerCase();
    if (!a || a === 'all' || a === 'all positions' || a === 'all staff') return true;
    const p = String(position || '').trim().toLowerCase();
    if (!p) return false;
    return a.split(/[,;\/]|\band\b/).map((x) => x.trim()).filter(Boolean).some((x) => p.includes(x) || x.includes(p));
  }
  function critsFor(emp) { return state.criteria.filter((c) => appliesTo(c, emp.position)); }
  function relatedRules(crit, n = 4) {
    const cw = new Set(words(crit.name + ' ' + crit.description));
    return state.sop.map((r) => {
      const rw = words(r.text + ' ' + r.section + ' ' + r.section);
      let s = 0; new Set(rw).forEach((w) => { if (cw.has(w)) s++; });
      return { r, s };
    }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.r);
  }
  function evalOf(id) { return state.evaluations[id]; }
  function overall(emp) {
    const ev = evalOf(emp.id); if (!ev) return null;
    const cs = critsFor(emp); let sw = 0, s = 0;
    for (const c of cs) { const sc = ev.scores[c.id]; if (!sc || !sc.score) return null; sw += +c.weight; s += sc.score * c.weight; }
    return sw ? round2(s / sw) : null;
  }
  function employeeIssue(emp) {
    if (!emp.name.trim()) return 'Missing employee name';
    if (!emp.position.trim()) return 'Missing job position';
    if (!critsFor(emp).length) return 'No evaluation criteria apply to this position';
    return null;
  }

  function validateData() {
    const issues = []; // {lvl:'block'|'warn', msg}
    if (!state.employees.length) issues.push({ lvl: 'block', msg: 'No employees found. Load the employee list or add rows below.' });
    if (!state.criteria.length) issues.push({ lvl: 'block', msg: 'No evaluation criteria found. Load the criteria file or add rows below.' });
    if (!state.sop.length) issues.push({ lvl: 'warn', msg: 'No handbook/SOP rules found. Evaluations can still run, but scores of 1, 2 or 5 need an SOP reference.' });
    const seen = {};
    state.employees.forEach((e) => { const k = e.id.trim().toUpperCase(); if (k) seen[k] = (seen[k] || 0) + 1; });
    Object.entries(seen).filter(([, n]) => n > 1).forEach(([k, n]) => issues.push({ lvl: 'block', msg: `Employee ID ${k} appears ${n} times. Delete the duplicate row or correct the ID.` }));
    state.employees.forEach((e, i) => {
      if (!e.id.trim()) issues.push({ lvl: 'block', msg: `Employee row ${i + 1} (${e.name || 'no name'}) has no Employee ID.` });
      const iss = employeeIssue(e);
      if (iss && state.criteria.length) issues.push({ lvl: 'warn', msg: `${e.id || 'Row ' + (i + 1)} ${e.name}: ${iss}. This employee cannot be evaluated until it is fixed.` });
    });
    const cseen = {};
    state.criteria.forEach((c, i) => {
      const k = c.id.trim().toUpperCase(); if (k) cseen[k] = (cseen[k] || 0) + 1;
      if (!c.name.trim()) issues.push({ lvl: 'block', msg: `Criterion row ${i + 1} has no name.` });
      if (!(+c.weight > 0)) issues.push({ lvl: 'block', msg: `Criterion "${c.name || c.id}" has no valid weight. Enter a number such as 20.` });
    });
    Object.entries(cseen).filter(([, n]) => n > 1).forEach(([k]) => issues.push({ lvl: 'block', msg: `Criterion code ${k} is used more than once.` }));
    const positions = [...new Set(state.employees.map((e) => e.position.trim()).filter(Boolean))];
    positions.forEach((p) => {
      const tot = round2(state.criteria.filter((c) => appliesTo(c, p)).reduce((a, c) => a + (+c.weight || 0), 0));
      if (tot && Math.abs(tot - 100) > 0.01) issues.push({ lvl: 'block', msg: `Weights for "${p}" add up to ${tot}%, not 100%. Correct the weights or the "Applies To" column.` });
    });
    return issues;
  }

  function checkEvaluation(emp) {
    const ev = evalOf(emp.id) || { scores: {} }; const errs = {}; const general = [];
    if (!String(ev.evaluator || '').trim()) general.push('Enter the evaluator\'s name.');
    for (const c of critsFor(emp)) {
      const sc = ev.scores[c.id] || {}; const e = [];
      const len = String(sc.evidence || '').trim().length;
      if (!sc.score) e.push('Choose a score.');
      else {
        const extreme = sc.score <= 2 || sc.score === 5;
        const need = extreme ? RULES.minEvidenceExtreme : RULES.minEvidence;
        if (len < need) e.push(`Write at least ${need} characters of evidence (facts, numbers, dates)${extreme ? ' — required for a score of ' + sc.score : ''}.`);
        if (extreme && state.sop.length && !(sc.refs || []).length) e.push(`A score of ${sc.score} must be linked to at least one handbook/SOP rule.`);
      }
      if (e.length) errs[c.id] = e;
    }
    return { ok: !general.length && !Object.keys(errs).length, errs, general };
  }

  function completed() {
    return state.employees.filter((e) => !employeeIssue(e) && evalOf(e.id) && evalOf(e.id).status === 'complete' && overall(e) != null);
  }

  function computeFlags() {
    const done = completed(); const flags = {}; done.forEach((e) => (flags[e.id] = []));
    const add = (id, lvl, msg) => flags[id] && flags[id].push({ lvl, msg });
    // per evaluation
    done.forEach((e) => {
      const ev = evalOf(e.id); const cs = critsFor(e);
      const scores = cs.map((c) => ev.scores[c.id].score);
      if (scores.length >= 3 && scores.every((s) => s === scores[0])) add(e.id, 'hi', `Same score (${scores[0]}) given for every criterion — check that each criterion was judged separately.`);
      const vague = cs.filter((c) => { const t = String(ev.scores[c.id].evidence || '').trim(); return t.length < RULES.vagueLen && !/\d/.test(t); });
      if (vague.length) add(e.id, 'lo', `Vague evidence (no facts or numbers) for: ${vague.map((c) => c.name).join(', ')}.`);
    });
    // same position comparison
    done.forEach((e) => {
      const peers = done.filter((p) => p.id !== e.id && p.position.trim().toLowerCase() === e.position.trim().toLowerCase());
      if (peers.length < 2) return; // need at least 2 peers for a fair comparison
      const avg = peers.reduce((a, p) => a + overall(p), 0) / peers.length; const d = round2(overall(e) - avg);
      if (Math.abs(d) >= RULES.outlierGap) add(e.id, 'lo', `Score is ${Math.abs(d).toFixed(2)} ${d > 0 ? 'above' : 'below'} the average of other ${e.position}s (${avg.toFixed(2)}). Compare the evidence before finalising.`);
    });
    // evaluator comparison
    const evs = evaluatorStats(done);
    evs.forEach((x) => {
      if (x.othersAvg == null) return;
      const d = round2(x.avg - x.othersAvg);
      if (Math.abs(d) >= RULES.evaluatorGap) done.filter((e) => evalOf(e.id).evaluator.trim() === x.name).forEach((e) => add(e.id, 'hi', `Evaluator ${x.name} rates ${Math.abs(d).toFixed(2)} points ${d > 0 ? 'higher' : 'lower'} on average than other evaluators — possible ${d > 0 ? 'leniency' : 'strictness'}. Calibrate before finalising.`));
    });
    return flags;
  }
  function evaluatorStats(done) {
    const by = {};
    done.forEach((e) => { const n = evalOf(e.id).evaluator.trim(); (by[n] = by[n] || []).push(overall(e)); });
    return Object.entries(by).map(([name, arr]) => {
      const others = done.filter((e) => evalOf(e.id).evaluator.trim() !== name).map(overall);
      return { name, n: arr.length, avg: round2(arr.reduce((a, b) => a + b, 0) / arr.length), othersAvg: others.length ? round2(others.reduce((a, b) => a + b, 0) / others.length) : null };
    });
  }
  function positionStats(done) {
    const by = {};
    done.forEach((e) => (by[e.position] = by[e.position] || []).push(overall(e)));
    return Object.entries(by).map(([p, a]) => ({ position: p, n: a.length, avg: round2(a.reduce((x, y) => x + y, 0) / a.length), min: Math.min(...a), max: Math.max(...a) }));
  }

  // ---------- PDF reading ----------
  // pdf.worker.min.js is loaded as a normal script, so pdf.js runs on the main thread (works from file:// too).
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

  async function pdfLines(file) {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const lines = []; let chars = 0;
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p); const tc = await page.getTextContent();
      const items = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str }));
      chars += items.reduce((a, i) => a + i.s.length, 0);
      const pl = [];
      items.forEach((it) => { let l = pl.find((l) => Math.abs(l.y - it.y) <= 2.5); if (!l) { l = { y: it.y, items: [] }; pl.push(l); } l.items.push(it); });
      pl.sort((a, b) => b.y - a.y).forEach((l) => {
        l.items.sort((a, b) => a.x - b.x); const cells = [];
        l.items.forEach((it) => {
          const last = cells[cells.length - 1];
          if (last && it.x - last.end < 4) { last.text += (it.x - last.end > 0.8 ? ' ' : '') + it.s; last.end = it.x + it.w; }
          else cells.push({ x: it.x, end: it.x + it.w, text: it.s });
        });
        cells.forEach((c) => (c.text = c.text.replace(/\s+/g, ' ').trim()));
        lines.push({ page: p, cells, items: l.items, text: cells.map((c) => c.text).join(' ') });
      });
    }
    return { lines, chars };
  }

  // Map header cells to fields using regexes (first match wins, each field once).
  function parseTable(lines, fieldDefs, mustHave) {
    let hi = -1, map = null;
    for (let i = 0; i < lines.length && hi < 0; i++) {
      const m = {}; const used = new Set();
      lines[i].cells.forEach((c, ci) => {
        const t = c.text.toLowerCase();
        for (const [f, re] of fieldDefs) if (!used.has(f) && re.test(t)) { m[ci] = f; used.add(f); break; }
      });
      if (used.size >= 2 && lines[i].cells.length >= 2 && mustHave.every((f) => used.has(f))) { hi = i; map = m; }
    }
    if (hi < 0) return null;
    const head = lines[hi]; const cols = head.cells.map((c, ci) => ({ x: c.x, field: map[ci] || null }));
    const headText = head.text.toLowerCase(); const rows = [];
    for (let i = hi + 1; i < lines.length; i++) {
      const l = lines[i]; if (l.text.toLowerCase() === headText) continue;
      const vals = cols.map(() => ''); const ends = cols.map(() => -1e9);
      l.items.forEach((it) => { // place each text run in the column under whose header it starts
        let k = 0; cols.forEach((col, ci) => { if (col.x <= it.x + 3) k = ci; });
        const gap = it.x - ends[k];
        vals[k] = vals[k] ? vals[k] + (gap > 0.8 ? ' ' : '') + it.s : it.s; ends[k] = it.x + it.w;
      });
      for (let k = 0; k < vals.length; k++) vals[k] = vals[k].replace(/\s+/g, ' ').trim();
      if (!vals[0] && rows.length) { // continuation of a wrapped row
        const prev = rows[rows.length - 1]; vals.forEach((v, k) => { if (v) prev[k] = (prev[k] ? prev[k] + ' ' : '') + v; });
      } else if (vals.some((v) => v)) rows.push(vals);
    }
    return rows.map((vals) => { const o = {}; cols.forEach((col, k) => { if (col.field) o[col.field] = (vals[k] || '').trim(); }); return o; });
  }

  async function readEmployees(file, msgs) {
    const { lines, chars } = await pdfLines(file);
    if (chars < 10) { msgs.push({ lvl: 'block', msg: `${file.name}: no readable text — it may be a scanned image. Please provide a text-based PDF, or type the employees in Step 2.` }); return []; }
    const rows = parseTable(lines, [['name', /name/], ['position', /position|job|title|designation|role|jawatan/], ['id', /\bid\b|\bno\b|no\.|number|code|staff/], ['department', /dep|division|unit|section|jabatan/], ['supervisor', /supervisor|manager|report|superior/]], ['name', 'position']);
    if (!rows) { msgs.push({ lvl: 'block', msg: `${file.name}: could not find a table header with "Name" and "Position" columns. Please check the file, or type the employees in Step 2.` }); return []; }
    let auto = 0;
    const out = rows.map((r) => ({ id: r.id || '', name: r.name || '', position: r.position || '', department: r.department || '', supervisor: r.supervisor || '' }))
      .filter((r) => r.name || r.position || r.id);
    out.forEach((r) => { if (!r.id) { auto++; r.id = ''; } });
    msgs.push({ lvl: 'ok', msg: `${file.name}: read ${out.length} employee rows.` });
    if (auto) msgs.push({ lvl: 'warn', msg: `${auto} employee row(s) have no ID. Please add IDs in Step 2.` });
    return out;
  }
  async function readCriteria(file, msgs) {
    const { lines, chars } = await pdfLines(file);
    if (chars < 10) { msgs.push({ lvl: 'block', msg: `${file.name}: no readable text — it may be a scanned image.` }); return []; }
    const rows = parseTable(lines, [['weight', /weight|%|wajaran/], ['name', /criteri|competenc|kpi|item|area|factor/], ['appliesTo', /appl|position|role|job/], ['description', /desc|definition|indicator|detail|explanation/], ['id', /code|\bid\b|\bno\b|no\./]], ['name']);
    if (!rows) { msgs.push({ lvl: 'block', msg: `${file.name}: could not find a table header with a "Criterion" column. Please check the file, or type the criteria in Step 2.` }); return []; }
    let i = 0; const out = [];
    rows.forEach((r) => {
      if (!r.name) return; i++;
      const w = String(r.weight || '').match(/\d+(\.\d+)?/);
      out.push({ id: r.id || 'C' + i, name: r.name, weight: w ? +w[0] : '', appliesTo: r.appliesTo || 'All', description: r.description || '' });
    });
    msgs.push({ lvl: 'ok', msg: `${file.name}: read ${out.length} criteria.` });
    if (out.some((c) => c.weight === '')) msgs.push({ lvl: 'warn', msg: 'Some criteria have no weight in the file. Please enter weights in Step 2 (the app will not guess them).' });
    return out;
  }
  async function readSop(file, msgs) {
    const { lines, chars } = await pdfLines(file);
    if (chars < 10) { msgs.push({ lvl: 'block', msg: `${file.name}: no readable text — it may be a scanned image.` }); return []; }
    const out = []; let section = '', cur = null;
    lines.forEach((l) => {
      const t = l.text.trim(); let m;
      if ((m = t.match(/^(?:SOP\s*|Clause\s*|Section\s*)?(\d+\.\d+(?:\.\d+)?)\.?\s+(.+)$/i))) { cur = { id: m[1], section, text: m[2] }; out.push(cur); }
      else if ((m = t.match(/^(\d{1,2})[.)]?\s+([A-Z][A-Za-z&,'\- ]{2,70})$/))) { section = m[2].trim(); cur = null; }
      else if (cur) cur.text += ' ' + t;
    });
    if (!out.length) {
      let n = 0; lines.forEach((l) => { if (l.text.length >= 25) out.push({ id: 'R' + (++n), section: '', text: l.text }); });
      msgs.push({ lvl: 'warn', msg: `${file.name}: no numbered clauses (e.g. 2.1) found, so each line was kept as a rule R1, R2... Please review them in Step 2.` });
    } else msgs.push({ lvl: 'ok', msg: `${file.name}: read ${out.length} numbered handbook/SOP rules.` });
    return out;
  }

  // ---------- rendering ----------
  function render() {
    renderSteps();
    const m = $('#main');
    [renderLoad, renderCheck, renderEvaluate, renderConsistency, renderExport][ui.step](m);
    window.scrollTo({ top: 0 });
  }
  function canGo(i) { if (i <= 1) return true; return state.dataConfirmed; }
  function renderSteps() {
    const done = [state.employees.length > 0, state.dataConfirmed, completed().length > 0, completed().length > 0, false];
    $('#steps').innerHTML = STEPS.map((s, i) => `<button class="step ${i === ui.step ? 'active' : ''} ${done[i] && i !== ui.step ? 'done' : ''}" data-step="${i}" ${canGo(i) ? '' : 'disabled'}><span class="n">${done[i] && i !== ui.step ? '✓' : i + 1}</span>${s}</button>`).join('');
    $('#steps').querySelectorAll('.step').forEach((b) => (b.onclick = () => { ui.step = +b.dataset.step; render(); }));
  }
  function go(i) { ui.step = i; render(); }

  // Step 1
  function renderLoad(m) {
    const f = ui.files; const box = (key, ico, title, need) => `
      <div class="drop ${f[key] ? 'ready' : ''}" data-key="${key}" tabindex="0" role="button" aria-label="Choose ${title} PDF">
        <div class="ico">${f[key] ? '✅' : ico}</div><h3>${title}</h3>
        <small>${f[key] ? esc(f[key].name) : need}</small>
        <input type="file" accept="application/pdf,.pdf" hidden>
      </div>`;
    m.innerHTML = `
      <div class="card">
        <h2>Why this app exists</h2>
        <p><b>Problem:</b> employees are judged by different standards from different supervisors, so job performance and outcomes are inconsistent.
        <b>Fix:</b> every evaluation in this app uses the same criteria, weights, 1–5 scale and evidence rules taken from your handbook and SOP, and the app flags any rating that looks inconsistent before you download the results.</p>
      </div>
      <div class="card">
        <div class="row"><h2>Step 1 · Load your three PDF files</h2><span class="spacer"></span>
          <button class="btn ghost" id="btnDemo">Try with demo data</button></div>
        <p class="muted">Text-based PDFs work best (exported from Word or Excel). Scanned images cannot be read.</p>
        <div class="grid3">
          ${box('emp', '👥', 'Employee list', 'Table with Employee ID, Name, Job Position (optional: Department, Supervisor)')}
          ${box('crit', '📋', 'Evaluation criteria', 'Table with Criterion, Weight %, Applies To (optional: Code, Description)')}
          ${box('sop', '📘', 'Handbook / SOP', 'Numbered rules, e.g. "2.1 All enquiries must be acknowledged within 24 hours"')}
        </div>
        <div class="row" style="margin-top:16px"><span class="spacer"></span>
          <button class="btn" id="btnRead" ${f.emp || f.crit || f.sop ? '' : 'disabled'}>Read files</button></div>
        ${ui.parseMsgs.length ? `<h4 style="margin-top:14px">Reading results</h4><ul class="issues">${ui.parseMsgs.map((x) => `<li class="${x.lvl}">${esc(x.msg)}</li>`).join('')}</ul>
          <div class="row" style="margin-top:10px"><span class="spacer"></span><button class="btn" id="btnToCheck">Next: check the data →</button></div>` : ''}
      </div>`;
    m.querySelectorAll('.drop').forEach((d) => {
      const inp = d.querySelector('input');
      d.onclick = () => inp.click(); d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } };
      inp.onchange = () => { if (inp.files[0]) { ui.files[d.dataset.key] = inp.files[0]; renderLoad(m); } };
      d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); };
      d.ondragleave = () => d.classList.remove('over');
      d.ondrop = (e) => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) { ui.files[d.dataset.key] = file; renderLoad(m); } };
    });
    $('#btnRead').onclick = readFiles;
    $('#btnDemo').onclick = loadDemo;
    const n = $('#btnToCheck'); if (n) n.onclick = () => go(1);
  }

  async function readFiles() {
    const hasData = state.employees.length || Object.keys(state.evaluations).length;
    if (hasData && !(await confirmBox('Replace current data?', '<p>Reading new files will <b>replace</b> the employee list, criteria and rules you have now. Existing evaluations are kept and matched by Employee ID.</p>', 'Replace data', true))) return;
    const msgs = []; const f = ui.files;
    try {
      if (f.emp) state.employees = await readEmployees(f.emp, msgs);
      if (f.crit) state.criteria = await readCriteria(f.crit, msgs);
      if (f.sop) state.sop = await readSop(f.sop, msgs);
    } catch (e) { msgs.push({ lvl: 'block', msg: 'Could not read a file: ' + e.message }); }
    state.dataConfirmed = false; state.source = 'files'; ui.parseMsgs = msgs; save(); render();
  }

  async function loadDemo() {
    const hasData = state.employees.length || Object.keys(state.evaluations).length;
    if (hasData && !(await confirmBox('Load demo data?', '<p>This will <b>replace all current data and evaluations</b> with the fictional demo company.</p>', 'Load demo', true))) return;
    const d = JSON.parse(JSON.stringify(window.EA_DEMO));
    state = { settings: d.settings, employees: d.employees, criteria: d.criteria, sop: d.sop, evaluations: d.evaluations, dataConfirmed: true, source: 'demo' };
    save(); toast('Demo data loaded — fictional company with sample evaluations.'); go(3);
  }

  // Adds the sample evaluations for matching demo IDs (used after reading the demo PDFs).
  function loadSampleEvaluations() {
    const d = JSON.parse(JSON.stringify(window.EA_DEMO.evaluations)); let n = 0;
    Object.entries(d).forEach(([id, ev]) => { if (state.employees.some((e) => e.id === id) && !state.evaluations[id]) { state.evaluations[id] = ev; n++; } });
    if (!state.settings.company) state.settings = JSON.parse(JSON.stringify(window.EA_DEMO.settings));
    save(); render(); return n;
  }

  // Step 2
  function renderCheck(m) {
    const issues = validateData(); const blocking = issues.filter((i) => i.lvl === 'block');
    const inp = (tbl, i, k, v, cls = '') => `<input data-t="${tbl}" data-i="${i}" data-k="${k}" value="${esc(v)}" class="${cls}" aria-label="${k}">`;
    m.innerHTML = `
      <div class="card">
        <h2>Step 2 · Check the data</h2>
        <p class="muted">The app never guesses missing information. Fix anything marked in red below (click a cell to edit), then confirm.</p>
        <div class="grid3" style="margin-bottom:12px">
          <div><label class="fl">Company name</label><input class="f" style="width:100%" data-s="company" value="${esc(state.settings.company)}"></div>
          <div><label class="fl">Evaluation period</label><input class="f" style="width:100%" data-s="period" value="${esc(state.settings.period)}" placeholder="e.g. January - December 2026"></div>
          <div><label class="fl">Prepared by (HR)</label><input class="f" style="width:100%" data-s="hrName" value="${esc(state.settings.hrName)}"></div>
        </div>
        <ul class="issues">${issues.length ? issues.map((x) => `<li class="${x.lvl}">${x.lvl === 'block' ? '⛔' : '⚠️'} ${esc(x.msg)}</li>`).join('') : '<li class="ok">✅ No problems found.</li>'}</ul>
        <div class="row" style="margin-top:12px"><span class="spacer"></span>
          <button class="btn ok" id="btnConfirm" ${blocking.length ? 'disabled' : ''}>${state.dataConfirmed ? 'Data confirmed ✓ — go to Evaluate' : 'Confirm data & start evaluating'}</button></div>
      </div>
      <div class="card"><div class="row"><h3>Employees (${state.employees.length})</h3><span class="spacer"></span><button class="btn ghost small" data-add="employees">+ Add employee</button></div>
        <div class="tablewrap"><table class="t"><tr><th>ID</th><th>Name</th><th>Job position</th><th>Department</th><th>Supervisor</th><th></th></tr>
        ${state.employees.map((e, i) => `<tr class="${employeeIssue(e) || !e.id ? 'bad' : ''}"><td style="width:90px">${inp('employees', i, 'id', e.id, e.id ? '' : 'missing')}</td><td>${inp('employees', i, 'name', e.name, e.name ? '' : 'missing')}</td><td>${inp('employees', i, 'position', e.position, e.position ? '' : 'missing')}</td><td>${inp('employees', i, 'department', e.department)}</td><td>${inp('employees', i, 'supervisor', e.supervisor)}</td><td><button class="btn ghost small" data-del="employees" data-i="${i}" aria-label="Delete row">✕</button></td></tr>`).join('')}
        </table></div></div>
      <div class="card"><div class="row"><h3>Evaluation criteria (${state.criteria.length})</h3><span class="spacer"></span><button class="btn ghost small" data-add="criteria">+ Add criterion</button></div>
        <div class="tablewrap"><table class="t"><tr><th>Code</th><th>Criterion</th><th>Weight %</th><th>Applies to</th><th>Description</th><th></th></tr>
        ${state.criteria.map((c, i) => `<tr><td style="width:70px">${inp('criteria', i, 'id', c.id)}</td><td>${inp('criteria', i, 'name', c.name, c.name ? '' : 'missing')}</td><td style="width:90px">${inp('criteria', i, 'weight', c.weight, +c.weight > 0 ? '' : 'missing')}</td><td>${inp('criteria', i, 'appliesTo', c.appliesTo)}</td><td>${inp('criteria', i, 'description', c.description)}</td><td><button class="btn ghost small" data-del="criteria" data-i="${i}" aria-label="Delete row">✕</button></td></tr>`).join('')}
        </table></div><p class="hint">"Applies to": write <b>All</b>, or job positions separated by commas.</p></div>
      <div class="card"><div class="row"><h3>Handbook / SOP rules (${state.sop.length})</h3><span class="spacer"></span><button class="btn ghost small" data-add="sop">+ Add rule</button></div>
        <div class="tablewrap"><table class="t"><tr><th>Rule no.</th><th>Section</th><th>Rule</th><th></th></tr>
        ${state.sop.map((r, i) => `<tr><td style="width:80px">${inp('sop', i, 'id', r.id)}</td><td style="width:200px">${inp('sop', i, 'section', r.section)}</td><td>${inp('sop', i, 'text', r.text)}</td><td><button class="btn ghost small" data-del="sop" data-i="${i}" aria-label="Delete row">✕</button></td></tr>`).join('')}
        </table></div></div>`;
    m.querySelectorAll('input[data-t]').forEach((el) => (el.onchange = async () => {
      const t = el.dataset.t, i = +el.dataset.i, k = el.dataset.k;
      if (t === 'criteria' && Object.keys(state.evaluations).length && (k === 'weight' || k === 'appliesTo' || k === 'id')) {
        if (!(await confirmBox('Change criteria?', '<p>Evaluations already exist. Changing weights, codes or "Applies to" will change overall scores and may make some evaluations incomplete.</p>', 'Change it'))) { el.value = state.criteria[i][k]; return; }
      }
      if (t === 'employees' && k === 'id' && state.evaluations[state.employees[i].id]) {
        state.evaluations[el.value.trim()] = state.evaluations[state.employees[i].id]; delete state.evaluations[state.employees[i].id];
      }
      state[t][i][k] = k === 'weight' ? (el.value.trim() === '' ? '' : +String(el.value).replace(/[^\d.]/g, '')) : el.value.trim();
      state.dataConfirmed = state.dataConfirmed && !validateData().some((x) => x.lvl === 'block');
      save(); render();
    }));
    m.querySelectorAll('input[data-s]').forEach((el) => (el.onchange = () => { state.settings[el.dataset.s] = el.value.trim(); save(); }));
    m.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => {
      const t = b.dataset.add;
      const row = t === 'employees' ? { id: '', name: '', position: '', department: '', supervisor: '' } : t === 'criteria' ? { id: 'C' + (state.criteria.length + 1), name: '', weight: '', appliesTo: 'All', description: '' } : { id: '', section: '', text: '' };
      state[t].push(row); save(); render();
    }));
    m.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const t = b.dataset.del, i = +b.dataset.i, r = state[t][i];
      const label = t === 'employees' ? `${r.id} ${r.name}` : t === 'criteria' ? `${r.id} ${r.name}` : `rule ${r.id}`;
      const dupe = t === 'employees' && state.employees.filter((e) => e.id === r.id).length > 1;
      const hasEval = t === 'employees' && !dupe && state.evaluations[r.id];
      if (!(await confirmBox('Delete this row?', `<p>Delete <b>${esc(label)}</b>?${hasEval ? ' <b>Its evaluation will also be deleted.</b>' : ''}</p>`, 'Delete', true))) return;
      state[t].splice(i, 1); if (hasEval) delete state.evaluations[r.id];
      save(); render(); toast('Row deleted.');
    }));
    $('#btnConfirm').onclick = () => { state.dataConfirmed = true; save(); go(2); };
  }

  // Step 3
  function statusOf(e) {
    if (employeeIssue(e)) return ['b-block', 'Fix data first'];
    const ev = evalOf(e.id); if (!ev) return ['b-none', 'Not started'];
    return ev.status === 'complete' ? ['b-done', 'Complete'] : ['b-draft', 'Draft'];
  }
  function renderEvaluate(m) {
    if (!ui.selected || !state.employees.some((e) => e.id === ui.selected)) ui.selected = (state.employees.find((e) => !employeeIssue(e)) || {}).id;
    const emp = state.employees.find((e) => e.id === ui.selected);
    const nDone = completed().length, nEval = state.employees.filter((e) => !employeeIssue(e)).length;
    const demoIds = Object.keys(window.EA_DEMO.evaluations);
    const canSample = demoIds.some((id) => state.employees.some((e) => e.id === id) && !state.evaluations[id]);
    m.innerHTML = `<div class="layout">
      <div class="card" style="padding:14px"><h3 style="padding:0 6px">Employees</h3>
        <p class="hint" style="padding:0 6px">${nDone} of ${nEval} complete</p>
        <ul class="emplist">${state.employees.map((e) => { const [c, t] = statusOf(e); return `<li data-id="${esc(e.id)}" class="${e.id === ui.selected ? 'sel' : ''}"><div class="row"><span class="nm">${esc(e.name || '(no name)')}</span><span class="spacer"></span><span class="badge ${c}">${t}</span></div><div class="ps">${esc(e.id)} · ${esc(e.position || 'no position')}</div></li>`; }).join('')}</ul>
        ${canSample ? '<button class="btn ghost small" id="btnSample" style="margin:8px 6px">Fill with sample evaluations (demo)</button>' : ''}
      </div>
      <div id="form">${emp ? '' : '<div class="card">No employee can be evaluated yet. Fix the data in Step 2.</div>'}</div></div>`;
    m.querySelectorAll('.emplist li').forEach((li) => (li.onclick = () => { ui.selected = li.dataset.id; renderEvaluate(m); }));
    const bs = $('#btnSample'); if (bs) bs.onclick = () => { const n = loadSampleEvaluations(); toast(n + ' sample evaluations added.'); };
    if (emp) renderForm($('#form'), emp);
  }

  function renderForm(box, emp, showErr = false) {
    const iss = employeeIssue(emp);
    if (iss) { box.innerHTML = `<div class="card"><h2>${esc(emp.name)}</h2><ul class="issues"><li class="block">⛔ ${esc(iss)}. Go to Step 2 to fix it — the app will not guess.</li></ul></div>`; return; }
    let ev = evalOf(emp.id);
    const ensure = () => { if (!ev) { ev = state.evaluations[emp.id] = { evaluator: emp.supervisor || '', date: new Date().toISOString().slice(0, 10), status: 'draft', scores: {}, strengths: '', improvements: '', development: '' }; } return ev; };
    const view = ev || { evaluator: emp.supervisor || '', date: new Date().toISOString().slice(0, 10), status: 'none', scores: {}, strengths: '', improvements: '', development: '' };
    const chk = showErr ? checkEvaluation(emp) : { errs: {}, general: [] };
    const sc = overall(emp); const band = bandOf(sc);
    box.innerHTML = `<div class="card">
      <div class="row"><div><h2 style="margin:0">${esc(emp.name)}</h2><div class="muted">${esc(emp.id)} · ${esc(emp.position)} · ${esc(emp.department)}</div></div><span class="spacer"></span>
        <span class="badge ${statusOf(emp)[0]}">${statusOf(emp)[1]}</span></div>
      ${view.status === 'complete' ? '<p class="hint">This evaluation is complete. Any change will reopen it as a draft.</p>' : ''}
      <div class="row" style="margin:14px 0 4px">
        <div><label class="fl">Evaluator name *</label><input class="f" id="fEvaluator" value="${esc(view.evaluator)}"></div>
        <div><label class="fl">Review date</label><input class="f" type="date" id="fDate" value="${esc(view.date)}"></div>
      </div>
      <div class="scorebox"><div class="big" id="liveScore">${sc != null ? sc.toFixed(2) : '–'}</div><div><b id="liveBand">${band ? band.label : 'Score all criteria to see the overall result'}</b><div class="hint">Weighted average of the criteria below, on the 1–5 scale</div></div></div>
      ${chk.general.map((g) => `<div class="errtxt">⛔ ${esc(g)}</div>`).join('')}
      ${critsFor(emp).map((c) => {
        const s = view.scores[c.id] || {}; const rel = relatedRules(c); const relIds = new Set(rel.map((r) => r.id));
        const extra = (s.refs || []).filter((id) => !relIds.has(id)).map((id) => state.sop.find((r) => r.id === id)).filter(Boolean);
        const rules = rel.concat(extra);
        return `<div class="crit ${chk.errs[c.id] ? 'err' : ''}" data-c="${esc(c.id)}">
          <div class="head"><h4>${esc(c.id)} · ${esc(c.name)}</h4><span class="w">Weight ${esc(c.weight)}%</span></div>
          <div class="hint">${esc(c.description)}</div>
          <div class="scale">${SCALE.map((x) => `<button class="s${x.v} ${s.score === x.v ? 'on' : ''}" data-v="${x.v}" title="${esc(x.hint)}"><b>${x.v}</b><span class="lb">${x.label}</span></button>`).join('')}</div>
          <div class="scale-key">1 Unsatisfactory · 2 Needs Improvement · 3 Meets · 4 Exceeds · 5 Outstanding${s.score ? ` — <b>selected: ${s.score} ${SCALE[s.score - 1].label}</b>` : ''}</div>
          <textarea class="ev" placeholder="Evidence: what did the employee actually do? Use facts, numbers and dates (e.g. 'Achieved 118% of target', '3 late arrivals in June')." aria-label="Evidence for ${esc(c.name)}">${esc(s.evidence || '')}</textarea>
          <div class="hint" style="margin-top:6px">Related handbook / SOP rules — tick the ones this evidence relates to${s.score && (s.score <= 2 || s.score === 5) ? ' <b>(required for this score)</b>' : ''}:</div>
          <div class="refs">${rules.map((r) => `<label class="${(s.refs || []).includes(r.id) ? 'on' : ''}" title="${esc(r.text)}"><input type="checkbox" value="${esc(r.id)}" ${(s.refs || []).includes(r.id) ? 'checked' : ''}>${esc(r.id)} ${esc(r.text.length > 70 ? r.text.slice(0, 68) + '…' : r.text)}</label>`).join('')}
            ${state.sop.length ? `<select class="f addref" style="font-size:.8rem;padding:3px 6px"><option value="">+ other rule…</option>${state.sop.filter((r) => !rules.includes(r)).map((r) => `<option value="${esc(r.id)}">${esc(r.id)} ${esc(r.text.slice(0, 60))}</option>`).join('')}</select>` : ''}</div>
          ${(chk.errs[c.id] || []).map((x) => `<div class="errtxt">⛔ ${esc(x)}</div>`).join('')}
        </div>`;
      }).join('')}
      <h3 style="margin-top:16px">Summary comments</h3>
      <div class="row" style="margin-bottom:8px"><span class="hint">Write your own, or let the app draft them from the scores and evidence, then edit.</span><span class="spacer"></span><button class="btn ghost small" id="btnSuggest">Draft from scores</button></div>
      <label class="fl">Key strengths</label><textarea class="ev" id="fStr">${esc(view.strengths)}</textarea>
      <label class="fl" style="margin-top:8px">Areas for improvement</label><textarea class="ev" id="fImp">${esc(view.improvements)}</textarea>
      <label class="fl" style="margin-top:8px">Development actions</label><textarea class="ev" id="fDev">${esc(view.development)}</textarea>
      <div class="row" style="margin-top:16px">
        ${ev ? '<button class="btn ghost small" id="btnDelEval" style="color:var(--bad)">Delete evaluation</button>' : ''}
        <span class="spacer"></span><button class="btn ghost" id="btnDraft">Save draft</button><button class="btn ok" id="btnComplete">Mark complete</button></div>
    </div>`;

    const touched = () => { ensure(); if (ev.status === 'complete') { ev.status = 'draft'; toast('Evaluation reopened as draft.'); refreshList(); } save(); };
    const refreshList = () => { const li = document.querySelector(`.emplist li[data-id="${CSS.escape(emp.id)}"] .badge`); if (li) { const [c, t] = statusOf(emp); li.className = 'badge ' + c; li.textContent = t; } };
    const liveScore = () => { const s = overall(emp), b = bandOf(s); $('#liveScore').textContent = s != null ? s.toFixed(2) : '–'; $('#liveBand').textContent = b ? b.label : 'Score all criteria to see the overall result'; };
    $('#fEvaluator').oninput = (e) => { touched(); ev.evaluator = e.target.value; save(); };
    $('#fDate').onchange = (e) => { touched(); ev.date = e.target.value; save(); };
    [['#fStr', 'strengths'], ['#fImp', 'improvements'], ['#fDev', 'development']].forEach(([s, k]) => ($(s).oninput = (e) => { touched(); ev[k] = e.target.value; save(); }));
    box.querySelectorAll('.crit').forEach((card) => {
      const cid = card.dataset.c; const get = () => { ensure(); return (ev.scores[cid] = ev.scores[cid] || { score: 0, evidence: '', refs: [] }); };
      card.querySelectorAll('.scale button').forEach((b) => (b.onclick = () => { touched(); get().score = +b.dataset.v; save(); renderForm(box, emp, showErr); refreshList(); }));
      card.querySelector('textarea').oninput = (e) => { touched(); get().evidence = e.target.value; save(); };
      card.querySelectorAll('.refs input').forEach((cb) => (cb.onchange = () => { touched(); const s = get(); s.refs = s.refs || []; if (cb.checked) s.refs.push(cb.value); else s.refs = s.refs.filter((x) => x !== cb.value); cb.parentElement.classList.toggle('on', cb.checked); save(); }));
      const add = card.querySelector('.addref'); if (add) add.onchange = () => { if (!add.value) return; touched(); const s = get(); s.refs = [...new Set([...(s.refs || []), add.value])]; save(); renderForm(box, emp, showErr); };
    });
    liveScore();
    $('#btnSuggest').onclick = async () => {
      const cur = ev || {};
      if ((cur.strengths || cur.improvements || cur.development) && !(await confirmBox('Replace comments?', '<p>This will replace the three comment boxes with a draft based on the scores. You can edit it afterwards.</p>', 'Replace'))) return;
      ensure(); const cs = critsFor(emp).filter((c) => ev.scores[c.id] && ev.scores[c.id].score);
      if (!cs.length) { toast('Score some criteria first.'); return; }
      const hi = cs.filter((c) => ev.scores[c.id].score >= 4), lo = cs.filter((c) => ev.scores[c.id].score <= 2);
      const min = Math.min(...cs.map((c) => ev.scores[c.id].score)); const low = lo.length ? lo : cs.filter((c) => ev.scores[c.id].score === min && min <= 3);
      ev.strengths = hi.length ? hi.map((c) => `${c.name}: ${ev.scores[c.id].evidence.trim()}`).join('\n') : 'No criterion scored above Meets Expectations.';
      ev.improvements = low.length ? low.map((c) => `${c.name}: ${ev.scores[c.id].evidence.trim()}`).join('\n') : 'No major gaps identified.';
      ev.development = low.length ? low.map((c) => { const r = (ev.scores[c.id].refs || []); return `Agree a 3-month improvement goal for ${c.name}${r.length ? ' with a refresher on SOP ' + r.join(', ') : ''}; review monthly with the supervisor.`; }).join('\n') : 'Maintain performance; discuss stretch goals or training for the next period.';
      if (ev.status === 'complete') ev.status = 'draft';
      save(); renderForm(box, emp, showErr); refreshList();
    };
    $('#btnDraft').onclick = () => { ensure(); save(); refreshList(); toast('Draft saved.'); };
    $('#btnComplete').onclick = () => {
      ensure(); const r = checkEvaluation(emp);
      if (!r.ok) { renderForm(box, emp, true); toast('Please fix the items marked in red.'); const first = box.querySelector('.crit.err, .errtxt'); if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
      ev.status = 'complete'; save(); refreshList(); toast(`${emp.name} marked complete (${overall(emp).toFixed(2)} – ${bandOf(overall(emp)).label}).`);
      const next = state.employees.find((e) => !employeeIssue(e) && (!evalOf(e.id) || evalOf(e.id).status !== 'complete'));
      if (next) { ui.selected = next.id; } renderEvaluate($('#main')); renderSteps();
    };
    const del = $('#btnDelEval'); if (del) del.onclick = async () => {
      if (!(await confirmBox('Delete this evaluation?', `<p>All scores and comments for <b>${esc(emp.name)}</b> will be deleted. This cannot be undone.</p>`, 'Delete', true))) return;
      delete state.evaluations[emp.id]; save(); renderEvaluate($('#main')); renderSteps(); toast('Evaluation deleted.');
    };
  }

  // Step 4
  function renderConsistency(m) {
    const done = completed(); const flags = computeFlags();
    const all = state.employees.length, canEval = state.employees.filter((e) => !employeeIssue(e)).length;
    const avg = done.length ? round2(done.reduce((a, e) => a + overall(e), 0) / done.length) : null;
    const dist = SCALE.map((s) => ({ s, n: done.filter((e) => bandOf(overall(e)).v === s.v).length }));
    const flagged = done.filter((e) => flags[e.id].length);
    m.innerHTML = `
      <div class="card"><h2>Step 4 · Consistency check</h2>
        <p class="muted">Before results are final, the app compares evaluations with each other. Every flag is a prompt to <b>review</b>, not an automatic change.</p>
        <div class="grid4">
          <div class="kpi"><div class="v">${done.length}/${canEval}</div><div class="l">Evaluations complete${all > canEval ? ` (${all - canEval} employee(s) need data fixes)` : ''}</div></div>
          <div class="kpi"><div class="v">${avg != null ? avg.toFixed(2) : '–'}</div><div class="l">Average overall score</div></div>
          <div class="kpi"><div class="v" style="color:${flagged.length ? 'var(--bad)' : 'var(--ok)'}">${flagged.length}</div><div class="l">Evaluations with review flags</div></div>
          <div class="kpi"><div class="v">${state.criteria.length}</div><div class="l">Shared criteria used for everyone</div></div>
        </div></div>
      <div class="grid3" style="grid-template-columns:1fr 1fr">
        <div class="card"><h3>Rating distribution</h3><div class="bars">${dist.map((d) => `<div class="bar"><span>${d.s.v} · ${d.s.label}</span><div class="track"><div class="fill" style="width:${done.length ? (d.n / done.length) * 100 : 0}%;background:rgb(${BAND_COLORS[d.s.v].join(',')})"></div></div><b>${d.n}</b></div>`).join('')}</div></div>
        <div class="card"><h3>Evaluator comparison</h3><p class="hint">Large differences between evaluators usually mean the scale is being used differently, not that their teams perform differently.</p>
          <table class="t"><tr><th>Evaluator</th><th>Evaluations</th><th>Average</th><th>Others' average</th><th>Gap</th></tr>
          ${evaluatorStats(done).map((x) => { const g = x.othersAvg == null ? null : round2(x.avg - x.othersAvg); return `<tr><td>${esc(x.name)}</td><td>${x.n}</td><td>${x.avg.toFixed(2)}</td><td>${x.othersAvg == null ? '–' : x.othersAvg.toFixed(2)}</td><td>${g == null ? '–' : `<span class="badge ${Math.abs(g) >= RULES.evaluatorGap ? 'b-block' : 'b-done'}">${g > 0 ? '+' : ''}${g.toFixed(2)}</span>`}</td></tr>`; }).join('')}</table></div>
      </div>
      <div class="card"><h3>By job position</h3><table class="t"><tr><th>Position</th><th>Evaluated</th><th>Average</th><th>Lowest</th><th>Highest</th><th>Spread</th></tr>
        ${positionStats(done).map((p) => `<tr><td>${esc(p.position)}</td><td>${p.n}</td><td>${p.avg.toFixed(2)}</td><td>${p.min.toFixed(2)}</td><td>${p.max.toFixed(2)}</td><td>${(p.max - p.min).toFixed(2)}</td></tr>`).join('')}</table></div>
      <div class="card"><h3>Review flags</h3>
        ${flagged.length ? flagged.map((e) => `<div style="margin-bottom:12px"><div class="row"><b>${esc(e.name)}</b><span class="muted">${esc(e.position)} · ${overall(e).toFixed(2)} · evaluated by ${esc(evalOf(e.id).evaluator)}</span><span class="spacer"></span><button class="btn ghost small" data-open="${esc(e.id)}">Open evaluation</button></div>${flags[e.id].map((f) => `<div class="flag ${f.lvl === 'hi' ? 'hi' : ''}">${esc(f.msg)}</div>`).join('')}</div>`).join('') : '<ul class="issues"><li class="ok">✅ No consistency problems found.</li></ul>'}
        ${state.employees.filter((e) => !done.includes(e)).length ? `<h4 style="margin-top:14px">Not included yet</h4><ul class="issues">${state.employees.filter((e) => !done.includes(e)).map((e) => `<li class="warn">${esc(e.id)} ${esc(e.name)} — ${esc(employeeIssue(e) || (evalOf(e.id) ? 'evaluation is still a draft' : 'not evaluated'))}</li>`).join('')}</ul>` : ''}
        <div class="row" style="margin-top:12px"><span class="spacer"></span><button class="btn" id="btnToExport">Next: download PDF →</button></div></div>`;
    m.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { ui.selected = b.dataset.open; go(2); }));
    $('#btnToExport').onclick = () => go(4);
  }

  // Step 5
  function renderExport(m) {
    const done = completed(); const flags = computeFlags(); const nFlag = done.filter((e) => flags[e.id].length).length;
    const missing = state.employees.filter((e) => !done.includes(e));
    m.innerHTML = `<div class="card"><h2>Step 5 · Download the evaluation results (PDF)</h2>
      <p>The PDF contains a summary of all results, the consistency check, and one page per employee with scores, evidence, related SOP rules, comments and signature lines.</p>
      <ul class="issues">
        <li class="ok">✅ ${done.length} completed evaluation(s) will be included.</li>
        ${nFlag ? `<li class="warn">⚠️ ${nFlag} evaluation(s) have review flags. They will be marked "Review recommended" in the PDF.</li>` : ''}
        ${missing.length ? `<li class="warn">⚠️ ${missing.length} employee(s) are not complete and will be listed as "Not evaluated": ${missing.map((e) => esc(e.name)).join(', ')}.</li>` : ''}
      </ul>
      <label class="row" style="margin:12px 0"><input type="checkbox" id="optPages" checked> Include one page per employee</label>
      <div class="row"><span class="spacer"></span><button class="btn" id="btnPdf" ${done.length ? '' : 'disabled'}>⬇ Generate PDF</button></div></div>
      <div class="card"><h3>Preview</h3><div class="tablewrap"><table class="t"><tr><th>ID</th><th>Name</th><th>Position</th><th>Evaluator</th><th>Score</th><th>Rating</th><th>Flags</th></tr>
      ${done.map((e) => `<tr><td>${esc(e.id)}</td><td>${esc(e.name)}</td><td>${esc(e.position)}</td><td>${esc(evalOf(e.id).evaluator)}</td><td><b>${overall(e).toFixed(2)}</b></td><td>${bandOf(overall(e)).label}</td><td>${flags[e.id].length ? `<span class="badge b-flag">${flags[e.id].length} to review</span>` : '<span class="badge b-done">None</span>'}</td></tr>`).join('')}</table></div></div>`;
    $('#btnPdf').onclick = async () => {
      const ok = await confirmBox('Generate the PDF?', `<p>Create <b>${esc(pdfName())}</b> with ${done.length} completed evaluation(s)${missing.length ? ` and ${missing.length} listed as not evaluated` : ''}.${nFlag ? ` ${nFlag} result(s) will be marked "Review recommended".` : ''}</p><p class="hint">The file is saved to your Downloads folder. Nothing is sent anywhere.</p>`, 'Generate PDF');
      if (!ok) return;
      const doc = buildPdf({ pages: $('#optPages').checked });
      if (!window.claude) { doc.save(pdfName()); toast('PDF downloaded.'); return; } // local file
      const dl = await hostDownloads;
      if (!dl) { toast('Downloading is not available in this view. Open the app on claude.ai while signed in.'); return; }
      try { await dl.save({ filename: pdfName(), data: doc.output('blob') }); toast('PDF downloaded.'); }
      catch (e) { toast(e && e.code === 'declined' ? 'Download cancelled.' : 'The PDF could not be saved here (' + ((e && e.code) || 'error') + ').'); }
    };
  }
  function pdfName() { return 'Evaluation-Results_' + (state.settings.period || new Date().toISOString().slice(0, 10)).replace(/[^\w-]+/g, '-').replace(/-+/g, '-') + '.pdf'; }

  // ---------- PDF output ----------
  function buildPdf(opt = { pages: true }) {
    const { jsPDF } = window.jspdf; const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 14; const done = completed(); const flags = computeFlags();
    const brand = [79, 91, 213]; const ink = [31, 35, 64]; const muted = [100, 106, 138];
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const head = (title) => {
      doc.setFillColor(...brand); doc.rect(0, 0, W, 24, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(title, M, 11);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(`${state.settings.company || ''}${state.settings.period ? '  |  ' + state.settings.period : ''}`, M, 18);
      doc.setTextColor(...ink);
    };
    const h2 = (t, y) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...brand); doc.text(t, M, y); doc.setTextColor(...ink); doc.setFont('helvetica', 'normal'); return y + 3; };
    const tbl = (o) => { doc.autoTable(Object.assign({ theme: 'grid', styles: { fontSize: 8.6, cellPadding: 2, lineColor: [227, 229, 242], lineWidth: 0.2, textColor: ink, valign: 'top' }, headStyles: { fillColor: [236, 238, 254], textColor: ink, fontStyle: 'bold' }, margin: { left: M, right: M, top: 30 } }, o)); return doc.lastAutoTable.finalY; };
    const bandCell = (score) => { const b = bandOf(score); return { content: b.label, styles: { textColor: BAND_COLORS[b.v], fontStyle: 'bold' } }; };

    // Page 1: summary
    head('Performance Evaluation Results');
    doc.setFontSize(9); doc.setTextColor(...muted);
    doc.text(`Generated ${today} by Employee's Assistance${state.settings.hrName ? '  |  Prepared by ' + state.settings.hrName : ''}`, M, 31);
    doc.setTextColor(...ink);
    const avg = done.length ? done.reduce((a, e) => a + overall(e), 0) / done.length : 0;
    const nFlag = done.filter((e) => flags[e.id].length).length;
    const kpis = [[`${state.employees.length}`, 'Employees listed'], [`${done.length}`, 'Evaluations complete'], [avg ? avg.toFixed(2) : '-', 'Average score (1-5)'], [`${nFlag}`, 'Results to review']];
    kpis.forEach(([v, l], i) => {
      const x = M + i * 46; doc.setFillColor(246, 245, 251); doc.roundedRect(x, 35, 42, 19, 2, 2, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(15); if (i === 3 && nFlag) doc.setTextColor(208, 71, 63); doc.text(v, x + 4, 45); doc.setTextColor(...ink);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...muted); doc.text(l, x + 4, 51); doc.setTextColor(...ink);
    });
    let y = h2('Summary of results', 63);
    y = tbl({ startY: y, head: [['ID', 'Employee', 'Position', 'Evaluator', 'Score', 'Rating', 'Status']],
      body: done.sort((a, b) => overall(b) - overall(a)).map((e) => [e.id, e.name, e.position, evalOf(e.id).evaluator, { content: overall(e).toFixed(2), styles: { fontStyle: 'bold' } }, bandCell(overall(e)), flags[e.id].length ? { content: 'Review recommended', styles: { textColor: [163, 77, 0] } } : 'Final']),
      columnStyles: { 0: { cellWidth: 13 }, 4: { cellWidth: 14, halign: 'center' }, 6: { cellWidth: 28 } } });
    const missing = state.employees.filter((e) => !done.includes(e));
    if (missing.length) {
      y = h2('Not evaluated', y + 9);
      y = tbl({ startY: y, head: [['ID', 'Employee', 'Position', 'Reason']], body: missing.map((e) => [e.id, e.name, e.position || '-', employeeIssue(e) || (evalOf(e.id) ? 'Evaluation still in draft' : 'Not evaluated')]), columnStyles: { 0: { cellWidth: 13 } } });
    }
    const dist = SCALE.map((s) => [`${s.v} - ${s.label}`, done.filter((e) => bandOf(overall(e)).v === s.v).length]);
    if (y > 225) { doc.addPage(); head('Performance Evaluation Results'); y = 30; }
    y = h2('Rating distribution', y + 9);
    dist.forEach(([l, n], i) => {
      const yy = y + 2 + i * 6.5; doc.setFontSize(8.6); doc.text(l, M, yy + 3.5);
      doc.setFillColor(238, 240, 246); doc.rect(M + 48, yy, 110, 4.5, 'F');
      if (n) { doc.setFillColor(...BAND_COLORS[i + 1]); doc.rect(M + 48, yy, 110 * n / done.length, 4.5, 'F'); }
      doc.text(String(n), M + 162, yy + 3.5);
    });

    // Page 2: consistency
    doc.addPage(); head('Consistency Check'); y = 31;
    doc.setFontSize(9); doc.setTextColor(...muted);
    doc.text(doc.splitTextToSize('All employees were rated on the same criteria, weights and 1-5 scale. Overall score = sum(score x weight) / sum(weights). Scores of 1, 2 or 5 require at least 30 characters of evidence and a linked handbook/SOP rule. Flags below are prompts for HR/manager review, not automatic changes.', W - 2 * M), M, y);
    doc.setTextColor(...ink); y += 18;
    y = h2('Evaluator comparison', y);
    y = tbl({ startY: y, head: [['Evaluator', 'Evaluations', 'Average', "Others' average", 'Gap']], body: evaluatorStats(done).map((x) => { const g = x.othersAvg == null ? null : round2(x.avg - x.othersAvg); return [x.name, x.n, x.avg.toFixed(2), x.othersAvg == null ? '-' : x.othersAvg.toFixed(2), g == null ? '-' : { content: (g > 0 ? '+' : '') + g.toFixed(2), styles: Math.abs(g) >= RULES.evaluatorGap ? { textColor: [208, 71, 63], fontStyle: 'bold' } : {} }]; }) });
    y = h2('By job position', y + 9);
    y = tbl({ startY: y, head: [['Position', 'Evaluated', 'Average', 'Lowest', 'Highest', 'Spread']], body: positionStats(done).map((p) => [p.position, p.n, p.avg.toFixed(2), p.min.toFixed(2), p.max.toFixed(2), (p.max - p.min).toFixed(2)]) });
    y = h2('Review flags', y + 9);
    const fl = []; done.forEach((e) => flags[e.id].forEach((f) => fl.push([`${e.id} ${e.name}`, { content: f.msg, styles: f.lvl === 'hi' ? { textColor: [160, 40, 34] } : {} }])));
    y = tbl({ startY: y, head: [['Employee', 'What to review']], body: fl.length ? fl : [['-', 'No consistency problems found.']], columnStyles: { 0: { cellWidth: 45 } } });

    // Individual pages
    if (opt.pages) done.forEach((e) => {
      const ev = evalOf(e.id); doc.addPage(); head('Individual Evaluation');
      const sc = overall(e), b = bandOf(sc);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(e.name, M, 33);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...muted);
      doc.text(`${e.id}  |  ${e.position}  |  ${e.department || '-'}`, M, 38.5);
      doc.text(`Evaluator: ${ev.evaluator}  |  Review date: ${ev.date || '-'}`, M, 43);
      doc.setTextColor(...ink);
      doc.setFillColor(...BAND_COLORS[b.v]); doc.roundedRect(W - M - 46, 27, 46, 15, 2, 2, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(sc.toFixed(2) + ' / 5', W - M - 23, 34, { align: 'center' });
      doc.setFontSize(8); doc.text(b.label, W - M - 23, 39.5, { align: 'center' }); doc.setTextColor(...ink);
      let yy = tbl({ startY: 48, head: [['Criterion', 'Weight', 'Score', 'Evidence', 'SOP rule']],
        body: critsFor(e).map((c) => { const s = ev.scores[c.id]; return [`${c.id} ${c.name}`, c.weight + '%', { content: `${s.score} - ${SCALE[s.score - 1].label}`, styles: { textColor: BAND_COLORS[s.score], fontStyle: 'bold' } }, s.evidence, (s.refs || []).join(', ') || '-']; }),
        columnStyles: { 0: { cellWidth: 38 }, 1: { cellWidth: 14, halign: 'center' }, 2: { cellWidth: 27 }, 4: { cellWidth: 18 } } });
      const refs = [...new Set(critsFor(e).flatMap((c) => ev.scores[c.id].refs || []))].map((id) => state.sop.find((r) => r.id === id)).filter(Boolean);
      if (refs.length) yy = tbl({ startY: yy + 4, head: [['Rule', 'Handbook / SOP rule referred to']], body: refs.map((r) => [r.id, r.text]), columnStyles: { 0: { cellWidth: 16 } }, styles: { fontSize: 7.8, cellPadding: 1.6, lineColor: [227, 229, 242], lineWidth: 0.2, textColor: muted } });
      yy = tbl({ startY: yy + 4, body: [[{ content: 'Key strengths', styles: { fontStyle: 'bold' } }, ev.strengths || '-'], [{ content: 'Areas for improvement', styles: { fontStyle: 'bold' } }, ev.improvements || '-'], [{ content: 'Development actions', styles: { fontStyle: 'bold' } }, ev.development || '-']], columnStyles: { 0: { cellWidth: 38, fillColor: [246, 245, 251] } } });
      if (flags[e.id].length) yy = tbl({ startY: yy + 4, head: [['Review recommended before finalising']], body: flags[e.id].map((f) => [f.msg]), headStyles: { fillColor: [255, 240, 227], textColor: [163, 77, 0], fontStyle: 'bold' } });
      if (yy > 255) { doc.addPage(); head('Individual Evaluation'); yy = 30; }
      const sy = Math.max(yy + 16, 262);
      ['Evaluator', 'Employee', 'HR'].forEach((l, i) => { const x = M + i * 62; doc.setDrawColor(...muted); doc.line(x, sy, x + 52, sy); doc.setFontSize(8); doc.setTextColor(...muted); doc.text(`${l} signature & date`, x, sy + 4); });
      doc.setTextColor(...ink);
    });
    // footers
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(...muted); doc.text("Employee's Assistance - decision support only; the final rating is decided by the manager and HR. Confidential.", M, 290); doc.text(`Page ${i} of ${n}`, W - M, 290, { align: 'right' }); }
    return doc;
  }

  // ---------- global actions ----------
  $('#btnClear').onclick = async () => {
    if (!(await confirmBox('Clear all data?', '<p>This permanently deletes the employee list, criteria, rules and <b>all evaluations</b> stored by this app in this browser. It cannot be undone. (Your original PDF files are not affected.)</p>', 'Delete everything', true))) return;
    try { localStorage.removeItem(STORE); } catch (e) { /* storage blocked */ } state = blank(); ui = { step: 0, selected: null, files: { emp: null, crit: null, sop: null }, parseMsgs: [] }; render(); toast('All data cleared.');
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modalBg').hidden) $('#modalCancel').click(); });

  // ---------- installable app (website only; not in the offline file or on claude.ai) ----------
  const installable = /^https?:$/.test(location.protocol) && !window.claude && 'serviceWorker' in navigator && !!document.querySelector('link[rel="manifest"]');
  if (installable) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* app still works without it */ });
    let deferred = null; const ib = $('#btnInstall');
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; ib.hidden = false; });
    ib.onclick = async () => {
      if (!deferred) return; deferred.prompt();
      const choice = await deferred.userChoice; deferred = null; ib.hidden = true;
      toast(choice.outcome === 'accepted' ? 'Installed! Find "Employee\'s Assistance" on your desktop or Start menu.' : 'Install cancelled. You can install later from this button or the browser menu.');
    };
    window.addEventListener('appinstalled', () => { ib.hidden = true; });
    // iPhone/iPad never offer an install prompt: show how to add it to the Home Screen instead.
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    let hintOff = false; try { hintOff = localStorage.getItem('ea_ios_hint_off') === '1'; } catch (e) { /* ignore */ }
    if (ios && !standalone && !hintOff) {
      $('#iosHint').hidden = false;
      $('#iosHintClose').onclick = () => { $('#iosHint').hidden = true; try { localStorage.setItem('ea_ios_hint_off', '1'); } catch (e) { /* ignore */ } };
    }
  }

  // exposed for testing
  window.EA = { get state() { return state; }, buildPdf, loadSampleEvaluations, computeFlags, overall, completed, pdfName };
  render();
})();

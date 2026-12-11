/* H3, the Hallam Homework Hub.
 *
 * Ported from the claude.ai artifact. The marking (checker.js), the question
 * bank (bank.js) and the look are unchanged; what changed is everything the
 * claude.ai runtime used to do:
 *   - who you are: a student code checked against H3's own roster (h3_signin)
 *   - saving: h3_save, which merges newest-wins per question on the server
 *   - the teacher view: the IT site's staff key, checked in the database
 *
 * The browser never reads the H3 tables directly. Everything goes through the
 * security definer functions in supabase-h3.sql.
 *
 * Routes: #home (welcome), #chapter-<id>, #set-<id>, #leaderboard, #profile, #teacher.
 */
(() => {
  "use strict";

  // ---------- data ----------
  // Year 7 (bank.js) loads with the page. Other years load only when they are
  // first needed (loadYear), and push their sets into the same array, so SETS
  // always holds every loaded set; setById is rebuilt after each load.
  const BANK = window.H3_BANK = window.H3_BANK || { sets: [] };
  const SETS = BANK.sets = BANK.sets || [];
  let setById = {};
  const reindex = () => { setById = Object.fromEntries(SETS.map(s => [s.id, s])); };
  reindex();
  const Notes = window.H3Notes;

  // Years H3 offers, and the files each later year needs. Adding a chapter's
  // help panels for a year is one more entry in its list.
  const YEAR_FILES = {
    7: [],
    8: ['/h3test/bank-y8.js', '/h3test/helps-y8-ch1.js', '/h3test/helps-y8-ch2.js', '/h3test/helps-y8-ch3.js', '/h3test/helps-y8-ch4.js',
        '/h3test/helps-y8-ch5.js', '/h3test/helps-y8-ch6.js', '/h3test/helps-y8-ch7.js', '/h3test/helps-y8-ch8.js', '/h3test/helps-y8-ch9.js',
        '/h3test/helps-y8-ch10.js'],
    9: ['/h3test/bank-y9.js', '/h3test/helps-y9-ch1.js', '/h3test/helps-y9-ch2.js', '/h3test/helps-y9-ch3.js', '/h3test/helps-y9-ch4.js',
        '/h3test/helps-y9-ch5.js', '/h3test/helps-y9-ch6.js', '/h3test/helps-y9-ch7.js', '/h3test/helps-y9-ch8.js', '/h3test/helps-y9-ch9.js',
        '/h3test/helps-y9-ch10.js'],
    10: ['/h3test/bank-y10.js', '/h3test/helps-y10-ch1.js', '/h3test/helps-y10-ch2.js', '/h3test/helps-y10-ch3.js', '/h3test/helps-y10-ch4.js',
        '/h3test/helps-y10-ch5.js', '/h3test/helps-y10-ch6.js', '/h3test/helps-y10-ch7.js', '/h3test/helps-y10-ch8.js', '/h3test/helps-y10-ch9.js',
        '/h3test/helps-y10-ch10.js'],
  };
  const YEARS = Object.keys(YEAR_FILES).map(Number);
  const yearLoaded = { 7: true }, yearLoading = {};
  function loadYear(y) {
    if (yearLoaded[y] || !YEAR_FILES[y]) return Promise.resolve();
    if (!yearLoading[y]) {
      // All of a year's files download at once; async = false still runs them in list
      // order, so the bank is in before its panels whatever order they arrive in.
      yearLoading[y] = Promise.all(YEAR_FILES[y].map(src => new Promise(done => {
        const s = document.createElement('script');
        s.src = src; s.async = false;
        s.onload = done; s.onerror = done;   // a missing file just means no sets yet
        document.head.appendChild(s);
      }))).then(() => { yearLoaded[y] = true; reindex(); });
    }
    return yearLoading[y];
  }
  const loadAllYears = () => Promise.all(YEARS.map(loadYear));
  const yearOfSetId = (id) => { const m = /^y(\d+)-/.exec(id || ''); return m ? Number(m[1]) : 7; };

  // The year a student is looking at. Each visit starts on the year their roster
  // class starts with ("8A" -> 8); after that it stays on the year they last
  // opened for the rest of the visit. Students with no class year get their last
  // pick on this device, or Year 7.
  const LS_YEAR = 'h3-year';
  // A student's assigned year level is the number their roster class starts with
  // ("8B" -> 8). No number (or a year H3 does not have) means no assigned level.
  function assignedYear() {
    const m = /^\s*(\d{1,2})/.exec((state.me && state.me.class) || '');
    return m && YEARS.includes(Number(m[1])) ? Number(m[1]) : null;
  }
  // The pick is remembered per student, so a shared computer does not carry one
  // student's choice over to the next.
  const yearKey = () => LS_YEAR + ':' + ((state.me && state.me.code) || '');
  function chosenYear() {
    const read = (store) => { try { return Number(store.getItem(yearKey())); } catch (e) { return null; /* private mode */ } };
    let y = read(sessionStorage);
    if (!YEARS.includes(y)) y = assignedYear();
    if (!YEARS.includes(y)) y = read(localStorage);
    return YEARS.includes(y) ? y : 7;
  }
  function pickYear(y) {
    try { sessionStorage.setItem(yearKey(), String(y)); localStorage.setItem(yearKey(), String(y)); } catch (e) { /* private mode */ }
  }

  // Going outside your own year level asks first.
  function confirmOtherYear(current) {
    const own = assignedYear();
    const others = YEARS.filter(y => y !== current);
    const dlg = document.createElement('dialog');
    dlg.className = 'yr-modal';
    dlg.setAttribute('aria-labelledby', 'yr-modal-title');
    dlg.innerHTML = `
      <h2 id="yr-modal-title">Are you sure you want to access questions outside of your grade level?</h2>
      <p>You are in <b>Year ${esc(own)}</b>. Questions from another year level may be harder or cover things your class has not done yet. Your Year ${esc(own)} work stays saved either way.</p>
      <div class="yr-modal-actions">
        ${others.map(y => `<button class="btn" type="button" data-go="${y}">Yes, show Year ${y}</button>`).join('')}
        <button class="btn ghost" type="button" data-stay>Stay in Year ${esc(current)}</button>
      </div>`;
    document.body.appendChild(dlg);
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) { close(); pickYear(Number(go.dataset.go)); viewHome(); return; }
      if (e.target.closest('[data-stay]') || e.target === dlg) close();
    });
    dlg.addEventListener('cancel', () => dlg.remove());
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    const first = dlg.querySelector('[data-stay]'); if (first) first.focus();
  }

  const LS_RESULTS = 'h3-results-v1';     // per code: { code: results }
  const LS_SESSION = 'h3-session';         // the signed-in student row
  const LS_STAFF = 'itbasics-staff-key';   // shared with /teacher/ on purpose
  const REFRESH_MS = 20000;

  const app = document.getElementById('app');
  // Thick arrow for the back links, drawn in currentColor so it matches the link.
  const backArrow = '<svg class="back-arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M19 12H6M11.5 5.5 5 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const chip = document.getElementById('save-chip');

  const state = {
    me: null,             // { code, first_name, last_name, class }
    results: {},          // { setId: { qid: { v, ok, n, t } } }
    mode: 'local',        // 'local' | 'cloud'
    staffKey: '',
    staff: false,
    overview: null,       // teacher: rows from h3_overview
    teacherClass: '',
    teacherSet: null, teacherDetail: null, showKey: false,
    owedOnly: false,
  };

  let db = null;

  function store(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch (e) {}
  }
  function load(key, json) {
    try {
      const raw = localStorage.getItem(key);
      return json ? (raw ? JSON.parse(raw) : null) : (raw || '');
    } catch (e) { return json ? null : ''; }
  }

  // Results are kept per code, so two students sharing a computer never see
  // each other's ticks.
  function loadLocal() {
    const all = load(LS_RESULTS, true) || {};
    state.results = (state.me && all[state.me.code]) || {};
  }
  function saveLocal() {
    if (!state.me) return;
    const all = load(LS_RESULTS, true) || {};
    all[state.me.code] = state.results;
    store(LS_RESULTS, all);
  }

  // Keep whichever answer is newer, question by question.
  function merge(a, b) {
    const out = JSON.parse(JSON.stringify(a || {}));
    Object.keys(b || {}).forEach(sid => {
      out[sid] = out[sid] || {};
      Object.keys(b[sid] || {}).forEach(qid => {
        const l = b[sid][qid], r = out[sid][qid];
        if (!r || ((l && l.t) || 0) > (r.t || 0)) out[sid][qid] = l;
      });
    });
    return out;
  }

  function niceError(err) {
    const text = (err && (err.message || err.details)) || '';
    if (/Failed to fetch|NetworkError|network/i.test(text)) return "Couldn't reach the database. Check your connection and try again.";
    return text || 'Something went wrong. Try again.';
  }

  // ---------- cloud saving (one write at a time) ----------
  let saving = false, dirty = false;
  async function saveCloud() {
    if (state.mode !== 'cloud' || !db || !state.me) return;
    if (saving) { dirty = true; return; }
    saving = true;
    setChip('Saving...', '');
    const send = state.results;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await db.rpc('h3_save', { p_code: state.me.code, p_sets: send });
        if (res.error) throw res.error;
        // The server copy may hold work from another device: fold it in.
        state.results = merge(res.data || {}, state.results);
        saveLocal();
        setChip('Saved for your teacher', 'ok');
        break;
      } catch (e) {
        if (attempt === 0 && /fetch|network/i.test(String(e && e.message))) {
          await new Promise(r => setTimeout(r, 800 + Math.random() * 800));
          continue;
        }
        setChip('Not saved yet. Check your connection.', 'warn');
      }
    }
    saving = false;
    if (dirty) { dirty = false; saveCloud(); }
  }
  function persist() { saveLocal(); saveCloud(); }

  // The chip only appears when something is wrong (work not reaching the
  // teacher). "Saving" and "Saved" stay silent: saving is the normal case.
  function setChip(text, cls) {
    chip.textContent = text; chip.className = 'chip' + (cls ? ' ' + cls : '');
    chip.hidden = !(state.me && cls === 'warn');
  }

  // ---------- helpers ----------
  // Classes are stored with their year ("9MATE-27") so next year's 9MATE is a
  // different class, but the year is noise on screen: show "9MATE".
  const classLabel = (c) => String(c ?? '').replace(/-\d{2}$/, '');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Maths text: show a clean plain version first; swap in typeset maths once MathJax is ready.
  const plainMath = (t) => String(t ?? '')
    .replace(/\\dfrac\{([^}]*)\}\{([^}]*)\}|\\frac\{([^}]*)\}\{([^}]*)\}/g, (m, a, b, c, d) => `${a ?? c}/${b ?? d}`)
    .replace(/\\times/g, '×').replace(/\\div/g, '÷').replace(/\\,/g, ' ').replace(/\\square/g, '□')
    .replace(/\^\{(\d+)\}/g, (m, d) => d.split('').map(x => '⁰¹²³⁴⁵⁶⁷⁸⁹'[x]).join(''))
    .replace(/\\\$/g, '\u0000').replace(/\$/g, '').replace(/\u0000/g, '$')
    .replace(/ - /g, ' − ').replace(/\s+/g, ' ').trim();
  const mt = (t) => /\$|\\/.test(String(t ?? '')) ? `<span data-tex="${esc(t)}">${esc(plainMath(t))}</span>` : esc(t);
  let mathReady = false;
  const typeset = (el) => {
    if (!mathReady || !window.MathJax || !MathJax.typesetPromise) return;
    const spans = [...el.querySelectorAll('[data-tex]')];
    spans.forEach(sp => { sp.textContent = sp.dataset.tex; sp.removeAttribute('data-tex'); });
    if (spans.length) MathJax.typesetPromise(spans).catch(() => {});
  };
  const tick = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg>';
  const cross = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>';
  // A little green note (a folded slip of paper).
  const noteIcon = '<svg class="gn-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5z" fill="currentColor"/><path d="M15 3v4h4" fill="none" stroke="var(--note-fold)" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 12h8M8 15.5h8M8 9h4" stroke="var(--note-fold)" stroke-width="1.6" stroke-linecap="round"/></svg>';

  function setScore(set, res) {
    const r = res || {};
    const correct = set.questions.filter(q => r[q.id] && r[q.id].ok).length;
    const tried = set.questions.filter(q => r[q.id]).length;
    return { correct, tried, total: set.questions.length };
  }


  // Percent of a chapter's questions answered correctly. Rounded, except
  // that any progress shows at least 1% and only a fully finished chapter
  // shows 100%, so one right answer never reads as 0% and 99.6% never
  // claims to be done.
  function pctOf(correct, total) {
    if (!total || !correct) return 0;
    if (correct === total) return 100;
    return Math.min(99, Math.max(1, Math.round(100 * correct / total)));
  }
  function chapterPct(ch) {
    let correct = 0, total = 0;
    ch.sets.forEach(s => { const sc = setScore(s, state.results[s.id]); correct += sc.correct; total += sc.total; });
    return pctOf(correct, total);
  }

  // "1B Place value in ..." -> code "1B", rest "Place value in ..."
  function splitTitle(t) {
    const m = String(t || '').match(/^(\d+[A-Z]+)\s+(.*)$/);
    return m ? { code: m[1], rest: m[2] } : { code: '', rest: t };
  }

  const PLACEHOLDERS = {
    numeric: 'Type a number, e.g. 2.5 or 3/4',
    expression: 'Type an expression, e.g. 3x^2 + 2',
    list: 'Separate answers with commas, e.g. 2, -5',
    point: 'Type a point, e.g. (3, -1)',
    text: 'Type your answer',
    expanded: 'e.g. 4 x 100 + 7 x 10 + 2 x 1',
    qr: 'e.g. 17 r 3',
    brackets: 'Type it with brackets, e.g. (3 + 4) x 2',
    product: 'e.g. 5 x 21',
    placevalue: 'e.g. 600 or hundreds',
    ordered: 'Separate with commas, e.g. 12, 21, 112',
    powers: 'Use ^ for powers, e.g. 2^3 x 5',
    ratio: 'Use a colon, e.g. 3:4',
    inequality: 'e.g. x > 3 or x <= -2',
  };

  const REASONS = {
    unreadable: "We couldn't read that answer. Check how it's typed.",
    'not simplest': 'Check that your fraction is fully simplified.',
    'not factorised': 'Your answer needs to be in factorised form.',
    'not expanded': 'Your answer needs to be fully expanded.',
    'missing values': 'There are more answers to find.',
    'too many values': "You've given more answers than needed.",
    'not a number': 'Give your answer as a single number.',
    'not expanded form': 'Write each digit times its place value, joined with +.',
    'use index notation': 'Write the place values as powers of 10, e.g. 10^3.',
    'missing remainder': 'Include the remainder, e.g. 17 r 3.',
    'changed numbers': 'Keep the numbers and operations in the same order. Only add brackets.',
    'not a product': 'Write it as one number multiplied by another.',
    'not simplified': 'Simplify your answer as far as you can.',
    'not index form': 'Write it as a product using powers, e.g. 2^3 x 5.',
    'use powers': 'Write repeated factors as a power, e.g. 2^3 instead of 2 x 2 x 2.',
    'use mixed': 'Write it as a mixed numeral, e.g. 3 1/2 (a space between the whole number and the fraction).',
    'not proper': 'In a mixed numeral, the fraction part must be less than 1, e.g. 3 1/2 not 2 3/2.',
    'use improper': 'Write it as an improper fraction, e.g. 7/2.',
    'use fraction': 'Write it as a fraction, e.g. 3/4.',
    'use decimal': 'Write it as a decimal, e.g. 0.75.',
    'use percent': 'Write it as a percentage, with the % sign, e.g. 75%.',
    'use scientific': 'Write it in scientific notation, a number from 1 to just under 10 times a power of 10, e.g. 3.2 x 10^5.',
    'use surd':'Write it in simplest surd form, e.g. 2√3 (type 2sqrt3): take out every square factor and collect like surds.',
    'use ratio': 'Write it as a ratio with a colon, e.g. 3:4.',
    'write the equation': 'Write the equation from the question (with the letter in it), not its solution.',
    'not fully factorised': 'Take out every common factor, so nothing in the bracket shares a factor, e.g. 4(x + 2) not 2(2x + 4).',
    'use inequality': 'Write it as an inequality with a symbol, e.g. x > 3 or x <= -2.',
    'ratio not simplest': 'Simplify the ratio: whole numbers with no common factor, e.g. 3:4.',
  };

  function notesLine(n) {
    return `${n} green note${n === 1 ? '' : 's'}`;
  }
  // sum is Notes.summary(): sub-chapters from any chapter count towards the next note.
  function toNextText(sum) {
    return `${sum.toNext} more sub-chapter${sum.toNext === 1 ? '' : 's'} for your next green note`;
  }
  function bonusText(ch) {
    if (ch.full) return 'Chapter finished: bonus note earned';
    const left = ch.total - ch.done;
    return `Finish ${left === ch.total ? 'all' : 'the other'} ${left} sub-chapter${left === 1 ? '' : 's'} here for a bonus note`;
  }
  // A ring showing the road to the next green note: 3 segments, one per
  // sub-chapter finished (from any chapter) since the last note of 3.
  function noteRing(sum, cls) {
    const per = Notes.PER_NOTE;
    const filled = sum.done % per;
    const R = 15, C = 2 * Math.PI * R;
    const ticks = Array.from({ length: per }, (_, i) => {
      const a = (i * 2 * Math.PI) / per;
      const p = (r) => `${(20 + r * Math.cos(a)).toFixed(2)} ${(20 + r * Math.sin(a)).toFixed(2)}`;
      return `<path class="ring-tick" d="M${p(10)}L${p(20)}" stroke-width="2"/>`;
    }).join('');
    const label = `${filled} of ${per} sub-chapters towards your next green note`;
    return `<span class="note-ring ${cls || ''}" role="img" aria-label="${label}" title="${label}">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle class="ring-track" cx="20" cy="20" r="${R}" fill="none" stroke-width="5"/>
        <circle class="ring-fill" cx="20" cy="20" r="${R}" fill="none" stroke-width="5"
          stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - filled / per)).toFixed(2)}"/>
        ${ticks}
      </svg><span class="note-ring-mid"><b>${filled}/${per}</b></span></span>`;
  }

  // ---------- sign in ----------
  function viewSignin(message, isError) {
    app.innerHTML = `
      <div class="signin-wrap">
        <form class="signin-card" id="signin" autocomplete="off">
          <a class="portal-badge portal-snake" href="/" title="IT homework: Hallam IT Basics" aria-label="Go to the Hallam IT Basics sign-in">
            <svg viewBox="40 30 140 115" width="30" height="30" aria-hidden="true"><circle cx="110" cy="86" r="52" fill="#1C4587"/><path d="M 70 100 Q 110 132 150 100 Q 145 130 110 138 Q 75 130 70 100 Z" fill="#FFFF00"/><circle cx="92" cy="76" r="14" fill="#fff"/><circle cx="128" cy="76" r="14" fill="#fff"/><circle cx="94" cy="78" r="6.5" fill="#0f1226"/><circle cx="130" cy="78" r="6.5" fill="#0f1226"/><path d="M 90 116 Q 110 130 130 116" stroke="#0f1226" stroke-width="5" fill="none" stroke-linecap="round"/></svg>
          </a>
          <img class="h3-mark big on-light" src="/h3test/h3-mark-light.svg" alt="" width="72" height="72"><img class="h3-mark big on-dark" src="/h3test/h3-mark.svg" alt="" width="72" height="72">
          <h2>Welcome to H3</h2>
          <p class="lede">The Hallam Homework Hub. Sign in with your student code to start.</p>
          <label for="code" class="sr-only">Student code</label>
          <div class="answer-row">
            <input type="text" id="code" placeholder="e.g. ABC0012" maxlength="20" autocapitalize="characters" spellcheck="false" autofocus>
            <button class="btn" type="submit" id="signin-go">Sign in</button>
          </div>
          <p class="signin-msg ${isError ? 'is-error' : ''}" id="signin-msg" role="status">${esc(message || '')}</p>
          <p class="hint">It's the same code you use for everything at school. Not working? Ask your teacher to add you to H3.</p>
          <p class="hint"><a href="#teacher">Staff sign-in</a></p>
        </form>
      </div>`;
    document.getElementById('signin').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = document.getElementById('code').value.trim().toUpperCase();
      if (!code) return;
      const btn = document.getElementById('signin-go');
      btn.disabled = true;
      const m = document.getElementById('signin-msg');
      m.textContent = 'Signing in...'; m.className = 'signin-msg';
      const r = await signIn(code);
      if (!r.ok) { btn.disabled = false; m.textContent = r.error; m.className = 'signin-msg is-error'; }
    });
  }

  async function signIn(code) {
    if (!db) return { ok: false, error: "H3 can't reach its database right now. Check your connection and reload." };
    let res;
    try { res = await db.rpc('h3_signin', { p_code: code }); }
    catch (e) { return { ok: false, error: niceError(e) }; }
    if (res.error) return { ok: false, error: niceError(res.error) };
    const row = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!row) return { ok: false, error: "That code isn't on the H3 list. Check the spelling, or ask your teacher to add you." };
    enterAs(row);
    return { ok: true };
  }

  function enterAs(row) {
    state.me = meFrom(row);
    store(LS_SESSION, state.me);
    loadLocal();
    state.results = merge(row.sets || {}, state.results);
    saveLocal();
    state.mode = 'cloud';
    renderWho();
    // Push anything done on this device before signing in.
    saveCloud();
    if (!location.hash || location.hash === '#home') route(); else location.hash = '#home';
  }

  const meFrom = (row) => ({ code: row.code, first_name: row.first_name, last_name: row.last_name, class: row.class,
    house: row.house || '', icon: row.icon || '' });

  function signOut() {
    store(LS_SESSION, null);
    state.me = null; state.results = {}; state.mode = 'local';
    renderWho();
    if (location.hash && location.hash !== '#home') location.hash = '#home'; else route();
  }

  function renderWho() {
    const who = document.getElementById('who');
    if (state.me) {
      who.hidden = false;
      document.getElementById('who-name').textContent = state.me.first_name || state.me.code;
      document.getElementById('who-pic').innerHTML = avatarFor(state.me, 26);
      chip.hidden = !chip.classList.contains('warn');
    } else {
      who.hidden = true;
      chip.hidden = true;
    }
    document.getElementById('nav-home').hidden = !state.me;
    document.getElementById('nav-board').hidden = !state.me;
    document.getElementById('nav-teacher').hidden = !state.staff;
  }

  // ---------- student views ----------
  function viewHome() {
    if (!SETS.length) {
      app.innerHTML = `<div class="narrow"><h2>No homework yet</h2><p class="lede">Your teacher hasn't added any questions yet. Check back soon.</p></div>`;
      return;
    }
    const year = chosenYear();
    if (!yearLoaded[year]) {
      app.innerHTML = `<div class="narrow"><p class="lede">Loading Year ${esc(year)}...</p></div>`;
      loadYear(year).then(() => { if (!/^#?(set-|chapter-|teacher)/.test(location.hash.replace(/^#/, ''))) viewHome(); });
      return;
    }
    // The green note total counts every year with saved work, so load those too.
    const workYears = [...new Set(Object.keys(state.results || {}).map(yearOfSetId))].filter(y => YEARS.includes(y) && !yearLoaded[y]);
    if (workYears.length) Promise.all(workYears.map(loadYear)).then(() => { const h = location.hash.replace(/^#/, ''); if (!h || h === 'home') viewHome(); });
    const sum = Notes.summary(SETS, state.results);
    const started = SETS.some(s => setScore(s, state.results[s.id]).tried);
    const yearChapters = sum.chapters.filter(ch => ch.year === year);
    // Students with an assigned year see only that year, with an "other year levels"
    // link that asks first. Students without one (class has no year number) get tabs.
    const own = assignedYear();
    let tabs = '', outside = '';
    if (YEARS.length > 1 && own == null) {
      tabs = `<div class="year-tabs" role="group" aria-label="Year level">${YEARS.map(y =>
        `<button type="button" class="year-tab${y === year ? ' on' : ''}" data-year="${y}" aria-pressed="${y === year}">Year ${y}</button>`).join('')}</div>`;
    } else if (YEARS.length > 1 && year === own) {
      tabs = `<button type="button" class="other-years" id="other-years">Other year levels <span aria-hidden="true">›</span></button>`;
    } else if (YEARS.length > 1) {
      outside = `<div class="yr-outside" role="status"><span>You are looking at <b>Year ${esc(year)}</b>, outside your year level.</span>
        <button type="button" class="btn small" data-year="${own}" id="back-own">Back to Year ${esc(own)}</button></div>`;
    }
    app.innerHTML = `
      <section class="welcome">
        <div>
          <p class="eyebrow">H3 · Hallam Homework Hub</p>
          <h2>Welcome${started ? ' back' : ''}, ${esc(state.me.first_name || state.me.code)}</h2>
          <p class="lede">Pick a chapter, then a sub-chapter. Every <b>3 sub-chapters</b> you finish earns a <b>green note</b>, and they can come from any chapters: finish 1A, 2A and 3A and that's a note. Finishing a whole chapter earns a bonus one.</p>
        </div>
        <div class="gn-total" aria-label="${esc(notesLine(sum.earned))} earned">
          <div class="gn-stack">${noteIcon}<b>${sum.earned}</b></div>
          <small>green note${sum.earned === 1 ? '' : 's'} earned</small>
          <div class="gn-next">${noteRing(sum)}<small>next note</small></div>
        </div>
      </section>
      ${outside}
      <div class="list-head-row"><h3 class="list-head">Year ${esc(year)} chapters</h3>${tabs}</div>
      ${yearChapters.length ? '' : `<p class="lede">Year ${esc(year)} chapters are on their way. Check back soon.</p>`}
      <div class="sets chapters">
        ${yearChapters.map(ch => {
          const pct = chapterPct(ch);
          return `<a class="set-card chapter-card ${ch.full ? 'is-full' : ''}" href="#chapter-${esc(ch.id)}">
            <div class="chapter-top"><span class="chapter-id"><span class="chapter-num">${esc(ch.num)}</span><span class="chapter-pct" title="${pct}% of this chapter's questions correct">${pct}%</span></span>
              <span class="gn-dot ${ch.full ? 'on' : ''}" title="${esc(bonusText(ch))}">${noteIcon}</span></div>
            <h3>${esc(ch.name.replace(/^Chapter\s+\d+:\s*/i, ''))}</h3>
            <div class="meter" aria-hidden="true"><span style="width:${pct}%"></span></div>
            <div class="meter-row"><span>${ch.done} of ${ch.total} sub-chapters done</span></div>
          </a>`;
        }).join('')}
      </div>`;
    app.querySelectorAll('.year-tab, #back-own').forEach(b => b.addEventListener('click', () => {
      pickYear(Number(b.dataset.year)); viewHome();
    }));
    const other = document.getElementById('other-years');
    if (other) other.addEventListener('click', () => confirmOtherYear(year));
    typeset(app);
  }

  function viewChapter(id) {
    const sum = Notes.summary(SETS, state.results);
    const ch = sum.chapters.find(c => c.id === id);
    if (!ch) { location.hash = '#home'; return; }
    app.innerHTML = `
      <a class="back" href="#home">${backArrow}All Year ${esc(ch.year)} chapters</a>
      <div class="set-head">
        <div>
          <div class="key-meta" style="text-transform:uppercase;letter-spacing:.08em;font-weight:700">Year ${esc(ch.year)} · Chapter ${esc(ch.num)}</div>
          <h2>${esc(ch.name.replace(/^Chapter\s+\d+:\s*/i, ''))}</h2>
        </div>
        <div class="score"><b>${ch.done}/${ch.total}</b><small>sub-chapters done</small></div>
      </div>
      <div class="gn-banner">${noteRing(sum, 'big')}<span><b>${esc(notesLine(sum.earned))}</b> so far. ${esc(toNextText(sum))}. ${esc(bonusText(ch))}.</span></div>
      <div class="sets">
        ${ch.sets.map(s => {
          const sc = setScore(s, state.results[s.id]);
          const pct = pctOf(sc.correct, sc.total);
          const done = sc.correct === sc.total && sc.total > 0;
          const t = splitTitle(s.title);
          return `<a class="set-card ${done ? 'is-full' : ''}" href="#set-${esc(s.id)}">
            <h3>${t.code ? `<span class="set-code">${esc(t.code)}</span> ` : ''}${esc(t.rest)}</h3>
            ${s.description ? `<p>${esc(s.description)}</p>` : ''}
            <div class="meter" aria-hidden="true"><span style="width:${pct}%"></span></div>
            <div class="meter-row"><span>${sc.correct} of ${sc.total} correct</span>${sc.tried ? `<span class="set-pct">${pct}%</span>` : ''}<span>${done ? 'Done ✓' : sc.tried ? 'In progress' : 'Not started'}</span></div>
          </a>`;
        }).join('')}
      </div>`;
    typeset(app);
  }

  function inputFor(q, saved) {
    const locked = saved && saved.ok;
    if (q.type === 'choice') {
      return `<div class="choices" role="radiogroup" aria-label="Choices">
        ${(q.options || []).map((o, i) => `<label class="choice"><input type="radio" name="c-${esc(q.id)}" value="${i}" ${saved && String(saved.v) === String(i) ? 'checked' : ''} ${locked ? 'disabled' : ''}><span><b>${'ABCDEFGH'[i]}.</b> ${esc(o)}</span></label>`).join('')}
      </div>`;
    }
    // A plain currency sign goes in front ($ 12.50); a rate like $/L goes after.
    const front = q.units && /^[$£€]$/.test(q.units.trim());
    const pre = front ? `<span class="units">${esc(q.units)}</span>` : '';
    const post = q.units && !front ? `<span class="units">${esc(q.units)}</span>` : '';
    return `${pre}<input type="text" id="in-${esc(q.id)}" autocomplete="off" autocapitalize="off" spellcheck="false"
      aria-label="Answer to question" placeholder="${esc(PLACEHOLDERS[q.type] || PLACEHOLDERS.numeric)}"
      value="${saved ? esc(saved.v) : ''}" ${locked ? 'readonly' : ''}>${post}`;
  }

  function feedbackHtml(saved, reason) {
    if (!saved) return '';
    const mark = saved.ok
      ? `<span class="mark good">${tick} Correct</span>`
      : `<span class="mark bad">${cross} Incorrect</span>`;
    const note = !saved.ok && reason && REASONS[reason] ? `<span class="note">${esc(REASONS[reason])}</span>` : '';
    const tries = `<span class="tries">${saved.n} ${saved.n === 1 ? 'attempt' : 'attempts'}</span>`;
    return mark + note + tries;
  }

  function chapterIdOf(set) {
    const ch = Notes.chapters(SETS).find(c => c.sets.indexOf(set) !== -1);
    return ch ? ch.id : '';
  }
  // The number to show ("Chapter 3"); the id can be "y8-3".
  function chapterNumOf(set) {
    const ch = Notes.chapters(SETS).find(c => c.sets.indexOf(set) !== -1);
    return ch ? ch.num : '';
  }

  // Pictures for a question (figures.js draws them from a spec in bank.js).
  const figureHtml = (f) => (f && window.H3Figure) ? `<div class="qfig">${[].concat(f).map(window.H3Figure).join('')}</div>` : '';

  // "How do I work this out?" fold-out. The panels live in helps.js, one per
  // type of question; a question picks one with "help" in bank.js. Shown until
  // the question is answered right, the same as a hint.
  const helpHtml = (q) => {
    const body = q.help && window.H3_HELPS && window.H3_HELPS[q.help];
    if (!body) return '';
    return `<details class="qhelp">
      <summary><span class="qhelp-mark" aria-hidden="true">?</span>How do I work this out?<svg class="qhelp-chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>
      <div class="qhelp-body">${body}</div>
    </details>`;
  };

  // Questions in a row that share a help panel form a run. The panel sits on the
  // first question of the run that is not answered right yet. Returns that
  // question's index for the run containing question i, or null when the whole
  // run is done (or the question has no panel).
  function helpHolder(set, res, i) {
    const qs = set.questions, h = qs[i] && qs[i].help;
    if (!h || !window.H3_HELPS || !window.H3_HELPS[h]) return null;
    let a = i; while (a > 0 && qs[a - 1].help === h) a--;
    for (let k = a; k < qs.length && qs[k].help === h; k++) {
      const r = res[qs[k].id];
      if (!(r && r.ok)) return k;
    }
    return null;
  }

  function viewSet(id) {
    const set = setById[id];
    if (!set) { location.hash = '#home'; return; }
    const res = state.results[set.id] || {};
    const sc = setScore(set, res);
    const chId = chapterIdOf(set);
    // One help panel per run of questions that share it, on the first question
    // of the run that is not done yet (see helpHolder). Copies on every question
    // were a wall of green.
    const holders = new Set(set.questions.map((q, i) => helpHolder(set, res, i)).filter(i => i != null));
    app.innerHTML = `
      <div class="narrow">
        <a class="back" href="#chapter-${esc(chId)}">${backArrow}${(set.year || 7) !== 7 ? `Year ${esc(set.year)} · ` : ''}Chapter ${esc(chapterNumOf(set))}</a>
        <div class="set-head">
          <div>
            ${set.chapter ? `<div class="key-meta" style="text-transform:uppercase;letter-spacing:.08em;font-weight:700">${esc(set.chapter)}</div>` : ''}
            <h2>${esc(set.title)}</h2>
          </div>
          <div class="score" id="score"><b>${sc.correct}/${sc.total}</b><small>correct</small></div>
        </div>
        <div id="celebrate"></div>
        <details class="how">
          <summary>How to type your answers</summary>
          <ul>
            <li>Fractions: <code>3/4</code>, mixed numbers: <code>1 1/2</code></li>
            <li>Powers: <code>x^2</code>, square roots: <code>sqrt(5)</code>, pi: <code>pi</code></li>
            <li>Multiply with <code>*</code> or just write terms together: <code>3x</code>, <code>2(x+1)</code></li>
            <li>More than one answer: separate with commas, <code>4, -1</code></li>
            <li>Points: <code>(2, -3)</code>. You can leave off units like cm.</li>
          </ul>
        </details>
        <ol class="qlist">
          ${set.questions.map((q, i) => {
            const saved = res[q.id];
            const cls = saved ? (saved.ok ? 'is-correct' : 'is-wrong') : '';
            const prev = set.questions[i - 1];
            let lead = '';
            if (q.section && (!prev || prev.section !== q.section)) lead += `<li class="section-head" aria-hidden="false"><h3>${esc(q.section)}</h3></li>`;
            const qn = (x) => x && String(x.label || '').replace(/[a-z]+$/, '');
            if (q.stem && (!prev || prev.stem !== q.stem || qn(prev) !== qn(q))) lead += `<li class="stem"><span class="stem-num">${esc(qn(q))}</span><div class="stem-body"><p>${mt(q.stem)}</p>${figureHtml(q.stemFigure)}</div></li>`;
            return lead + `<li class="q ${cls}" id="card-${esc(q.id)}" data-qid="${esc(q.id)}">
              <div class="qnum">${esc(q.label || (i + 1))}</div>
              <div class="qbody">
                ${figureHtml(q.figure)}
                <p class="prompt">${mt(q.prompt)}</p>
                <form class="answer-row" data-qid="${esc(q.id)}">
                  ${inputFor(q, saved)}
                  <button class="btn" type="submit" ${saved && saved.ok ? 'disabled' : ''}>${saved && saved.ok ? 'Done' : 'Check'}</button>
                </form>
                ${q.hint && !(saved && saved.ok) ? `<p class="hint">${esc(q.hint)}</p>` : ''}
                ${holders.has(i) ? helpHtml(q) : ''}
                <div class="feedback" aria-live="polite">${feedbackHtml(saved)}</div>
              </div>
            </li>`;
          }).join('')}
        </ol>
      </div>`;
    app.querySelectorAll('form.answer-row').forEach(f => f.addEventListener('submit', onCheck));
    typeset(app);
  }

  function onCheck(ev) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const qid = form.dataset.qid;
    const setId = location.hash.slice(5);
    const set = setById[setId];
    const q = set && set.questions.find(x => x.id === qid);
    if (!q) return;
    let value;
    if (q.type === 'choice') {
      const picked = form.querySelector('input[type=radio]:checked');
      if (!picked) return;
      value = picked.value;
    } else {
      value = form.querySelector('input[type=text]').value.trim();
      if (!value) { form.querySelector('input').focus(); return; }
    }
    const before = Notes.summary(SETS, state.results).earned;
    const result = Checker.check(q, value);
    const res = state.results[setId] = state.results[setId] || {};
    const prev = res[qid];
    // Don't count an unreadable entry or the same wrong answer twice as a new attempt
    const sameAsBefore = prev && !prev.ok && String(prev.v) === String(value);
    const n = (prev ? prev.n : 0) + (sameAsBefore || result.reason === 'unreadable' ? 0 : 1);
    res[qid] = { v: value, ok: !!result.correct, n: Math.max(n, 1), t: Date.now() };
    persist();

    // update this card in place
    const card = document.getElementById('card-' + qid);
    card.classList.toggle('is-correct', result.correct);
    card.classList.toggle('is-wrong', !result.correct);
    card.querySelector('.feedback').innerHTML = feedbackHtml(res[qid], result.reason);
    if (result.correct) {
      form.querySelectorAll('input').forEach(i => { i.readOnly = true; if (i.type === 'radio') i.disabled = true; });
      const b = form.querySelector('button'); b.disabled = true; b.textContent = 'Done';
      const h = card.querySelector('.hint'); if (h) h.remove();
      // The run's help panel moves on to the next question in the run that is
      // still to do, keeping its open or closed state. Once the run is done it goes.
      const hp = card.querySelector('.qhelp');
      if (hp) {
        const idx = set.questions.findIndex(x => x.id === qid);
        const to = helpHolder(set, res, idx);
        const toCard = to != null && document.getElementById('card-' + set.questions[to].id);
        if (toCard) toCard.querySelector('.qbody').insertBefore(hp, toCard.querySelector('.feedback'));
        else hp.remove();
      }
      // move focus to the next unanswered question
      const next = card.nextElementSibling && card.nextElementSibling.querySelector('input:not([readonly]):not([disabled])');
      if (next) next.focus();
    }
    const sc = setScore(set, res);
    document.getElementById('score').innerHTML = `<b>${sc.correct}/${sc.total}</b><small>correct</small>`;

    // Just finished the set? Say so, and say if it earned a green note.
    if (result.correct && sc.correct === sc.total) {
      const after = Notes.summary(SETS, state.results);
      const gained = after.earned - before;
      const ch = after.chapters.find(c => c.sets.indexOf(set) !== -1);
      document.getElementById('celebrate').innerHTML = `<div class="gn-banner celebrate">${noteIcon}<span>
        <b>${esc(set.title.split(' ')[0])} done!</b>
        ${gained > 0 ? `You earned <b>${gained} green note${gained === 1 ? '' : 's'}</b>${ch && ch.full ? ', including the bonus for finishing the chapter' : ''}. Your teacher can see it.` : esc(toNextText(after)) + '.'}
        <a href="#chapter-${esc(chapterIdOf(set))}">Back to the chapter</a></span></div>`;
      document.getElementById('celebrate').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      celebratePopup(set, after, ch, gained);
    }
  }

  // ---------- sub-chapter finished: popup, confetti, progress ring ----------
  // The ring is the road to the next green note: three sub-chapters make a
  // note, so each one fills a third of it. It animates from where it was
  // before this set to where it is now, and fills up completely when a note
  // is earned (every third set, or the bonus for finishing the chapter).
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function celebratePopup(set, sum, ch, gained) {
    const per = Notes.PER_NOTE;
    const prevDone = Math.max(0, sum.done - 1);
    const from = (prevDone % per) / per;
    const full = gained > 0;
    const to = full ? 1 : (sum.done % per) / per;
    const R = 54, C = 2 * Math.PI * R;
    const ticks = Array.from({ length: per }, (_, i) => {
      const a = (i * 2 * Math.PI) / per;
      const p = (r) => `${(70 + r * Math.cos(a)).toFixed(2)} ${(70 + r * Math.sin(a)).toFixed(2)}`;
      return `<path class="ring-tick" d="M${p(44)}L${p(64)}" stroke-width="4"/>`;
    }).join('');
    const code = splitTitle(set.title).code || set.title;
    const left = sum.toNext;
    const headline = full
      ? `You earned ${gained === 1 ? 'a green note' : gained + ' green notes'}!`
      : `${code} done!`;
    const line = full
      ? (ch && ch.full ? `${esc(code)} done, and that finishes the whole chapter, bonus note included. Your teacher can see it.` : `${esc(code)} done. Your teacher can see it.`)
      : `${left} more sub-chapter${left === 1 ? '' : 's'} for your next green note.`;
    const mid = full
      ? `<span class="ring-note">${noteIcon}</span><b class="ring-plus">+${gained}</b>`
      : `<b>${sum.done % per}/${per}</b><small>next note</small>`;

    const dlg = document.createElement('dialog');
    dlg.className = 'cele' + (full ? ' is-full' : '');
    dlg.setAttribute('aria-labelledby', 'cele-h');
    dlg.innerHTML = `
      <canvas aria-hidden="true"></canvas>
      <div class="cele-card">
        <div class="cele-ring" role="img" aria-label="${full ? 'Green note earned' : `${sum.done % per} of ${per} sub-chapters towards your next green note`}">
          <svg viewBox="0 0 140 140" aria-hidden="true">
            <circle class="ring-track" cx="70" cy="70" r="${R}" fill="none" stroke-width="14"/>
            <circle class="ring-fill" cx="70" cy="70" r="${R}" fill="none" stroke-width="14" stroke-linecap="butt"
              stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - from)).toFixed(2)}"/>
            ${ticks}
          </svg>
          <div class="ring-mid">${mid}</div>
        </div>
        <h2 id="cele-h">${esc(headline)}</h2>
        <p>${line}</p>
        <div class="cele-actions">
          <a class="btn" href="#chapter-${esc(chapterIdOf(set))}" data-close>Back to the chapter</a>
          <button class="btn ghost" type="button" data-close>Stay here</button>
        </div>
      </div>`;
    document.body.appendChild(dlg);
    const close = () => { if (dlg.open) dlg.close(); };
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) close(); });
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    dlg.querySelector('.btn').focus();

    const fill = dlg.querySelector('.ring-fill');
    const target = (C * (1 - to)).toFixed(2);
    if (reduceMotion()) { fill.style.transition = 'none'; fill.setAttribute('stroke-dashoffset', target); return; }
    requestAnimationFrame(() => requestAnimationFrame(() => fill.setAttribute('stroke-dashoffset', target)));
    confetti(dlg.querySelector('canvas'), full ? 220 : 140);
  }

  // A short burst of green confetti (and a little Hallam red) from the popup.
  function confetti(canvas, count) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    const colours = ['#3ff58a', '#1f9d55', '#0c9447', '#4cc985', '#d8ffe7', '#ffffff', '#c31030'];
    const weights = [4, 3, 3, 3, 2, 2, 1];
    const pick = () => { let r = Math.random() * 18; for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return colours[i]; } return colours[0]; };
    const bits = Array.from({ length: count }, () => {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
      const speed = 7 + Math.random() * 9;
      return {
        x: W / 2 + (Math.random() - 0.5) * 80, y: H * 0.42,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        w: 6 + Math.random() * 6, h: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
        c: pick(), round: Math.random() < 0.25
      };
    });
    const start = performance.now();
    function frame(now) {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      const fade = t > 2400 ? Math.max(0, 1 - (t - 2400) / 600) : 1;
      bits.forEach(b => {
        b.vy += 0.28; b.vx *= 0.99; b.vy *= 0.99;
        b.x += b.vx; b.y += b.vy; b.rot += b.vr;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(b.x, b.y); ctx.rotate(b.rot);
        ctx.fillStyle = b.c;
        if (b.round) { ctx.beginPath(); ctx.arc(0, 0, b.h / 2 + 1, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h * Math.abs(Math.cos(b.rot * 2)) + 1);
        ctx.restore();
      });
      if (t < 3000 && canvas.isConnected) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, W, H);
    }
    requestAnimationFrame(frame);
  }

  // ---------- teacher ----------
  function keyText(q) {
    if (q.type === 'choice') { const i = typeof q.answer === 'number' ? q.answer : 'abcdefgh'.indexOf(String(q.answer).toLowerCase()); return `${'ABCDEFGH'[i]}. ${(q.options || [])[i]}`; }
    if (q.type === 'qr') return `${q.answer[0]} r ${q.answer[1]}`;
    if (q.type === 'expanded') { const d = String(q.answer); return d.split('').map((c, i) => [c, d.length - 1 - i]).filter(([c]) => c !== '0').map(([c, p]) => q.index ? (p === 0 ? `${c} × 1` : `${c} × 10^${p}`) : `${c} × ${Math.pow(10, p)}`).join(' + '); }
    const a = Array.isArray(q.answer) ? q.answer.join(', ') : q.answer;
    return a + (q.accept && q.accept.length ? `  (also: ${q.accept.join(' | ')})` : '');
  }
  function keyMeta(q) {
    const m = [q.type];
    if (q.dp != null) m.push(`${q.dp} d.p.`);
    if (q.tolerance != null) m.push(`±${q.tolerance}`);
    if (q.simplest) m.push('simplest form');
    if (q.form) m.push(q.form);
    return m.join(' · ');
  }

  async function keyWorks(key) {
    if (!key || !db) return false;
    try {
      const res = await db.rpc('it_is_staff', { p_key: key });
      return !res.error && res.data === true;
    } catch (e) { return false; }
  }

  function viewStaffGate(message) {
    app.innerHTML = `
      <div class="signin-wrap">
        <form class="signin-card" id="staff-form" autocomplete="off">
          <h2>Staff sign-in</h2>
          <p class="lede">Enter your staff key. It's the same key as the IT teacher page, and this device remembers it.</p>
          <label for="staff-key" class="sr-only">Staff key</label>
          <div class="answer-row">
            <input type="password" id="staff-key" placeholder="Staff key" autofocus>
            <button class="btn" type="submit">Unlock</button>
          </div>
          <p class="signin-msg ${message ? 'is-error' : ''}" id="staff-msg" role="status">${esc(message || '')}</p>
          <p class="hint"><a href="#home">Back to student sign-in</a></p>
        </form>
      </div>`;
    document.getElementById('staff-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = document.getElementById('staff-key').value.trim();
      const m = document.getElementById('staff-msg');
      m.textContent = 'Checking...'; m.className = 'signin-msg';
      if (await keyWorks(val)) {
        state.staffKey = val; state.staff = true; store(LS_STAFF, val);
        renderWho();
        loadTeacher();
        loadOverview();
        viewTeacher();
      } else {
        m.textContent = 'That staff key was not recognised.'; m.className = 'signin-msg is-error';
      }
    });
  }

  // ---- demo classes (playground only) ----
  // /h3test/?demo#teacher adds three made-up Year 8 classes of 20, with
  // made-up progress, so the teacher view can be tried with a full room.
  // They live only in this browser tab: nothing about them is sent to the
  // database, and Give, -1 and Remove on them change only the local copy.
  const DEMO = new URLSearchParams(location.search).has('demo');
  const DEMO_CLASSES = ['8MATA-27', '8MATB-27', '8MATC-27'];
  const isDemo = (code) => DEMO && /^DEMO\d+$/.test(code);
  let demoRows = null;
  function makeDemoRows() {
    // Chapter order, so made-up progress fills Ch 1 before Ch 2 like a real class.
    const sets = Notes.chapters(SETS.filter(s => (s.year || 7) === 8)).reduce((a, c) => a.concat(c.sets), []);
    const first = ['Sam', 'Ava', 'Noah', 'Mia', 'Leo', 'Zara', 'Omar', 'Ivy', 'Jack', 'Aisha', 'Liam', 'Hana', 'Ethan', 'Sofia', 'Ali', 'Grace', 'Ryan', 'Nina', 'Kai', 'Ruby'];
    const last = ['Smith', 'Nguyen', 'Khan', 'Brown', 'Patel', 'Ahmadi', 'Wilson', 'Tran', 'Singh', 'Lee', 'Martin', 'Hassan', 'Kelly', 'Chen', 'Ali', 'Jones', 'Murphy', 'Pham', 'Clark', 'Ward'];
    let seed = 2027;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const midnight = new Date().setHours(0, 0, 0, 0), sinceMidnight = Date.now() - midnight;
    const rows = [];
    DEMO_CLASSES.forEach((cls, ci) => {
      for (let i = 0; i < 20; i++) {
        const n = ci * 20 + i;
        const reach = Math.floor(rnd() * rnd() * 30);   // most near the start, a few well ahead
        const res = {};
        for (let k = 0; k < reach && k < sets.length; k++) {
          const s = sets[k], full = rnd() < 0.7, r = {};
          // About half the students did their latest couple of sets today (the leaderboard's Today).
          const t = k >= reach - 2 && rnd() < 0.5 ? midnight + Math.floor(rnd() * sinceMidnight)
            : midnight - (1 + Math.floor(rnd() * 20)) * 86400000;
          s.questions.forEach((q, j) => { if (full || j < s.questions.length * rnd()) r[q.id] = { v: '1', ok: full || rnd() < 0.6, n: 1, t }; });
          res[s.id] = r;
        }
        rows.push({
          code: 'DEMO' + String(n + 1).padStart(3, '0'),
          first_name: first[i], last_name: last[(i * 7 + ci) % 20], class: cls,
          notes_issued: Math.floor(rnd() * 3), sets: res,
          house: AV ? AV.HOUSES[(n * 3 + ci) % 4].id : '', icon: AV && n % 5 !== 4 ? AV.SHAPES[(n * 7) % 13].id : '',
          updated_at: reach ? new Date(Date.now() - Math.floor(rnd() * 14) * 86400000).toISOString() : null,
        });
      }
    });
    return rows;
  }

  // ---------- icons (house colour + shape) ----------
  // The drawings and houses are the IT site's own (avatars.js), so a student
  // looks the same on both sites. Stored on the roster row as house and icon.
  // Before they pick, their initial shows on a house disc.
  const AV = window.ITAvatars || null;
  function avatarFor(r, size) {
    if (!AV || !r) return '';
    return AV.render({ shape: r.icon || null, house: r.house || AV.DEFAULT_HOUSE }, r.first_name || r.name || r.code, size);
  }
  // The eight earned shapes unlock with green notes here (H3 has no levels):
  // the gem with your first note, the Level 4 ones at 2, robot at 3, crown at 5.
  const notesToUnlock = (shapeId) => AV ? Math.max(0, AV.requiredLevel(shapeId) - 2) : 0;
  let avatarFlash = 0;

  function viewProfile() {
    if (!AV) { app.innerHTML = `<div class="narrow"><p class="lede">Icons couldn't load. Try reloading the page.</p></div>`; return; }
    // Unlocks count green notes from every year with work in it, so load those years first.
    const years = [...new Set(Object.keys(state.results || {}).map(yearOfSetId))].filter(y => YEARS.includes(y) && !yearLoaded[y]);
    if (years.length) {
      app.innerHTML = `<div class="narrow"><p class="lede">Loading...</p></div>`;
      Promise.all(years.map(loadYear)).then(() => { if (location.hash === '#profile') viewProfile(); });
      return;
    }
    const notes = Notes.summary(SETS, state.results).earned;
    const me = state.me;
    const house = AV.HOUSES.find(h => h.id === me.house);
    app.innerHTML = `
      <div class="narrow">
        <h2>My icon</h2>
        <p class="lede">It sits next to your name on the leaderboard. Tap anything to change it: it saves straight away.</p>
        <div class="av-preview">
          ${avatarFor(me, 76)}
          <div class="av-preview-text">
            <strong>${esc(me.first_name || me.code)}${me.class ? ` · ${esc(classLabel(me.class))}` : ''}</strong>
            <span>${me.icon && house ? esc(house.name) : 'No icon picked yet, so your initial shows instead.'}</span>
          </div>
          <span class="av-saved" id="av-saved" role="status"></span>
        </div>
        <h3 class="av-label">House colour</h3>
        <div class="av-houses" role="radiogroup" aria-label="House colour">${AV.HOUSES.map(h => `
          <button type="button" class="av-house" role="radio" aria-checked="${h.id === me.house}" data-house="${h.id}">
            <span class="av-dot" style="background:${h.colour}"></span>${esc(h.name)}</button>`).join('')}
        </div>
        <h3 class="av-label">Icon</h3>
        <p class="key-meta">Eight unlock with green notes. You have ${notes}.</p>
        <div class="av-grid" role="radiogroup" aria-label="Icon">${AV.SHAPES.map(sh => {
          const need = notesToUnlock(sh.id), shut = notes < need;
          return `<button type="button" class="av-choice${shut ? ' locked' : ''}" role="radio" aria-checked="${sh.id === me.icon}"
            ${shut ? 'aria-disabled="true"' : ''} data-shape="${sh.id}" title="${esc(shut ? `${sh.label}: unlocks at ${need} green note${need === 1 ? '' : 's'}` : sh.label)}">
            ${AV.svg(sh.id, me.house || AV.DEFAULT_HOUSE, 44)}
            ${shut ? `<span class="av-lock">${need} ${noteIcon}</span>` : ''}
            <span class="av-choice-label">${esc(sh.label)}</span></button>`;
        }).join('')}
        </div>
      </div>`;
    app.querySelector('.narrow').addEventListener('click', (e) => {
      const hb = e.target.closest('[data-house]'), sb = e.target.closest('[data-shape]');
      if (!hb && !sb) return;
      const next = { house: me.house || AV.DEFAULT_HOUSE, icon: me.icon || '' };
      if (hb) next.house = hb.dataset.house;
      if (sb) {
        const need = notesToUnlock(sb.dataset.shape);
        if (notes < need) { flashAvatar(`Earn ${need} green note${need === 1 ? '' : 's'} to unlock this one`, 'info'); return; }
        // Tapping the one you have takes it off again, back to your initial.
        next.icon = next.icon === sb.dataset.shape ? '' : sb.dataset.shape;
      }
      saveAvatar(next);
    });
  }
  function flashAvatar(text, tone) {
    const el = document.getElementById('av-saved');
    if (!el) return;
    el.textContent = text; el.className = 'av-saved show' + (tone ? ' ' + tone : '');
    clearTimeout(avatarFlash);
    avatarFlash = setTimeout(() => { el.textContent = ''; el.className = 'av-saved'; }, 2600);
  }
  async function saveAvatar(next) {
    const before = { house: state.me.house, icon: state.me.icon };
    Object.assign(state.me, next);
    store(LS_SESSION, state.me);
    Object.keys(boardCache).forEach(k => delete boardCache[k]);
    renderWho();
    viewProfile();
    // ?demo is for trying things out: the pick stays in this browser.
    if (DEMO) { flashAvatar('Saved in this browser only (demo)', 'ok'); return; }
    try {
      if (!db) throw new Error('offline');
      const res = await db.rpc('h3_set_avatar', { p_code: state.me.code, p_house: next.house, p_icon: next.icon });
      if (res.error) throw res.error;
      flashAvatar('Saved', 'ok');
    } catch (e) {
      // Not saved: put it back, so the page never shows a pick the leaderboard doesn't have.
      Object.assign(state.me, before);
      store(LS_SESSION, state.me);
      renderWho();
      if (location.hash === '#profile') viewProfile();
      flashAvatar(/h3_set_avatar|PGRST202|Could not find/i.test(String(e && (e.message || e.code))) ? "Icons aren't switched on yet. Check back soon." : niceError(e), 'warn');
    }
  }

  // ---------- leaderboard ----------
  // Questions answered correctly, for My class or Whole school, Today or All
  // time. The database works it out (h3_leaderboard, in
  // supabase-h3-leaderboard.sql) and sends back only first name plus initial,
  // class and count, never anyone's answers. With ?demo the board is built
  // here instead, from the made-up classes, by the same rules.
  const LS_BOARD = 'h3-board';
  const boardCache = {};   // 'scope|period' -> { rows, at }, so flicking the toggles doesn't re-ask
  let boardSeq = 0;
  function boardPrefs() {
    const p = load(LS_BOARD, true) || {};
    return { scope: p.scope === 'school' ? 'school' : 'class', period: p.period === 'today' ? 'today' : 'all' };
  }
  const peopleIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2" fill="currentColor"/><circle cx="17" cy="9" r="2.6" fill="currentColor"/><path d="M2.5 19c.6-3.6 3.2-5.6 6.5-5.6s5.9 2 6.5 5.6zM15.6 13.6c3 0 5.3 1.8 5.9 5.4h-4.3" fill="currentColor"/></svg>';
  const globeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3z"/></svg>';

  // The browser copy of h3_leaderboard's rules: right answers only, each
  // sub-chapter counted up to its real number of questions.
  function countCorrect(sets, since, until) {
    let total = 0;
    Object.keys(sets || {}).forEach(sid => {
      const s = setById[sid], qs = (sets || {})[sid] || {};
      if (!s) return;
      const n = Object.keys(qs).filter(q => qs[q] && qs[q].ok === true && (qs[q].t || 0) >= since && (qs[q].t || 0) < until).length;
      total += Math.min(n, s.questions.length);
    });
    return total;
  }
  function demoBoard(scope, period) {
    if (!demoRows) demoRows = makeDemoRows();
    const myClass = DEMO_CLASSES[0];
    const today = period === 'today';
    const since = today ? new Date().setHours(0, 0, 0, 0) : 0, until = today ? Date.now() + 600000 : Infinity;
    const me = { first_name: state.me.first_name, last_name: state.me.last_name, class: myClass, house: state.me.house, icon: state.me.icon, sets: state.results, me: true };
    const board = demoRows.concat([me]).filter(r => scope === 'school' || r.class === myClass).map(r => ({
      name: `${r.first_name} ${(r.last_name || '').slice(0, 1)}`.trim(), class: r.class, house: r.house, icon: r.icon,
      correct: countCorrect(r.sets, since, until), is_me: !!r.me,
    }));
    board.sort((a, b) => b.correct - a.correct || a.name.localeCompare(b.name));
    board.forEach((r, i) => { r.place = i && r.correct === board[i - 1].correct ? board[i - 1].place : i + 1; });
    return board.filter(r => scope !== 'school' || (r.place <= 10 && r.correct > 0) || r.is_me);
  }
  async function fetchBoard(scope, period) {
    if (DEMO) { await loadAllYears(); return demoBoard(scope, period); }
    const key = scope + '|' + period, hit = boardCache[key];
    if (hit && Date.now() - hit.at < 30000) return hit.rows;
    if (!db) throw new Error("Couldn't reach the database. Check your connection and try again.");
    const res = await db.rpc('h3_leaderboard', { p_code: state.me.code, p_scope: scope, p_period: period });
    if (res.error) throw res.error;
    boardCache[key] = { rows: res.data || [], at: Date.now() };
    return boardCache[key].rows;
  }
  function boardError(err) {
    const text = String((err && (err.message || err.code)) || '');
    if (/PGRST202|Could not find the function|h3_leaderboard/i.test(text)) return "The leaderboard isn't switched on yet. Check back soon.";
    return niceError(err);
  }

  function viewBoard() {
    const p = boardPrefs();
    const pill = (group, val, label, icon) =>
      `<button type="button" data-${group}="${val}" aria-pressed="${p[group] === val}">${icon || ''}<span>${label}</span></button>`;
    app.innerHTML = `
      <div class="narrow lb">
        <h2>Leaderboard</h2>
        ${DEMO ? `<p class="t-demo">Demo on: you're shown in ${esc(DEMO_CLASSES[0])} with made-up classmates and a made-up school. <a href="${esc(location.pathname)}#leaderboard">Turn off</a></p>` : ''}
        <div class="lb-controls">
          <div class="lb-seg" role="group" aria-label="Who">${pill('scope', 'class', 'My class', peopleIcon)}${pill('scope', 'school', 'Whole school', globeIcon)}</div>
          <div class="lb-seg" role="group" aria-label="When">${pill('period', 'today', 'Today')}${pill('period', 'all', 'All time')}</div>
        </div>
        <div id="lb-body" aria-live="polite"><p class="key-meta">Loading...</p></div>
      </div>`;
    app.querySelector('.lb-controls').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const next = boardPrefs();
      if (b.dataset.scope) next.scope = b.dataset.scope;
      if (b.dataset.period) next.period = b.dataset.period;
      store(LS_BOARD, next);
      viewBoard();
    });
    const seq = ++boardSeq;
    fetchBoard(p.scope, p.period).then(rows => {
      if (seq === boardSeq && location.hash === '#leaderboard') drawBoard(rows, p);
    }).catch(err => {
      const el = document.getElementById('lb-body');
      if (seq === boardSeq && el) el.innerHTML = `<p class="signin-msg is-error">${esc(boardError(err))}</p>`;
    });
  }

  function drawBoard(rows, p) {
    const el = document.getElementById('lb-body');
    if (!el) return;
    const school = p.scope === 'school', today = p.period === 'today';
    const when = today ? ' today' : '';
    const me = rows.find(r => r.is_me);
    // My class lists everyone: anyone on 0 sits at the bottom, greyed out.
    // Whole school is the top 10, then you under a gap if you're not in it.
    const outside = (r) => school && r.is_me && (r.correct === 0 || r.place > 10);
    const list = rows.filter(r => (school ? r.correct > 0 : true) && !outside(r));

    const row = (r) => `
      <li class="lb-row${r.is_me ? ' is-me' : ''}${r.correct ? '' : ' is-idle'}${r.place <= 3 && r.correct > 0 ? ' top' + r.place : ''}">
        <span class="lb-place">${r.correct ? r.place : '-'}</span>
        <span class="lb-name"><span class="lb-pic">${avatarFor({ house: r.house, icon: r.icon, first_name: r.name }, 30)}</span><span class="lb-nm">${esc(r.name)}</span>${r.is_me ? '<span class="lb-you">You</span>' : ''}</span>
        ${school ? `<span class="lb-class">${esc(classLabel(r.class))}</span>` : ''}
        <span class="lb-count"><b>${r.correct}</b> right</span>
      </li>`;

    if (!list.length) {
      el.innerHTML = `<p class="lb-empty">Nobody in the school has a question right${when} yet. It could be you!</p>`;
      return;
    }
    el.innerHTML = `
      <ol class="lb-list${school ? '' : ' no-class'}">
        ${list.map(row).join('')}
        ${me && outside(me) ? `<li class="lb-gap" aria-hidden="true">...</li>${row(me)}` : ''}
      </ol>`;
  }

  // ---------- the teacher's own settings ----------
  // A name to greet them by and their classes, saved against their staff key
  // (h3_teacher_get / h3_teacher_save). This device keeps a copy so the page
  // can open on their first class before the database answers.
  const LS_TEACHER_ME = 'h3-teacher-me';
  state.teacher = load(LS_TEACHER_ME, true);
  const notOnYet = (e) => /h3_teacher|PGRST202|Could not find the function/i.test(String((e && (e.message || e.code)) || ''));
  async function loadTeacher() {
    if (!state.staff || !db) return;
    try {
      const res = await db.rpc('h3_teacher_get', { p_key: state.staffKey });
      if (res.error) throw res.error;
      const row = (Array.isArray(res.data) ? res.data[0] : res.data) || {};
      state.teacher = { name: row.name || '', classes: Array.isArray(row.classes) ? row.classes : [] };
      store(LS_TEACHER_ME, state.teacher);
      state.teacherMsg = '';
    } catch (e) {
      if (!state.teacher) state.teacher = { name: '', classes: [] };
      state.teacherMsg = notOnYet(e) ? "My classes aren't switched on yet, so changes stay on this device." : '';
    }
    if (location.hash === '#teacher') viewTeacher();
  }
  async function saveTeacher() {
    store(LS_TEACHER_ME, state.teacher);
    if (DEMO || !db) return;
    try {
      const res = await db.rpc('h3_teacher_save', { p_key: state.staffKey, p_name: state.teacher.name, p_classes: state.teacher.classes });
      if (res.error) throw res.error;
      state.teacherMsg = '';
    } catch (e) {
      state.teacherMsg = notOnYet(e) ? "My classes aren't switched on yet, so changes stay on this device." : niceError(e);
    }
    if (location.hash === '#teacher') viewTeacher();
  }
  // "9MATE-27" is Year 9 work, so picking it can set the Year too.
  const yearOfClass = (c) => { const m = /^(10|[789])(?!\d)/.exec(classLabel(c)); return m ? Number(m[1]) : null; };

  let overviewTimer = null;
  async function loadOverview() {
    if (!state.staff || !db) return;
    try {
      const res = await db.rpc('h3_overview', { p_key: state.staffKey });
      if (res.error) throw res.error;
      state.overview = res.data || [];
      if (DEMO) {
        await loadYear(8);
        if (!demoRows) demoRows = makeDemoRows();
        state.overview = state.overview.concat(demoRows);
      }
      state.overviewError = '';
    } catch (e) {
      state.overviewError = niceError(e);
      if (/staff key/i.test(state.overviewError)) {
        state.staff = false; state.staffKey = ''; store(LS_STAFF, null); renderWho();
      }
      if (state.overview === null) state.overview = [];
    }
    if (location.hash === '#teacher') viewTeacher();
  }
  function startOverviewTimer() {
    clearInterval(overviewTimer);
    overviewTimer = setInterval(() => {
      // Don't repaint under the teacher's cursor while they type.
      const a = document.activeElement;
      if (location.hash !== '#teacher') { clearInterval(overviewTimer); return; }
      if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT' || a.tagName === 'SELECT')) return;
      loadOverview();
    }, REFRESH_MS);
  }

  function fullName(r) { return ((r.first_name || '') + ' ' + (r.last_name || '')).trim() || r.code; }

  async function setIssued(code, n) {
    if (isDemo(code)) {
      demoRows.forEach(r => { if (r.code === code) r.notes_issued = Math.max(0, n); });
      viewTeacher();
      return;
    }
    try {
      const res = await db.rpc('h3_set_issued', { p_key: state.staffKey, p_code: code, p_issued: n });
      if (res.error) throw res.error;
      const row = (state.overview || []).find(r => r.code === code);
      if (row) row.notes_issued = res.data;
    } catch (e) { alert(niceError(e)); }
    viewTeacher();
  }

  async function removeStudent(code) {
    const row = (state.overview || []).find(r => r.code === code);
    if (!confirm(`Remove ${row ? fullName(row) : code} from H3? Their saved work is deleted too.`)) return;
    if (isDemo(code)) {
      demoRows = demoRows.filter(r => r.code !== code);
      state.overview = state.overview.filter(r => r.code !== code);
      viewTeacher();
      return;
    }
    try {
      const res = await db.rpc('h3_remove_student', { p_key: state.staffKey, p_code: code });
      if (res.error) throw res.error;
    } catch (e) { alert(niceError(e)); }
    loadOverview();
  }

  // ---- class list paste (Excel or CSV), same rules as /launch ----
  const HEADER_WORDS = {
    code: ['code', 'studentcode', 'id', 'studentid', 'username', 'student', 'studentnumber', 'idnumber'],
    first_name: ['first', 'firstname', 'givenname', 'given', 'preferredname', 'preferred', 'firstnames'],
    last_name: ['last', 'lastname', 'surname', 'familyname', 'family'],
    class: ['class', 'classcode', 'group', 'homegroup', 'hg', 'form', 'formgroup', 'rollclass', 'roll'],
    name: ['name', 'fullname', 'studentname']
  };
  function headerField(cell) {
    const key = String(cell).toLowerCase().replace(/[^a-z]/g, '');
    for (const f in HEADER_WORDS) if (HEADER_WORDS[f].indexOf(key) !== -1) return f;
    return '';
  }
  const looksLikeCode = (v) => /^[A-Za-z]{2,4}\d{2,5}$/.test(String(v).trim());
  // Excel pastes tabs; CSV has commas. A line typed with only spaces
  // ("ADA0039 Cameron Adamson 8MATA") becomes code, first name(s), surname,
  // and a class if the last word starts with a digit (7A, 8MATA, 10ITA).
  function splitLine(line) {
    if (line.indexOf('\t') !== -1) return line.split('\t');
    if (line.indexOf(',') !== -1) return line.split(',');
    const w = line.trim().split(/\s+/);
    if (w.length < 2 || !looksLikeCode(w[0])) return [line];
    const cls = w.length > 2 && /^\d{1,2}[A-Za-z0-9]{0,10}$/.test(w[w.length - 1]) ? w.pop() : '';
    const code = w.shift(), last = w.length > 1 ? w.pop() : '';
    return [code, w.join(' '), last, cls];
  }
  function parseClassList(text, defaultClass) {
    const lines = text.split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
    if (!lines.length) return { rows: [], skipped: [] };
    let grid = lines.map(l => splitLine(l).map(c => c.trim()));
    let map = null;
    if (!grid[0].some(looksLikeCode)) {
      const guess = {};
      grid[0].forEach((c, i) => { const f = headerField(c); if (f && guess[f] === undefined) guess[f] = i; });
      if (Object.keys(guess).length) { map = guess; grid = grid.slice(1); }
    }
    if (!map) map = { code: 0, first_name: 1, last_name: 2, class: 3 };
    const rows = [], skipped = [], seen = {};
    grid.forEach((cells, i) => {
      let code = map.code !== undefined ? cells[map.code] : '';
      if (!looksLikeCode(code || '')) { const hit = cells.filter(looksLikeCode)[0]; if (hit) code = hit; }
      code = String(code || '').trim().toUpperCase();
      let first = map.first_name !== undefined ? cells[map.first_name] || '' : '';
      let last = map.last_name !== undefined ? cells[map.last_name] || '' : '';
      if (!first && !last && map.name !== undefined) {
        const full = cells[map.name] || '';
        if (full.indexOf(',') !== -1) { last = full.split(',')[0].trim(); first = full.split(',').slice(1).join(',').trim(); }
        else { const parts = full.trim().split(/\s+/); last = parts.length > 1 ? parts.pop() : ''; first = parts.join(' '); }
      }
      const cls = (map.class !== undefined ? cells[map.class] || '' : '') || defaultClass || '';
      if (!/^[A-Z0-9]{3,20}$/.test(code)) { skipped.push(lines[i + (lines.length - grid.length)]); return; }
      if (seen[code]) return;
      seen[code] = true;
      rows.push({ code, first_name: first, last_name: last, class: cls.toUpperCase() });
    });
    return { rows, skipped };
  }

  let pending = [];
  function previewImport() {
    const parsed = parseClassList(document.getElementById('paste').value, document.getElementById('paste-class').value.trim());
    pending = parsed.rows;
    const existing = {};
    (state.overview || []).forEach(r => { existing[r.code] = true; });
    const fresh = pending.filter(r => !existing[r.code]).length;
    const msg = document.getElementById('paste-msg');
    document.getElementById('import').disabled = !pending.length;
    if (!pending.length) { msg.textContent = "Couldn't find any student codes in that. Check the columns."; document.getElementById('paste-preview').innerHTML = ''; return; }
    msg.textContent = `${pending.length} students found: ${fresh} new, ${pending.length - fresh} already on H3.` + (parsed.skipped.length ? ` ${parsed.skipped.length} line(s) skipped (no code).` : '');
    document.getElementById('paste-preview').innerHTML = `<div class="tbl-wrap"><table><thead><tr><th>Code</th><th>First name</th><th>Surname</th><th>Class</th><th></th></tr></thead><tbody>${
      pending.slice(0, 400).map(r => `<tr><td class="mono">${esc(r.code)}</td><td>${esc(r.first_name)}</td><td>${esc(r.last_name)}</td><td>${esc(r.class)}</td><td class="key-meta">${existing[r.code] ? 'update' : 'new'}</td></tr>`).join('')
    }</tbody></table></div>`;
  }
  async function runImport() {
    if (!pending.length) return;
    const msg = document.getElementById('paste-msg');
    document.getElementById('import').disabled = true;
    msg.textContent = 'Adding...';
    try {
      const res = await db.rpc('h3_add_students', { p_key: state.staffKey, p_rows: pending });
      if (res.error) throw res.error;
      const n = res.data || 0;
      pending = [];
      state.pasteText = ''; state.pasteClass = '';
      state.pasteNote = `${n} student${n === 1 ? '' : 's'} added or updated.`;
      await loadOverview();
    } catch (e) {
      document.getElementById('import').disabled = false;
      msg.textContent = niceError(e);
    }
  }

  // ---- teacher view layout ----
  // One card per class, all closed until a teacher opens one, so the page
  // starts short however many students are on H3. The page is rebuilt on
  // every 20-second refresh, so which cards are open, which chapter each one
  // shows and how far each table is scrolled are kept in state (and the open
  // cards and chapters in localStorage) instead of in the page itself.
  const LS_TEACHER = 'h3-teacher-view';
  function tPrefs() {
    if (!state.tPrefs) {
      const saved = load(LS_TEACHER, true) || {};
      state.tPrefs = { open: saved.open || {}, chapter: saved.chapter || {}, mode: saved.mode || {}, sort: saved.sort || {},
        roster: !!saved.roster, bank: !!saved.bank };
    }
    return state.tPrefs;
  }
  function saveTPrefs() { store(LS_TEACHER, tPrefs()); }

  // 7MA1, 7MA2 ... 9MA1, 10MA1: number-aware, so 10 comes after 9, not after 1.
  const NO_CLASS = 'No class';
  const textOrder = (a, b) => String(a || '').localeCompare(String(b || ''), 'en', { numeric: true, sensitivity: 'base' });
  const byName = (a, b) => textOrder(a.last_name, b.last_name) || textOrder(a.first_name, b.first_name) || textOrder(a.code, b.code);
  function groupByClass(rows) {
    const map = new Map();
    rows.forEach(r => { const c = r.class || NO_CLASS; if (!map.has(c)) map.set(c, []); map.get(c).push(r); });
    return [...map.entries()]
      .sort(([a], [b]) => ((a === NO_CLASS) - (b === NO_CLASS)) || textOrder(a, b))
      .map(([cls, list]) => ({ cls, list: list.slice().sort(byName) }));
  }

  // "today", "yesterday", "3 days ago", then a date.
  const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  function lastActive(ts) {
    const d = ts ? new Date(ts) : null;
    if (!d || isNaN(d)) return '';
    const days = Math.round((dayStart(new Date()) - dayStart(d)) / 86400000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return days + ' days ago';
    return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  }

  function matchesSearch(r, q) {
    if (!q) return true;
    return (fullName(r) + ' ' + r.code + ' ' + (r.last_name || '') + ' ' + (r.first_name || '')).toLowerCase().indexOf(q) !== -1;
  }

  // The answer-by-answer table for one student on one set.
  function detailPanel(r, s) {
    const res = (r.sets || {})[s.id] || {};
    return `<div class="t-detail" id="detail">
      <div class="toolbar" style="justify-content:space-between"><h3>${esc(fullName(r))} · ${esc(s.title)}</h3><button class="btn ghost small" id="close-detail" type="button">Close</button></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Q</th><th>Last answer</th><th>Mark</th><th>Attempts</th></tr></thead>
        <tbody>${s.questions.map((q, i) => { const a = res[q.id]; return `<tr>
          <td>${esc(q.label || i + 1)}</td>
          <td class="mono">${a ? esc(q.type === 'choice' ? 'ABCDEFGH'[a.v] + '. ' + (q.options || [])[a.v] : a.v) : '<span class="key-meta">not attempted</span>'}</td>
          <td>${a ? (a.ok ? '<span class="detail-ok">Correct</span>' : '<span class="detail-bad">Incorrect</span>') : ''}</td>
          <td>${a ? a.n : ''}</td></tr>`; }).join('')}</tbody>
      </table></div></div>`;
  }

  // A class as a leaderboard: questions right today and all time, everyone
  // in it including those on 0. Same counting as the students' leaderboard
  // (countCorrect), across every year, whatever year the page is set to.
  function countTable(cls, list, sortBy) {
    const midnight = new Date().setHours(0, 0, 0, 0), until = Date.now() + 600000;
    const rows = list.map(r => ({ r, all: countCorrect(r.sets, 0, Infinity), today: countCorrect(r.sets, midnight, until) }));
    const key = sortBy === 'today' ? 'today' : 'all', other = key === 'today' ? 'all' : 'today';
    rows.sort((a, b) => b[key] - a[key] || b[other] - a[other] || byName(a.r, b.r));
    rows.forEach((x, i) => { x.place = i && x[key] === rows[i - 1][key] ? rows[i - 1].place : i + 1; });
    const total = (k) => rows.reduce((a, x) => a + x[k], 0);
    const head = (k, label) => `<th class="num"><button class="th-link" type="button" data-cls-sort="${esc(cls)}" data-sort="${k}" aria-pressed="${key === k}" title="Sort by ${label.toLowerCase()}">${label}${key === k ? ' ↓' : ''}</button></th>`;
    return `<div class="tbl-wrap"><table class="cls-tbl count-tbl">
        <thead><tr><th class="num">#</th><th class="t-name">Student</th>${head('today', 'Today')}${head('all', 'All time')}</tr></thead>
        <tbody>${rows.map(x => `<tr class="${x[key] ? '' : 'is-zero'}">
          <td class="num"><span class="lb-place${x[key] && x.place <= 3 ? ' top' + x.place : ''}">${x.place}</span></td>
          <td class="t-name"><span class="t-pic">${avatarFor(x.r, 22)}</span>${esc(fullName(x.r))} <span class="key-meta mono">${esc(x.r.code)}</span></td>
          <td class="num">${x.today}</td><td class="num"><b>${x.all}</b></td></tr>`).join('')}</tbody>
        <tfoot><tr><td></td><td class="t-name">Class total</td><td class="num">${total('today')}</td><td class="num"><b>${total('all')}</b></td></tr></tfoot>
      </table></div>
      <p class="key-meta">Questions answered right, all years.</p>`;
  }

  // One class: a summary line that is always shown, and (only when open) a
  // single table of notes and scores. ctx carries the year's chapters etc.
  function classCard(g, ctx) {
    const { cls, list } = g;
    const prefs = tPrefs();
    const open = ctx.searching || !!prefs.open[cls];
    const chapter = ctx.chapters.find(c => c.num === prefs.chapter[ctx.year + '|' + cls]) || null;

    const owing = list.filter(r => r.owed > 0);
    const owedNotes = owing.reduce((a, r) => a + r.owed, 0);
    const avg = list.length ? Math.round(list.reduce((a, r) => a + r.done, 0) / list.length) : 0;
    const latest = list.reduce((m, r) => (r.updated_at && (!m || r.updated_at > m) ? r.updated_at : m), null);
    const meta = [
      `${list.length} ${list.length === 1 ? 'student' : 'students'}`,
      `avg ${avg} of ${ctx.total} done`,
      latest ? `last active ${lastActive(latest)}` : 'no work yet',
    ].map(t => `<span>${esc(t)}</span>`).join('');
    const owedChip = owedNotes ? `<span class="cls-owed">${owedNotes} ${owedNotes === 1 ? 'note' : 'notes'} to hand out</span>` : '';

    let body = '';
    const counting = prefs.mode[cls] !== 'chapter';   // Question count unless they picked By chapter
    const modeSeg = `<div class="lb-seg cls-mode" role="group" aria-label="View">
        <button type="button" data-cls-mode="${esc(cls)}" data-mode="chapter" aria-pressed="${!counting}">By chapter</button>
        <button type="button" data-cls-mode="${esc(cls)}" data-mode="count" aria-pressed="${counting}">Question count</button>
      </div>`;
    if (open && counting) {
      body = `<div class="cls-body">${modeSeg}${countTable(cls, list, prefs.sort[cls] === 'today' ? 'today' : 'all')}</div>`;
    } else if (open) {
      const pills = `<div class="chap-pills" role="group" aria-label="Show scores for">
        <button type="button" data-cls-chap="${esc(cls)}" data-chap="" aria-pressed="${!chapter}">Overview</button>
        ${ctx.chapters.map(c => `<button type="button" data-cls-chap="${esc(cls)}" data-chap="${esc(c.num)}" aria-pressed="${chapter === c}" title="${esc(c.name)}">Ch ${esc(c.num)}</button>`).join('')}
      </div>`;
      const scoreHead = chapter
        ? chapter.sets.map(s => { const code = splitTitle(s.title).code; return `<th title="${esc(s.title)}">${esc(code || (s.title.length > 22 ? s.title.slice(0, 21) + '...' : s.title))}</th>`; }).join('')
        : ctx.chapters.map(c => `<th><button class="th-link" type="button" data-cls-chap="${esc(cls)}" data-chap="${esc(c.num)}" title="${esc(c.name)}">Ch ${esc(c.num)}</button></th>`).join('');
      const scoreCells = (r) => chapter
        ? chapter.sets.map(s => ctx.cellFor(r, s)).join('')
        : ctx.chapters.map(c => {
            const t = r.byChapter[c.id] || { done: 0, total: c.sets.length };
            const tried = c.sets.some(s => (r.sets || {})[s.id]);
            const k = t.total && t.done === t.total ? 'full' : tried ? 'part' : 'none';
            return `<td class="cell"><button class="${k}" type="button" data-cls-chap="${esc(cls)}" data-chap="${esc(c.num)}" title="${esc(c.name)}: ${t.done} of ${t.total} sub-chapters done">${tried || t.done ? `${t.done}/${t.total}` : '-'}</button></td>`;
          }).join('');
      const rowsHtml = list.map(r => `<tr class="${r.owed ? 'is-owed' : ''}">
        <td class="t-name"><span class="t-pic">${avatarFor(r, 22)}</span>${esc(fullName(r))} <span class="key-meta mono">${esc(r.code)}</span></td>
        <td>${r.done}</td>
        <td><div class="row-actions">
          <span class="t-notes" title="${r.earned} earned, ${r.notes_issued || 0} handed out"><b>${r.earned}</b> / ${r.notes_issued || 0}</span>
          ${r.owed ? `<button class="btn small" data-issue="${esc(r.code)}" data-n="${r.earned}" type="button" title="Mark ${r.owed} more as handed out">Give ${r.owed}</button>` : ''}
          ${(r.notes_issued || 0) > 0 ? `<button class="btn ghost small" data-issue="${esc(r.code)}" data-n="${(r.notes_issued || 0) - 1}" type="button" title="Undo one">-1</button>` : ''}
        </div></td>
        <td class="key-meta">${esc(lastActive(r.updated_at) || 'never')}</td>
        ${scoreCells(r)}</tr>`).join('');

      let detail = '';
      const d = state.teacherDetail;
      if (d && list.some(r => r.code === d.stu) && setById[d.setId]) detail = detailPanel(list.find(r => r.code === d.stu), setById[d.setId]);

      body = `<div class="cls-body">
        <div class="cls-tools">${modeSeg}${bookPicker(ctx.year)}</div>
        ${pills}
        <div class="tbl-wrap" data-scroll="${esc(cls)}"><table class="cls-tbl">
          <thead><tr><th class="t-name">Student</th><th title="Sub-chapters done, out of ${ctx.total}">Done /${ctx.total}</th><th title="Green notes earned / handed out">Notes</th><th>Last active</th>${scoreHead}</tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table></div>
        ${chapter ? '<p class="key-meta">Select a score to see each answer.</p>' : '<p class="key-meta">Sub-chapters done in each chapter. Select a chapter to see its scores.</p>'}
        ${detail}
      </div>`;
    }

    return `<details class="cls-card" data-fold="cls" data-cls="${esc(cls)}" ${open ? 'open' : ''}>
      <summary><span class="cls-name" title="${esc(cls)}">${esc(classLabel(cls))}</span><span class="cls-meta">${meta}</span>${owedChip}</summary>
      ${body}
    </details>`;
  }

  // Which book's chapters and sets the teacher view shows (the question
  // banks are by year level). One setting: every copy of the picker, in a
  // class's By chapter view and in the Question bank, changes them all.
  function bookPicker(year) {
    if (YEARS.length < 2) return '';
    return `<label class="key-meta t-book">Book <select data-book>${YEARS.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>Year ${y}</option>`).join('')}</select></label>`;
  }

  function pickClass(c) {
    state.teacherClass = c;
    if (c) {
      tPrefs().open[c] = true; saveTPrefs();
      const y = yearOfClass(c);
      if (y && YEARS.includes(y)) { state.teacherYear = y; state.teacherSet = null; }
    }
    state.teacherDetail = null;
  }

  function viewTeacher() {
    if (!state.staff) { viewStaffGate(); return; }
    startOverviewTimer();
    // The first time the page has both the classes and the teacher's own
    // list, it opens on their first class instead of everyone.
    if (!state.teacherDefaulted && state.teacher && state.overview && state.overview.length) {
      state.teacherDefaulted = true;
      const there = new Set(state.overview.map(r => r.class));
      const first = (state.teacher.classes || []).find(c => there.has(c));
      if (first && !state.teacherClass) pickClass(first);
    }
    if (!YEARS.includes(state.teacherYear)) state.teacherYear = DEMO ? 8 : 7;
    const year = state.teacherYear;
    const prefs = tPrefs();
    const yearSets = SETS.filter(s => (s.year || 7) === year);
    const chapters = Notes.chapters(yearSets);
    const sel = state.teacherSet && setById[state.teacherSet] && (setById[state.teacherSet].year || 7) === year
      ? state.teacherSet : (yearSets[0] && yearSets[0].id);
    state.teacherSet = sel;
    const set = setById[sel];
    const all = state.overview || [];
    const classes = [...new Set(all.map(r => r.class).filter(Boolean))].sort(textOrder);
    if (state.teacherClass && classes.indexOf(state.teacherClass) === -1) state.teacherClass = '';
    const q = String(state.teacherSearch || '').trim().toLowerCase();

    const rows = all
      .filter(r => !state.teacherClass || r.class === state.teacherClass)
      .filter(r => matchesSearch(r, q))
      .map(r => {
        const sum = Notes.summary(SETS, r.sets || {});
        const mine = sum.chapters.filter(c => c.year === year);
        const byChapter = {};
        mine.forEach(c => { byChapter[c.id] = c; });
        const done = mine.reduce((a, c) => a + c.done, 0);
        return Object.assign({}, r, { earned: sum.earned, done, byChapter, owed: Math.max(0, sum.earned - (r.notes_issued || 0)) });
      })
      .filter(r => !state.owedOnly || r.owed > 0);
    const groups = groupByClass(rows);
    const totalOwed = rows.reduce((a, r) => a + r.owed, 0);

    const cellFor = (r, s) => {
      const sc = setScore(s, (r.sets || {})[s.id]);
      if (!sc.tried) return `<td class="cell"><button class="none" type="button" data-stu="${esc(r.code)}" data-set="${esc(s.id)}">-</button></td>`;
      const cls = sc.correct === sc.total ? 'full' : 'part';
      return `<td class="cell"><button class="${cls}" type="button" data-stu="${esc(r.code)}" data-set="${esc(s.id)}">${sc.correct}/${sc.total}</button></td>`;
    };
    const ctx = { year, chapters, total: yearSets.length, cellFor, searching: Boolean(q) };

    // The roster list honours the search too, grouped the same way.
    const rosterGroups = groupByClass(all.filter(r => matchesSearch(r, q)));

    // Keep each table's sideways scroll across the rebuild.
    const scrolls = {};
    app.querySelectorAll('.tbl-wrap[data-scroll]').forEach(w => { scrolls[w.dataset.scroll] = w.scrollLeft; });

    const loading = state.overview === null;
    const filtered = Boolean(q || state.teacherClass || state.owedOnly);
    const me = state.teacher || { name: '', classes: [] };
    const mine = me.classes || [];
    const editing = !!state.myEdit;
    const stats = {};
    all.forEach(r => {
      const st = stats[r.class] || (stats[r.class] = { n: 0, owed: 0, latest: null });
      st.n++;
      st.owed += Math.max(0, Notes.summary(SETS, r.sets || {}).earned - (r.notes_issued || 0));
      if (r.updated_at && (!st.latest || r.updated_at > st.latest)) st.latest = r.updated_at;
    });
    const tile = (c, i) => {
      const st = stats[c];
      const meta = st ? `${st.n} ${st.n === 1 ? 'student' : 'students'}` : 'no students yet';
      return `<div class="mc-tile-wrap">
        <button type="button" class="mc-tile" data-mc="${esc(c)}" aria-pressed="${c === state.teacherClass}" title="${esc(c)}">
          <span class="mc-name">${esc(classLabel(c))}</span>
          <span class="mc-meta">${esc(meta)}${st && st.latest ? ` · ${esc(lastActive(st.latest))}` : ''}</span>
          ${st && st.owed ? `<span class="cls-owed mc-owed">${st.owed} ${st.owed === 1 ? 'note' : 'notes'} to hand out</span>` : ''}
        </button>
        ${editing ? `<span class="mc-tools">
          ${i > 0 ? `<button type="button" class="btn ghost small" data-mc-first="${esc(c)}" title="Make this the class the page opens on">Make first</button>` : '<span class="key-meta">Opens first</span>'}
          <button type="button" class="btn ghost small" data-mc-remove="${esc(c)}" aria-label="Remove ${esc(classLabel(c))} from my classes">Remove</button>
        </span>` : ''}
      </div>`;
    };
    const addable = classes.filter(c => mine.indexOf(c) === -1);
    const myBox = loading ? '' : `
      <section class="panel my-cls">
        <div class="my-cls-head">
          <h3>My classes</h3>
          ${mine.length ? `<button class="linkish" id="mc-edit" type="button">${editing ? 'Done' : 'Edit'}</button>` : ''}
        </div>
        ${editing ? `<div class="toolbar mc-name-row">
          <label for="mc-name" class="key-meta">Your name or teacher code</label>
          <input type="text" id="mc-name" class="small-input" maxlength="40" value="${esc(state.nameDraft != null ? state.nameDraft : me.name)}" placeholder="e.g. Mr H" autocomplete="off">
          <button class="btn small" id="mc-name-save" type="button">Save</button>
        </div>` : ''}
        <div class="mc-tiles">
          ${mine.map(tile).join('')}
          ${(editing || !mine.length) && addable.length ? `<label class="mc-add">
            <span class="sr-only">Add a class</span>
            <select id="mc-add"><option value="">+ Add a class</option>${addable.map(c => `<option value="${esc(c)}">${esc(classLabel(c))}</option>`).join('')}</select>
          </label>` : ''}
        </div>
        ${!mine.length ? '<p class="key-meta">Add your classes and they sit here, one click away. The first one opens when you come back.</p>' : ''}
        ${state.teacherMsg ? `<p class="key-meta mc-msg">${esc(state.teacherMsg)}</p>` : ''}
      </section>`;
    const anyOpen = groups.some(g => prefs.open[g.cls]);
    app.innerHTML = `
      <div class="toolbar t-head">
        <div>
          <h2 style="font-size:30px;font-weight:800">${me.name ? `Welcome back, ${esc(me.name)}` : 'Teacher view'}</h2>
          <p class="lede">Refreshes every 20 seconds. Open a class to see its results.</p>
        </div>
        <div class="toolbar">
          <label for="t-class" class="key-meta">Class</label>
          <select id="t-class"><option value="">All classes</option>${classes.map(c => `<option value="${esc(c)}" ${c === state.teacherClass ? 'selected' : ''}>${esc(classLabel(c))}</option>`).join('')}</select>
          <label for="t-search" class="sr-only">Find a student</label>
          <input type="search" id="t-search" class="small-input t-search" placeholder="Find a student" value="${esc(state.teacherSearch || '')}" autocomplete="off">
          <button class="btn ghost" id="t-refresh" type="button">Refresh</button>
        </div>
      </div>
      ${state.overviewError ? `<p class="signin-msg is-error">${esc(state.overviewError)}</p>` : ''}
      ${myBox}
      ${loading ? `<div class="panel"><p class="empty">Loading class results...</p></div>` : `
      <div class="t-strip">
        <span><b>${groups.length}</b> ${groups.length === 1 ? 'class' : 'classes'}</span>
        <span><b>${rows.length}</b> ${rows.length === 1 ? 'student' : 'students'}</span>
        <span class="${totalOwed ? 'cls-owed' : ''}"><b>${totalOwed}</b> green ${totalOwed === 1 ? 'note' : 'notes'} to hand out</span>
        <span class="t-strip-end">
          <label class="key-meta"><input type="checkbox" id="owed-only" ${state.owedOnly ? 'checked' : ''}> Only students owed notes</label>
          ${groups.length > 1 && !q ? `<button class="linkish" id="t-fold-all" type="button">${anyOpen ? 'Close all' : 'Open all'}</button>` : ''}
        </span>
      </div>
      ${DEMO ? `<p class="t-demo">Demo on: ${DEMO_CLASSES.map(esc).join(', ')} are made-up Year 8 students, shown only in this tab. <a href="${esc(location.pathname)}#teacher">Turn off</a></p>` : ''}
      <p class="key-meta t-rule">Green notes (all years): 1 for every 3 sub-chapters done from any chapters, plus 1 per finished chapter.</p>
      ${groups.length ? groups.map(g => classCard(g, ctx)).join('') : `<div class="panel"><p class="empty">${all.length ? (filtered ? 'Nobody matches this filter.' : 'No students yet.') : 'No students on H3 yet. Add your class list under Roster below.'}</p></div>`}`}
      <details class="panel fold" data-fold="roster" ${prefs.roster ? 'open' : ''}>
        <summary><h2>Roster</h2><span class="key-meta">Add or update students${all.length ? ` · ${all.length} on H3` : ''}</span></summary>
        <p class="key-meta">Paste a class list from Excel: Code, First name, Surname, Class (a header row is fine). Pasting again updates names and classes and never touches green notes.</p>
        <textarea id="paste" rows="5" placeholder="ABC0012&#9;Sam&#9;Smith&#9;7MA1"></textarea>
        <div class="toolbar" style="margin-top:8px">
          <label for="paste-class" class="key-meta">Class for rows without one</label>
          <input type="text" id="paste-class" class="small-input" placeholder="e.g. 7MA1" maxlength="20">
          <button class="btn" id="import" type="button" disabled>Add to H3</button>
          <span class="key-meta" id="paste-msg" role="status">${esc(state.pasteNote || '')}</span>
        </div>
        <div id="paste-preview"></div>
        ${all.length ? `<details class="how" style="margin-top:14px" ${q ? 'open' : ''}><summary>Everyone on H3 (${all.length})${q ? `, ${rosterGroups.reduce((a, g) => a + g.list.length, 0)} matching` : ''}</summary>
          <div class="tbl-wrap"><table><thead><tr><th>Code</th><th>Name</th><th>Class</th><th></th></tr></thead><tbody>
          ${rosterGroups.map(g => `<tr class="roster-class"><th colspan="4" title="${esc(g.cls)}">${esc(classLabel(g.cls))} <span class="key-meta">(${g.list.length})</span></th></tr>` +
            g.list.map(r => `<tr><td class="mono">${esc(r.code)}</td><td>${esc(fullName(r))}</td><td title="${esc(r.class)}">${esc(classLabel(r.class))}</td><td><button class="btn ghost small" data-remove="${esc(r.code)}" type="button">Remove</button></td></tr>`).join('')).join('')}
          </tbody></table></div></details>` : ''}
      </details>
      <details class="panel fold" data-fold="bank" ${prefs.bank ? 'open' : ''}>
        <summary><h2>Question bank</h2><span class="key-meta">${SETS.length} ${SETS.length === 1 ? 'set' : 'sets'}, ${SETS.reduce((a, s) => a + s.questions.length, 0)} questions in total</span></summary>
        <div class="toolbar" style="margin-top:10px">
          ${bookPicker(year)}
          <label for="key-set" class="key-meta">Set</label>
          <select id="key-set">${chapters.map(c => `<optgroup label="Chapter ${esc(c.num)}">${c.sets.map(s => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</optgroup>`).join('')}</select>
          <button class="btn ghost" id="toggle-key" type="button">${state.showKey ? 'Hide answers' : 'Show answers'}</button>
        </div>
        <div style="margin-top:10px">
          ${set && prefs.bank ? set.questions.map((qq, i) => `${qq.stem && (i === 0 || set.questions[i - 1].stem !== qq.stem) ? `<p class="key-meta" style="margin:14px 0 0;font-weight:700;color:var(--ink)">${mt(qq.stem)}</p>` : ''}<div class="key-q"><div class="qnum">${esc(qq.label || i + 1)}</div><div>
            <div class="prompt" style="margin:0">${mt(qq.prompt)}</div>
            ${qq.type === 'choice' ? `<div class="key-meta">${(qq.options || []).map((o, j) => `${'ABCDEFGH'[j]}. ${esc(o)}`).join(' &nbsp; ')}</div>` : ''}
            ${state.showKey ? `<div class="key-ans">${esc(keyText(qq))}</div>` : ''}
            <div class="key-meta">${esc(keyMeta(qq))}</div>
          </div></div>`).join('') : ''}
        </div>
      </details>
      <p class="hint"><button class="linkish" id="staff-out" type="button">Forget the staff key on this device</button></p>`;
    state.pasteNote = '';

    app.querySelectorAll('.tbl-wrap[data-scroll]').forEach(w => { if (scrolls[w.dataset.scroll]) w.scrollLeft = scrolls[w.dataset.scroll]; });
    // A half-typed class list survives the refresh.
    if (state.pasteText) {
      document.getElementById('paste').value = state.pasteText;
      document.getElementById('paste-class').value = state.pasteClass || '';
      previewImport();
    }

    const on = (id, ev, fn) => { const n = document.getElementById(id); if (n) n.addEventListener(ev, fn); };

    // Opening or closing a card. "toggle" also fires for cards that were
    // built open, so only act on a real change. A card that has just been
    // opened is rebuilt so its table appears (closed cards don't build one).
    app.querySelectorAll('details[data-fold]').forEach(d => d.addEventListener('toggle', () => {
      const kind = d.dataset.fold;
      if (kind === 'roster' || kind === 'bank') {
        if (prefs[kind] === d.open) return;
        prefs[kind] = d.open; saveTPrefs();
        if (kind === 'bank' && d.open) viewTeacher();
        return;
      }
      if (q) return;                      // a search opens every match for now
      const cls = d.dataset.cls;
      if (!!prefs.open[cls] === d.open) return;
      if (d.open) prefs.open[cls] = true; else delete prefs.open[cls];
      saveTPrefs();
      if (d.open) viewTeacher();
    }));
    app.querySelectorAll('[data-cls-mode]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.mode === 'chapter') prefs.mode[b.dataset.clsMode] = 'chapter'; else delete prefs.mode[b.dataset.clsMode];
      saveTPrefs();
      state.teacherDetail = null;
      viewTeacher();
    }));
    app.querySelectorAll('[data-cls-sort]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.sort === 'today') prefs.sort[b.dataset.clsSort] = 'today'; else delete prefs.sort[b.dataset.clsSort];
      saveTPrefs();
      viewTeacher();
    }));
    app.querySelectorAll('[data-cls-chap]').forEach(b => b.addEventListener('click', () => {
      const key = year + '|' + b.dataset.clsChap;
      if (b.dataset.chap) prefs.chapter[key] = b.dataset.chap; else delete prefs.chapter[key];
      saveTPrefs();
      state.teacherDetail = null;
      viewTeacher();
    }));
    app.querySelectorAll('td.cell button[data-stu]').forEach(b => b.addEventListener('click', () => {
      state.teacherDetail = { stu: b.dataset.stu, setId: b.dataset.set };
      viewTeacher();
      const d = document.getElementById('detail'); if (d) d.scrollIntoView({ block: 'nearest' });
    }));
    app.querySelectorAll('[data-issue]').forEach(b => b.addEventListener('click', () => setIssued(b.dataset.issue, +b.dataset.n)));
    app.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => removeStudent(b.dataset.remove)));
    on('close-detail', 'click', () => { state.teacherDetail = null; viewTeacher(); });
    on('key-set', 'change', (e) => { state.teacherSet = e.target.value; viewTeacher(); });
    on('toggle-key', 'click', () => { state.showKey = !state.showKey; viewTeacher(); });
    on('t-class', 'change', (e) => { pickClass(e.target.value); viewTeacher(); });
    // My classes: a tile picks its class (again to go back to everyone).
    app.querySelectorAll('[data-mc]').forEach(b => b.addEventListener('click', () => {
      pickClass(state.teacherClass === b.dataset.mc ? '' : b.dataset.mc);
      viewTeacher();
    }));
    const setMine = (list) => { state.teacher = Object.assign({ name: '' }, state.teacher, { classes: list }); saveTeacher(); viewTeacher(); };
    on('mc-edit', 'click', () => { state.myEdit = !state.myEdit; state.nameDraft = null; viewTeacher(); });
    on('mc-add', 'change', (e) => { if (e.target.value) setMine(mine.concat([e.target.value])); });
    app.querySelectorAll('[data-mc-remove]').forEach(b => b.addEventListener('click', () => setMine(mine.filter(c => c !== b.dataset.mcRemove))));
    app.querySelectorAll('[data-mc-first]').forEach(b => b.addEventListener('click', () => setMine([b.dataset.mcFirst].concat(mine.filter(c => c !== b.dataset.mcFirst)))));
    on('mc-name', 'input', (e) => { state.nameDraft = e.target.value; });
    const saveName = () => {
      const n = document.getElementById('mc-name');
      state.teacher = Object.assign({ classes: [] }, state.teacher, { name: (n ? n.value : '').trim().slice(0, 40) });
      state.nameDraft = null;
      saveTeacher(); viewTeacher();
    };
    on('mc-name-save', 'click', saveName);
    on('mc-name', 'keydown', (e) => { if (e.key === 'Enter') saveName(); });
    app.querySelectorAll('select[data-book]').forEach(sel => sel.addEventListener('change', (e) => {
      state.teacherYear = Number(e.target.value); state.teacherSet = null; state.teacherDetail = null; viewTeacher();
    }));
    on('owed-only', 'change', (e) => { state.owedOnly = e.target.checked; viewTeacher(); });
    on('t-fold-all', 'click', () => {
      if (anyOpen) groups.forEach(g => { delete prefs.open[g.cls]; });
      else groups.forEach(g => { prefs.open[g.cls] = true; });
      saveTPrefs();
      viewTeacher();
    });
    on('t-search', 'input', (e) => {
      state.teacherSearch = e.target.value;
      const caret = e.target.selectionStart;
      viewTeacher();
      const s = document.getElementById('t-search');
      if (s) { s.focus(); try { s.setSelectionRange(caret, caret); } catch (err) {} }
    });
    on('t-refresh', 'click', () => loadOverview());
    on('paste', 'input', (e) => { state.pasteText = e.target.value; previewImport(); });
    on('paste-class', 'input', (e) => { state.pasteClass = e.target.value; previewImport(); });
    on('import', 'click', runImport);
    on('staff-out', 'click', () => {
      state.staff = false; state.staffKey = ''; store(LS_STAFF, null); renderWho();
      state.teacher = null; state.teacherDefaulted = false; store(LS_TEACHER_ME, null);
      location.hash = '#home';
    });
    typeset(app);
  }

  // ---------- routing ----------
  // ---------- background art ----------
  // The faint drawings down both edges of the page (h3.css body::before; the
  // SVGs are in h3/deco/, made by build-deco.js). Each chapter gets a topic,
  // listed in chapter order, and a few sets get their own. Anything else
  // (home, sign-in) shows the front-page art.
  const DECO_CHAPTERS = {
    7:  ['number', 'primes', 'fractions', 'algebra', 'fractions', 'integers', 'geometry', 'stats', 'equations', 'measurement'],
    8:  ['integers', 'geometry', 'fractions', 'pythagoras', 'algebra', 'fractions', 'equations', 'stats', 'graphs', 'geometry'],
    9:  ['fractions', 'equations', 'pythagoras', 'graphs', 'measurement', 'indices', 'geometry', 'algebra', 'stats', 'quadratics'],
    10: ['equations', 'geometry', 'indices', 'measurement', 'quadratics', 'pythagoras', 'quadratics', 'stats', 'stats', 'quadratics'],
  };
  const DECO_SETS = { '1a': 'ancient', '1b': 'digits' };
  function decoTopic(h) {
    let year, num;
    if (h.startsWith('set-')) {
      const id = h.slice(4), set = setById[id];
      if (DECO_SETS[id]) return DECO_SETS[id];
      if (!set) return 'home';
      year = set.year || yearOfSetId(id);
      num = Number((/Chapter\s+(\d+)/i.exec(set.chapter || '') || [])[1]);
    } else if (h.startsWith('chapter-')) {
      const m = /^(?:y(\d+)-)?(\d+)$/.exec(h.slice(8));
      if (!m) return 'home';
      year = m[1] ? Number(m[1]) : 7; num = Number(m[2]);
    } else return 'home';
    return (DECO_CHAPTERS[year] || [])[num - 1] || 'home';
  }
  function showDeco(h) {
    const topic = decoTopic(h), b = document.body.style;
    b.setProperty('--deco-l', `url("/h3test/deco/${topic}-left.svg")`);
    b.setProperty('--deco-r', `url("/h3test/deco/${topic}-right.svg")`);
  }

  function route() {
    const h = location.hash.replace(/^#/, '');
    const view = h === 'teacher' ? 'teacher' : h === 'leaderboard' ? 'leaderboard' : h === 'profile' ? 'profile' : 'home';
    document.body.dataset.view = view; // h3.css hides the background art on the teacher grid
    showDeco(h);
    document.querySelectorAll('nav a').forEach(a => a.setAttribute('aria-current', a.dataset.view === view ? 'page' : 'false'));
    // A link into a year that is not loaded yet (#set-y8-2c) loads it first.
    const needYear = h === 'teacher' ? null : yearOfSetId(h.replace(/^(set|chapter)-/, ''));
    if (h === 'teacher' && YEARS.some(y => !yearLoaded[y])) {
      app.innerHTML = `<div class="narrow"><p class="lede">Loading...</p></div>`;
      loadAllYears().then(route); return;
    }
    if (needYear && !yearLoaded[needYear] && /^(set|chapter)-/.test(h)) {
      app.innerHTML = `<div class="narrow"><p class="lede">Loading Year ${esc(needYear)}...</p></div>`;
      loadYear(needYear).then(route); return;
    }
    if (h === 'teacher') viewTeacher();
    else if (!state.me) viewSignin(db ? '' : "H3 can't reach its database right now. Check your connection and reload.", !db);
    else if (h === 'leaderboard') viewBoard();
    else if (h === 'profile') viewProfile();
    else if (h.startsWith('set-')) viewSet(h.slice(4));
    else if (h.startsWith('chapter-')) viewChapter(h.slice(8));
    else viewHome();
    window.scrollTo(0, 0);
  }

  // ---------- start ----------
  function connect() {
    const url = window.SUPABASE_URL, key = window.SUPABASE_ANON_KEY;
    if (!window.supabase || !url || !key || /YOUR_|PASTE/i.test(url)) return null;
    return window.supabase.createClient(url, key, {
      // H3 keeps its own tiny session (the student row). Stop the client from
      // creating or reading a Supabase auth session in this browser.
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }

  db = connect();
  document.getElementById('signout').addEventListener('click', signOut);

  // Light/dark switch. theme.js (window.ITTheme) saves the choice under the
  // same key as the IT site, so picking it here carries over there too.
  const themeBtn = document.getElementById('theme-btn');
  function labelThemeBtn() {
    const dark = document.documentElement.dataset.theme === 'dark';
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  }
  themeBtn.addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    if (window.ITTheme) window.ITTheme.setMode(dark ? 'light' : 'dark');
    else {
      if (dark) delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = 'dark';
      store('itbasics-theme', dark ? 'light' : 'dark');
    }
    labelThemeBtn();
  });
  window.addEventListener('itbasics:theme', labelThemeBtn);
  labelThemeBtn();
  window.addEventListener('hashchange', route);
  document.addEventListener('mathjax-ready', () => { mathReady = true; typeset(app); });

  // Pick up where we left off: the saved student shows straight away from
  // this device's copy, then refreshes from the server in the background.
  const saved = load(LS_SESSION, true);
  if (saved && saved.code) {
    state.me = saved;
    loadLocal();
    state.mode = db ? 'cloud' : 'local';
    setChip(db ? 'Connecting...' : 'Saved on this device only', db ? '' : 'warn');
  }
  state.staffKey = load(LS_STAFF, false);
  renderWho();
  route();

  if (db && state.me) {
    db.rpc('h3_signin', { p_code: state.me.code }).then(res => {
      const row = res && !res.error && (Array.isArray(res.data) ? res.data[0] : res.data);
      if (res && !res.error && !row) { signOut(); return; }   // taken off the roster
      if (!row) { setChip('Saved on this device only', 'warn'); state.mode = 'local'; return; }
      state.me = meFrom(row);
      store(LS_SESSION, state.me);
      state.results = merge(row.sets || {}, state.results);
      saveLocal();
      setChip('Saved for your teacher', 'ok');
      renderWho();
      saveCloud();
      if (!/^#(set-|teacher)/.test(location.hash)) route();
    }).catch(() => { setChip('Saved on this device only', 'warn'); state.mode = 'local'; });
  }
  if (state.staffKey) {
    keyWorks(state.staffKey).then(ok => {
      state.staff = ok;
      if (!ok) { state.staffKey = ''; store(LS_STAFF, null); }
      renderWho();
      if (ok) { loadTeacher(); loadOverview(); } else if (location.hash === '#teacher') viewTeacher();
    });
  }
})();

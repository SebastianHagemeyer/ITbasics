(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Teacher task export. Pick a class + a task, see who has completed it and
  // their %, then copy/download as CSV for record sheets / Questionmark.
  //
  // "Completed" means 100%. The % lets you award partial marks (e.g. a student
  // who did the Making Decisions quick check but not the coding task is at 50%).
  // ---------------------------------------------------------------------------

  // The staff key (see supabase-lockdown.sql) is remembered on this device
  // so it is typed once. It is checked in the database on every call, so a
  // key that has been revoked simply stops working.
  var STAFF_KEY = "itbasics-staff-key";
  function staffKey() {
    try { return localStorage.getItem(STAFF_KEY) || ""; } catch (e) { return ""; }
  }

  // Each task says which quiz_names to pull and how to turn a student's rows
  // into { pct, completed, detail }. Module/quiz tasks are fixed; Live Coding
  // tasks are built at load time from the challenge catalog (see buildTasks).
  var MODULE_TASKS = [
    { key: "pseudocode",  label: "Pseudocode (module)",       group: "Modules & quizzes", quizzes: ["pseudocode", "pseudocode-task"], compute: computeTestPlusTask("pseudocode") },
    { key: "variables",   label: "Variables (module)",        group: "Modules & quizzes", quizzes: ["variables", "variables-task"], compute: computeTestPlusTask("variables") },
    { key: "strings",     label: "Strings (module)",          group: "Modules & quizzes", quizzes: ["strings", "strings-task"], compute: computeTestPlusTask("strings") },
    { key: "errors",      label: "Spot the Error (module)",   group: "Modules & quizzes", quizzes: ["errors"],      compute: testCompute("errors") },
    { key: "decisions",   label: "Making Decisions (module)", group: "Modules & quizzes", quizzes: ["decisions", "decisions-task"], compute: computeDecisions },
    { key: "loops",       label: "Loops (module)",            group: "Modules & quizzes", quizzes: ["loops", "loops-for-task", "loops-while-task"], compute: computeLoops },
    { key: "programming", label: "Programming quiz",          group: "Modules & quizzes", quizzes: ["programming"], compute: testCompute("programming") },
    { key: "html",        label: "HTML quiz",                 group: "Modules & quizzes", quizzes: ["html"],        compute: testCompute("html") },
    { key: "python",      label: "Python quiz",               group: "Modules & quizzes", quizzes: ["python"],      compute: testCompute("python") },
    { key: "binary",      label: "Binary & Data test",        group: "Modules & quizzes", quizzes: ["binary"],      compute: testCompute("binary") },
    { key: "codes",       label: "Codes & Colour (module)",   group: "Modules & quizzes", quizzes: ["codes", "codes-task"], compute: computeCodes },
    { key: "systems",     label: "Digital Systems (module)",  group: "Modules & quizzes", quizzes: ["systems"],
      answersModule: "systems", answersTotal: 3, compute: computeWithAnswers("systems", "systems", 3) },
    { key: "networks",    label: "Networks & Safety test",    group: "Modules & quizzes", quizzes: ["networks"],    compute: testCompute("networks") },
    { key: "os",          label: "Computer Skills test",      group: "Modules & quizzes", quizzes: ["os"],          compute: testCompute("os") },
    { key: "ideas",       label: "Game Ideas & Design (module)", group: "Modules & quizzes", quizzes: ["ideas"],
      answersModule: "ideas", answersTotal: 4, compute: computeWithAnswers("ideas", "ideas", 4) },
    { key: "terminal",    label: "The Terminal (module)",      group: "Modules & quizzes", quizzes: ["terminal"],   compute: testCompute("terminal") },
    { key: "ai",          label: "AI Tools (module)",          group: "Modules & quizzes", quizzes: ["ai"],
      answersModule: "ai", answersTotal: 3, compute: computeWithAnswers("ai", "ai", 3) },
    { key: "binary-excel", label: "Binary meets Excel (Pre-VET)", group: "Pre-VET", quizzes: ["binary-excel", "binary-excel-task"],
      answersModule: "binary-excel", answersTotal: 3, compute: computePrevet("binary-excel", "Formula") },
    { key: "excel-basics", label: "Excel 1: What is a spreadsheet?", group: "Pre-VET", quizzes: ["excel-basics", "excel-basics-task"],
      answersModule: "excel-basics", answersTotal: 3, compute: computePrevet("excel-basics", "Leaderboard v1") },
    { key: "excel-format", label: "Excel 2: Make it readable", group: "Pre-VET", quizzes: ["excel-format", "excel-format-task"],
      answersModule: "excel-format", answersTotal: 3, compute: computePrevet("excel-format", "Leaderboard v2") },
    { key: "excel-formulas", label: "Excel 3: Let Excel do the maths", group: "Pre-VET", quizzes: ["excel-formulas", "excel-formulas-task"],
      answersModule: "excel-formulas", answersTotal: 3, compute: computePrevet("excel-formulas", "Leaderboard v3") }
  ];

  // Assignment drafts: reads assignment_progress, which holds both the live
  // autosaved state (code, self-check ticks, reflection answers, note) and
  // submitted_at, the "ready to grade" flag. One row per student per task.
  // checksTotal/reflectsTotal are the per-student expected counts used for
  // the progress %; for the Pet Project they are per-track (both tracks 13/4).
  // The Pet Project has two tracks; a student can do either (or switch), so it
  // gets a dropdown entry per track. track/prefix filter the checks, reflections
  // and code to that track (calc keys start "c", turtle keys start "t").
  var ASSIGNMENT_TASKS = [
    { key: "assign:petprogram:calc", label: "Pet Project (Task 1) - Calculator track", group: "Assignments",
      kind: "assignment", assignment: "petprogram", track: "calc", prefix: "c", checksTotal: 12, reflectsTotal: 5 },
    { key: "assign:petprogram:turtle", label: "Pet Project (Task 1) - Turtle track", group: "Assignments",
      kind: "assignment", assignment: "petprogram", track: "turtle", prefix: "t", checksTotal: 12, reflectsTotal: 5 },
    { key: "assign:numberguess", label: "The Number Guesser (Task 2): draft progress", group: "Assignments",
      kind: "assignment", assignment: "numberguess", checksTotal: 4, reflectsTotal: 1 },
    { key: "assign:pixelart", label: "Pixel Painter (Task 3): draft progress", group: "Assignments",
      kind: "assignment", assignment: "pixelart", checksTotal: 17, reflectsTotal: 5 }
  ];
  ASSIGNMENT_TASKS.forEach(function (t) { t.compute = computeAssignment(t); });

  // Friendly labels for the reflection boxes, so answers read like a marking
  // sheet instead of raw keys. Keys match data-reflect on the task pages and
  // data-q on lesson brainboxes.
  var REFLECT_LABELS = {
    "pitch":          "The pitch: who do you control, and what are they trying to do?",
    "skeleton":       "How do you win, and how do you lose?",
    "mvp":            "MVP: three things in version 1, two saved for later",
    "first":          "First thing to build, and how you will know it works",
    "device-why":     "Pick a device: which bin, and why?",
    "storage-why":    "Why does a computer need storage?",
    "ram-vs-storage": "RAM vs storage: what does each do?",
    "why-trick":      "How does the card trick work? (binary, bits)",
    "why-formula":    "Why a formula in G5 instead of typing the answer?",
    "real-use":       "A real situation where a spreadsheet formula saves time",
    "where-seen":     "Where have you seen data in rows and columns?",
    "text-vs-number": "How can you tell text from a number in Excel? Why does it matter?",
    "good-filename":  "Why is Surname_Firstname_Tournament_v1 a better file name?",
    "hard-table":     "A table that was hard to read, and what would fix it",
    "wrap-vs-wide":   "When would you wrap text instead of widening the column?",
    "why-v2":         "Why save a v2 instead of saving over v1?",
    "why-refs":       "Why is =B4+C4+D4 better than =420+380+510?",
    "fill-handle":    "What does the fill handle change, and why is it useful?",
    "fix-score":      "Fixing TurboToast's score: what changed, what did you retype?",
    "c-pet":      "Which pet, and how many pet years per human year?",
    "c-err":      "Error message from typing letters, and why",
    "c-surprise": "What did -3 give, and why is that a problem? Hardcoded or variable?",
    "c-caps":     "Why doesn't QUIT in capitals work?",
    "c-break":    "What does continue do? What slips through try/except?",
    "t-pet":      "Which commands walk and turn? How to draw an L?",
    "t-err":      "Error message from typing letters, and why",
    "t-fifty":    "What happened with 50 sides? Why?",
    "t-caps":     "Why doesn't QUIT in capitals work?",
    "t-break":    "No crashes now, but: -100? 0? Is the 2.5 message fair?",
    "px-end":     "What happened when you deleted end=\"\"?",
    "px-loops":   "What do the outer and inner loops each do?",
    "px-pixels":  "How many pixels does your picture have?",
    "px-palette": "Why does 1 letter per pixel need few colours?",
    "px-photo":   "How big is a phone photo, and why?"
  };

  // Homework rows fetched from the homework table; each becomes a Task
  // dropdown entry showing per-student status on every item.
  var HOMEWORK_ROWS = [];

  // Built once we know the challenge catalog; combined list the dropdown uses.
  var ALL_TASKS = MODULE_TASKS.slice();

  function buildTasks() {
    ALL_TASKS = MODULE_TASKS.slice().concat(ASSIGNMENT_TASKS);
    HOMEWORK_ROWS.forEach(function (hw) {
      ALL_TASKS.push({
        key: "hw:" + hw.id,
        label: hw.title + " (" + hw.class + ")",
        group: "Homework",
        kind: "homework",
        hw: hw,
        compute: computeHomework(hw)
      });
    });
    var catalog = window.ITBASICS_CHALLENGE_CATALOG || [];
    if (!catalog.length) return;
    var ids = catalog.map(function (c) { return c.id; });
    // Overall: how many of the live-coding challenges each student has cracked.
    ALL_TASKS.push({
      key: "livecoding-all",
      label: "Live Coding: all challenges (" + ids.length + ")",
      group: "Live Coding",
      quizzes: ["livecoding"],
      compute: computeLivecodingAll(ids)
    });
    // One task per individual challenge.
    catalog.forEach(function (c) {
      ALL_TASKS.push({
        key: "lc:" + c.id,
        label: "Live Coding: " + c.title,
        group: "Live Coding",
        quizzes: ["livecoding"],
        compute: computeChallenge(c.id)
      });
    });
  }

  function el(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---- Completion maths -----------------------------------------------------
  function bestTest(rows, quiz) {
    var mine = rows.filter(function (r) { return r.quiz_name === quiz; });
    if (!mine.length) return null;
    var best = mine.reduce(function (a, r) { return (r.score || 0) > (a.score || 0) ? r : a; }, mine[0]);
    var total = mine.reduce(function (t, r) { return Math.max(t, r.total || 0); }, 0);
    return { score: best.score || 0, total: total };
  }

  function testCompute(quiz) {
    return function (rows) {
      var b = bestTest(rows, quiz);
      if (!b) return { pct: 0, completed: false, detail: "no attempt" };
      var pct = b.total ? Math.round((b.score / b.total) * 100) : 0;
      return { pct: pct, completed: pct === 100, detail: "best " + b.score + "/" + b.total };
    };
  }

  // Generic module marker for the quick-check + coding-task modules
  // (Variables, Strings): test 50%, task 50%, same shape as Making Decisions.
  function computeTestPlusTask(key) {
    return function (rows) {
      var b = bestTest(rows, key);
      var testPct = b && b.total ? Math.round((b.score / b.total) * 100) : 0;
      var taskDone = rows.some(function (r) {
        return r.quiz_name === key + "-task" && r.answers && r.answers.challenge;
      });
      var pct = Math.round(0.5 * testPct + 0.5 * (taskDone ? 100 : 0));
      var testStr = b ? (b.score + "/" + b.total) : "not yet";
      return {
        pct: pct,
        completed: pct === 100,
        detail: "Test " + testStr + " · Task " + (taskDone ? "done" : "not yet")
      };
    };
  }

  function computeDecisions(rows) {
    var b = bestTest(rows, "decisions");
    var testPct = b && b.total ? Math.round((b.score / b.total) * 100) : 0;
    var taskDone = rows.some(function (r) {
      return r.quiz_name === "decisions-task" && r.answers && r.answers.challenge;
    });
    var pct = Math.round(0.5 * testPct + 0.5 * (taskDone ? 100 : 0));
    var testStr = b ? (b.score + "/" + b.total) : "0/6";
    return {
      pct: pct,
      completed: pct === 100,
      detail: "Test " + testStr + " · Task " + (taskDone ? "done" : "not yet")
    };
  }

  // Modules with written "explain WHY" boxes blend the test (60%) with the
  // short answers (40%, scaled by how many of the module's questions have a
  // real answer: 15+ characters). The answers ride along in the rows as a
  // pseudo-row with quiz_name "answers-<module>" (see loadClassData).
  function computeWithAnswers(quiz, module, totalQs) {
    return function (rows) {
      var b = bestTest(rows, quiz);
      var testPct = b && b.total ? Math.round((b.score / b.total) * 100) : 0;
      var ansRow = rows.filter(function (r) { return r.quiz_name === "answers-" + module; })[0];
      var written = 0;
      if (ansRow && ansRow.answers) {
        written = Object.keys(ansRow.answers).filter(function (k) {
          return String(ansRow.answers[k] || "").trim().length >= 15;
        }).length;
      }
      var pct = Math.round(0.6 * testPct + 40 * Math.min(1, written / totalQs));
      var testStr = b ? (b.score + "/" + b.total) : "no attempt";
      return {
        pct: pct,
        completed: pct === 100,
        detail: "Test " + testStr + " · Answers " + written + "/" + totalQs
      };
    };
  }

  // Pre-VET modules: test 40%, the task 30%, the three written answers 30%.
  // Same sum as progress.js and hw-status.js. Binary meets Excel's task also
  // records the formula the student wrote, so that shows in the detail.
  function computePrevet(key, taskName) {
    return function (rows) {
      var b = bestTest(rows, key);
      var testPct = b && b.total ? Math.round((b.score / b.total) * 100) : 0;
      var taskRow = rows.filter(function (r) {
        return r.quiz_name === key + "-task" && r.answers && r.answers.challenge;
      })[0];
      var ansRow = rows.filter(function (r) { return r.quiz_name === "answers-" + key; })[0];
      var written = 0;
      if (ansRow && ansRow.answers) {
        written = Object.keys(ansRow.answers).filter(function (k) {
          return String(ansRow.answers[k] || "").trim().length >= 15;
        }).length;
      }
      var pct = Math.round(0.4 * testPct + (taskRow ? 30 : 0) + 30 * Math.min(1, written / 3));
      var taskStr = taskRow ? "done" + (taskRow.answers.formula ? " (" + taskRow.answers.formula + ")" : "") : "not yet";
      return {
        pct: pct,
        completed: pct === 100,
        detail: "Test " + (b ? b.score + "/" + b.total : "no attempt") +
          " · " + taskName + " " + taskStr + " · Answers " + written + "/3"
      };
    };
  }

  // Codes & Colour blends the module test (50%) with the Hello World colour
  // task (50%), same shape as Making Decisions.
  function computeCodes(rows) {
    var b = bestTest(rows, "codes");
    var testPct = b && b.total ? Math.round((b.score / b.total) * 100) : 0;
    var taskDone = rows.some(function (r) {
      return r.quiz_name === "codes-task" && r.answers && r.answers.challenge;
    });
    var pct = Math.round(0.5 * testPct + 0.5 * (taskDone ? 100 : 0));
    var testStr = b ? (b.score + "/" + b.total) : "no attempt";
    return {
      pct: pct,
      completed: pct === 100,
      detail: "Test " + testStr + " · Task " + (taskDone ? "done" : "not yet")
    };
  }

  // Loops blends the quick check (quiz_name "loops", 50%) with two coding tasks
  // (loops-for-task and loops-while-task, 25% each), 100% only when all three.
  function computeLoops(rows) {
    var b = bestTest(rows, "loops");
    var testPct = b && b.total ? Math.round((b.score / b.total) * 100) : 0;
    var forDone = rows.some(function (r) {
      return r.quiz_name === "loops-for-task" && r.answers && r.answers.challenge;
    });
    var whileDone = rows.some(function (r) {
      return r.quiz_name === "loops-while-task" && r.answers && r.answers.challenge;
    });
    var tasksDone = (forDone ? 1 : 0) + (whileDone ? 1 : 0);
    var pct = Math.round(0.5 * testPct + 25 * tasksDone);
    var testStr = b ? (b.score + "/" + b.total) : "0/5";
    return {
      pct: pct,
      completed: pct === 100,
      detail: "Test " + testStr + " · Tasks " + tasksDone + "/2"
    };
  }

  // Distinct live-coding challenge ids this student has passed (clamped to the
  // known catalog so stray/old ids can't push the count past the total).
  function doneChallengeSet(rows, allowedIds) {
    var allow = allowedIds ? {} : null;
    if (allowedIds) allowedIds.forEach(function (id) { allow[id] = true; });
    var set = {};
    rows.forEach(function (r) {
      if (r.quiz_name !== "livecoding") return;
      var id = r.answers && r.answers.challenge;
      if (id && (!allow || allow[id])) set[id] = true;
    });
    return set;
  }

  function computeLivecodingAll(ids) {
    return function (rows) {
      var n = Object.keys(doneChallengeSet(rows, ids)).length;
      var total = ids.length;
      var pct = total ? Math.round((n / total) * 100) : 0;
      return { pct: pct, completed: total > 0 && n >= total, detail: n + " / " + total + " challenges" };
    };
  }

  function computeChallenge(id) {
    return function (rows) {
      var done = rows.some(function (r) {
        return r.quiz_name === "livecoding" && r.answers && r.answers.challenge === id;
      });
      return { pct: done ? 100 : 0, completed: done, detail: done ? "done" : "not yet" };
    };
  }

  // "Completed" = the student marked it ready (submitted_at is set). The %
  // is draft progress so you can see who has started: ticks are worth half,
  // written answers 30%, real code the rest. Detail shows the raw counts.
  function computeAssignment(task) {
    // When the task is track-specific (Pet Project), only count that track's
    // keys: calc keys start "c", turtle keys start "t".
    function ofTrack(key) { return !task.prefix || key.charAt(0) === task.prefix; }
    return function (bundle) {
      bundle = bundle || {};
      var p = bundle.progress;
      var submitted = Boolean(p && p.submitted_at);
      var state = (p && p.state) || {};
      var codeObj = state.code || {};
      var codeChars = 0;
      if (task.track) {
        codeChars = String(codeObj[task.track] || "").trim().length;
      } else {
        Object.keys(codeObj).forEach(function (k) {
          codeChars = Math.max(codeChars, String(codeObj[k] || "").trim().length);
        });
      }
      var ticks = Object.keys(state.checks || {}).filter(ofTrack).length;
      var answers = Object.keys(state.reflects || {}).filter(function (k) {
        return ofTrack(k) && String(state.reflects[k] || "").trim();
      }).length;
      var hasNote = Boolean(String(state.note || "").trim());
      // The untouched starter code is well under 200 chars; real work isn't.
      var hasCode = codeChars >= 200;

      var subWhen = submitted ? new Date(p.submitted_at) : null;
      var actWhen = (p && p.updated_at) ? new Date(p.updated_at) : null;
      function short(d) { return (d && !isNaN(d)) ? d.toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : ""; }

      var pct = submitted ? 100 : Math.round(
        50 * Math.min(1, ticks / task.checksTotal) +
        30 * Math.min(1, answers / task.reflectsTotal) +
        (hasCode ? 20 : 0)
      );

      var bits = [];
      bits.push(hasCode ? "code " + codeChars + " chars" : "no real code yet");
      bits.push("ticks " + ticks);
      bits.push("answers " + answers);
      if (hasNote) bits.push("note ✓");
      if (submitted) bits.push("submitted " + short(subWhen));
      else if (p) bits.push("last active " + short(actWhen));
      else bits.push("not started");
      return { pct: pct, completed: submitted, detail: bits.join(" · ") };
    };
  }

  // Homework: "Completed" means every item done; the % is items done, and
  // the detail lists each item's status (✓ done, ~ started, ✗ not started).
  function computeHomework(hw) {
    return function (bundle) {
      bundle = bundle || {};
      var items = hw.items || [];
      var done = 0, started = 0;
      var bits = items.map(function (item) {
        var status = window.HWStatus.itemStatus(item, bundle);
        if (status === "done") done++;
        if (status === "started") started++;
        var mark = status === "done" ? "✓" : status === "started" ? "~" : "✗";
        var short = window.HWStatus.itemLabel(item).replace(/\s*\(.*\)$/, "");
        return short + " " + mark;
      });
      return {
        pct: items.length ? Math.round((done / items.length) * 100) : 0,
        completed: items.length > 0 && done === items.length,
        detail: bits.join(" · ") + (started ? "" : "")
      };
    };
  }

  // ---- Data -----------------------------------------------------------------
  function sb() { return window.ITBasics.client(); }

  async function loadHomeworkRows() {
    var res = await sb().from("homework")
      .select("id, class, title, items, due_date, created_at")
      .order("created_at", { ascending: false });
    HOMEWORK_ROWS = (!res.error && res.data) ? res.data : [];
  }

  // Per-student bundles for a homework task: only the quiz names the items
  // actually need (freeplay noise would blow the row cap otherwise).
  async function loadHomeworkData(cls, task) {
    var hw = task.hw;
    var students = await loadRoster(cls);
    if (!students.length) return { students: [], byStudent: {} };
    var codes = students.map(function (s) { return s.code; });

    var byStudent = {};
    function bundle(code) {
      return (byStudent[code] = byStudent[code] || { attempts: [], assignments: {}, answers: {} });
    }

    var quizNames = window.HWStatus.neededQuizNames(hw.items);
    if (quizNames.length) {
      var ares = await sb().from("quiz_attempts")
        .select("student_code, quiz_name, score, total, answers")
        .in("student_code", codes)
        .in("quiz_name", quizNames);
      if (ares.error) throw new Error(ares.error.message);
      (ares.data || []).forEach(function (r) { bundle(r.student_code).attempts.push(r); });
    }

    if ((hw.items || []).some(function (i) { return i.type === "assignment"; })) {
      var prog = await sb().from("assignment_progress")
        .select("*").in("student_code", codes);
      if (!prog.error) (prog.data || []).forEach(function (r) {
        bundle(r.student_code).assignments[r.assignment] = { submitted: Boolean(r.submitted_at) };
      });
    }

    var answerNames = window.HWStatus.neededAnswerNames(hw.items);
    for (var i = 0; i < answerNames.length; i++) {
      var qres = await sb().from("quiz_progress")
        .select("student_code, answers").in("student_code", codes).eq("quiz_name", answerNames[i]);
      if (!qres.error) {
        (qres.data || []).forEach(function (r) {
          bundle(r.student_code).answers[answerNames[i]] = r.answers || {};
        });
      }
    }
    return { students: students, byStudent: byStudent };
  }

  // The students table is locked (supabase-lockdown.sql). Names come from
  // it_classes / it_roster, which check the staff key in the database.
  async function loadClasses() {
    var res = await sb().rpc("it_classes", { p_key: staffKey() });
    if (res.error) throw new Error(res.error.message);
    return (res.data || []).map(function (r) { return r.class; }).filter(Boolean);
  }

  // Finished classes (class_archive, supabase-rollover.sql). Optional: if the
  // table is not there yet, every class counts as current.
  async function loadArchived() {
    try {
      var res = await sb().rpc("it_archived_classes");
      if (res.error) return [];
      return (res.data || []).map(function (r) { return r.class; });
    } catch (e) { return []; }
  }

  async function loadRoster(cls) {
    var res = await sb().rpc("it_roster", { p_key: staffKey(), p_class: cls });
    if (res.error) throw new Error(res.error.message);
    return res.data || [];
  }

  async function loadClassData(cls, task) {
    var students = await loadRoster(cls);
    if (!students.length) return { students: [], byStudent: {} };

    var codes = students.map(function (s) { return s.code; });
    var ares = await sb().from("quiz_attempts")
      .select("student_code, quiz_name, score, total, answers")
      .in("student_code", codes)
      .in("quiz_name", task.quizzes);
    if (ares.error) throw new Error(ares.error.message);

    var byStudent = {};
    (ares.data || []).forEach(function (r) {
      (byStudent[r.student_code] = byStudent[r.student_code] || []).push(r);
    });

    // Modules with written-answer boxes: pull each student's saved answers
    // (quiz_progress row "answers-<module>") in as a pseudo-row so the
    // compute and the click-to-expand drawer can see them.
    if (task.answersModule) {
      var qres = await sb().from("quiz_progress")
        .select("student_code, answers, updated_at")
        .in("student_code", codes)
        .eq("quiz_name", "answers-" + task.answersModule);
      if (!qres.error) {
        (qres.data || []).forEach(function (r) {
          (byStudent[r.student_code] = byStudent[r.student_code] || []).push({
            quiz_name: "answers-" + task.answersModule,
            answers: r.answers
          });
        });
      }
    }
    return { students: students, byStudent: byStudent };
  }

  // Assignment tasks read the single assignment_progress row per student:
  // the live state (code, checks, reflections, note) plus submitted_at, the
  // flag the student sets when they mark it ready to grade.
  async function loadAssignmentData(cls, task) {
    var students = await loadRoster(cls);
    if (!students.length) return { students: [], byStudent: {} };

    var codes = students.map(function (s) { return s.code; });
    var byStudent = {};

    // select("*") so a database that hasn't had the submitted_at column added
    // yet still returns the rows (submitted_at just comes back undefined)
    // instead of erroring and blanking the whole view.
    var pres = await sb().from("assignment_progress")
      .select("*")
      .in("student_code", codes)
      .eq("assignment", task.assignment);
    if (!pres.error) {
      (pres.data || []).forEach(function (r) {
        (byStudent[r.student_code] = byStudent[r.student_code] || {}).progress = r;
      });
    }

    return { students: students, byStudent: byStudent };
  }

  // ---- Rendering ------------------------------------------------------------
  var lastRows = []; // for CSV export
  var lastTask = null;
  var lastClass = null;

  function render(cls, task, data) {
    var head = el("teacher-head");
    var body = el("teacher-body");
    head.innerHTML =
      '<tr><th>#</th><th>Student</th><th>Code</th><th>Completed</th>' +
      '<th>% completed</th><th>Detail</th></tr>';
    body.innerHTML = "";

    var rows = data.students.map(function (s) {
      var r = task.compute(data.byStudent[s.code] || []);
      return {
        code: s.code,
        first_name: s.first_name,
        last_name: s.last_name,
        class: s.class,
        completed: r.completed,
        pct: r.pct,
        detail: r.detail
      };
    });
    lastRows = rows;
    lastTask = task;
    lastClass = cls;

    rows.forEach(function (r, i) {
      var tr = document.createElement("tr");
      tr.innerHTML =
        '<td class="col-rank">' + (i + 1) + '</td>' +
        '<td>' + escapeHtml(r.first_name) + ' ' + escapeHtml(r.last_name) + '</td>' +
        '<td><code>' + escapeHtml(r.code) + '</code></td>' +
        '<td class="' + (r.completed ? 'teacher-yes' : 'teacher-no') + '">' +
          (r.completed ? 'Yes' : 'No') + '</td>' +
        '<td><strong>' + r.pct + '%</strong></td>' +
        '<td class="teacher-detail">' + escapeHtml(r.detail) + '</td>';
      body.appendChild(tr);
      // Assignment views and answer-bearing modules: click a student to see
      // what they actually wrote.
      if (task.kind === "assignment") {
        tr.classList.add("t-expandable");
        tr.title = "Click to see their answers and code";
        tr.addEventListener("click", function () {
          toggleAnswers(tr, data.byStudent[r.code] || {}, task.track);
        });
      } else if (task.answersModule) {
        tr.classList.add("t-expandable");
        tr.title = "Click to read their written answers";
        tr.addEventListener("click", function () {
          var rows2 = data.byStudent[r.code] || [];
          var ansRow = rows2.filter ? rows2.filter(function (x) {
            return x.quiz_name === "answers-" + task.answersModule;
          })[0] : null;
          toggleAnswers(tr, { progress: { state: { reflects: (ansRow && ansRow.answers) || {} } } });
        });
      }
    });

    var doneCount = rows.filter(function (r) { return r.completed; }).length;
    var avg = rows.length
      ? Math.round(rows.reduce(function (t, r) { return t + r.pct; }, 0) / rows.length)
      : 0;
    var summary = el("teacher-summary");
    summary.hidden = false;
    summary.innerHTML =
      '<strong>' + escapeHtml(task.label) + '</strong> &middot; ' + escapeHtml(cls) + ': ' +
      doneCount + ' of ' + rows.length + ' completed &middot; class average ' + avg + '%';

    el("teacher-status").textContent = "";
  }

  // Expandable per-student drawer for assignment views: reflection answers,
  // note, and the code (draft from progress, or the submitted version).
  function toggleAnswers(tr, bundle, track) {
    var next = tr.nextElementSibling;
    if (next && next.classList.contains("t-answers-row")) { next.remove(); return; }
    // Only one drawer open at a time keeps the table readable.
    var open = tr.parentNode.querySelector(".t-answers-row");
    if (open) open.remove();

    var prog = bundle.progress || null;
    var state = (prog && prog.state) || {};
    var submittedAt = prog && prog.submitted_at;
    var prefix = track ? track.charAt(0) : null; // "c" or "t"
    var inTrack = function (k) { return !prefix || k.charAt(0) === prefix; };
    var html = "";

    if (submittedAt) {
      var d = new Date(submittedAt);
      html += "<p class='t-submitted'>&#10003; Marked ready to grade" +
        (isNaN(d) ? "" : " on " + escapeHtml(d.toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }))) +
        "</p>";
    }

    var reflects = state.reflects || {};
    var rkeys = Object.keys(reflects).filter(function (k) { return inTrack(k) && String(reflects[k] || "").trim(); });
    if (rkeys.length) {
      html += "<h4>Written answers</h4><dl>";
      rkeys.forEach(function (k) {
        html += "<dt>" + escapeHtml(REFLECT_LABELS[k] || k) + "</dt>" +
                "<dd>" + escapeHtml(reflects[k]) + "</dd>";
      });
      html += "</dl>";
    } else {
      html += "<h4>Written answers</h4><p class='t-none'>Nothing written for this track yet.</p>";
    }

    if (String(state.note || "").trim()) {
      html += "<h4>Note</h4><p>" + escapeHtml(state.note) + "</p>";
    }

    // The code lives in state.code: one entry for pixelart (main), two for the
    // Pet Project (calc / turtle). For a track-specific view show that track;
    // otherwise show whichever has the most in it.
    var codes = state.code || {};
    var chosen = track && String(codes[track] || "").trim() ? track : null;
    if (!chosen && !track) {
      var codeKeys = Object.keys(codes).filter(function (k) { return String(codes[k] || "").trim(); });
      if (codeKeys.length) {
        chosen = codeKeys.reduce(function (best, k) {
          return String(codes[k]).length > String(codes[best] || "").length ? k : best;
        }, codeKeys[0]);
      }
    }
    if (chosen) {
      var trackName = ({ calc: "Pet Age Calculator", turtle: "Pet Turtle" })[chosen];
      var codeLabel = "Code" + (trackName ? " (" + escapeHtml(trackName) + ")" : "");
      html += "<h4>" + codeLabel + "</h4><pre>" + escapeHtml(codes[chosen]) + "</pre>";
    } else if (track) {
      html += "<h4>Code</h4><p class='t-none'>No code on this track yet.</p>";
    }

    var drawer = document.createElement("tr");
    drawer.className = "t-answers-row";
    drawer.innerHTML = '<td colspan="6"><div class="t-answers">' + html + "</div></td>";
    tr.parentNode.insertBefore(drawer, tr.nextSibling);
  }

  // ---- CSV ------------------------------------------------------------------
  function csvCell(v) {
    var s = String(v == null ? "" : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function buildCsv() {
    var header = ["Code", "First name", "Last name", "Class", "Task", "Completed", "Percent"];
    var lines = [header.map(csvCell).join(",")];
    lastRows.forEach(function (r) {
      lines.push([
        r.code, r.first_name, r.last_name, r.class,
        lastTask ? lastTask.label : "",
        r.completed ? "Yes" : "No",
        r.pct
      ].map(csvCell).join(","));
    });
    return lines.join("\n");
  }

  function downloadCsv() {
    if (!lastRows.length) return;
    var blob = new Blob([buildCsv()], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    var name = (lastClass || "class") + "-" + (lastTask ? lastTask.key : "task") + ".csv";
    a.href = url;
    a.download = name.replace(/[^a-z0-9.-]+/gi, "_");
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  async function copyCsv() {
    if (!lastRows.length) return;
    var text = buildCsv();
    try {
      await navigator.clipboard.writeText(text);
      flash(el("teacher-copy"), "Copied!");
    } catch (e) {
      // Fallback: select-and-prompt
      window.prompt("Copy the CSV below:", text);
    }
  }

  function flash(btn, msg) {
    var old = btn.textContent;
    btn.textContent = msg;
    setTimeout(function () { btn.textContent = old; }, 1400);
  }

  // ---- Wiring ---------------------------------------------------------------
  async function refresh() {
    var cls = el("teacher-class").value;
    var taskKey = el("teacher-task").value;
    var task = ALL_TASKS.filter(function (t) { return t.key === taskKey; })[0];
    if (!cls || !task) return;
    el("teacher-status").textContent = "Loading…";
    el("teacher-summary").hidden = true;
    try {
      var data;
      if (task.kind === "homework") {
        // A homework set belongs to one class; follow it so the table always
        // shows the class it was actually set for ('ALL' uses the picker).
        if (task.hw.class !== "ALL" && task.hw.class !== cls) {
          cls = task.hw.class;
          el("teacher-class").value = cls;
        }
        data = await loadHomeworkData(cls, task);
      } else if (task.kind === "assignment") {
        data = await loadAssignmentData(cls, task);
      } else {
        data = await loadClassData(cls, task);
      }
      render(cls, task, data);
    } catch (e) {
      el("teacher-status").textContent = "Couldn't load: " + (e.message || e);
    }
  }

  function fillTaskSelect() {
    var taskSel = el("teacher-task");
    var previous = taskSel.value;
    var groups = [];
    var byGroup = {};
    ALL_TASKS.forEach(function (t) {
      var g = t.group || "Other";
      if (!byGroup[g]) { byGroup[g] = []; groups.push(g); }
      byGroup[g].push(t);
    });
    taskSel.innerHTML = groups.map(function (g) {
      return '<optgroup label="' + escapeHtml(g) + '">' +
        byGroup[g].map(function (t) {
          return '<option value="' + escapeHtml(t.key) + '">' + escapeHtml(t.label) + '</option>';
        }).join("") +
        '</optgroup>';
    }).join("");
    if (previous && ALL_TASKS.some(function (t) { return t.key === previous; })) {
      taskSel.value = previous;
    }
  }


  // ---- Reset the throwaway test account ---------------------------------
  // The delete happens in reset_test_student, a security definer function
  // that refuses any student whose class is not TEST. The browser has no
  // delete permission on these tables and does not need any, so a mis-click
  // here cannot reach a real student's work.
  var TEST_CODE = "GREMLIN";

  function clearLocalFor(code) {
    // The database is only half of it. The level badge, which lesson
    // sections are unlocked, saved sandbox code and the hard-mode flag all
    // live in this browser, and would survive the wipe and look like the
    // reset failed.
    var kill = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf("itbasics-") === 0 && k.indexOf(code) !== -1) kill.push(k);
    }
    ["itbasics-spoterror-hard", "itbasics-challenge-code", "itbasics-sandbox-code",
     "itbasics-gamemaker-code", "itbasics-gallery-player"].forEach(function (k) {
      if (localStorage.getItem(k) !== null) kill.push(k);
    });
    kill.forEach(function (k) { localStorage.removeItem(k); });
    return kill.length;
  }

  function setupReset() {
    var btn = el("reset-go");
    if (!btn) return;
    var msg = el("reset-msg");
    var detail = el("reset-detail");
    var armed = false;

    btn.addEventListener("click", async function () {
      if (!armed) {
        armed = true;
        btn.textContent = "Yes, wipe " + TEST_CODE;
        btn.classList.add("is-armed");
        msg.textContent = "This cannot be undone. Click again to confirm.";
        window.setTimeout(function () {
          if (!armed) return;
          armed = false;
          btn.textContent = "Reset " + TEST_CODE;
          btn.classList.remove("is-armed");
          msg.textContent = "";
        }, 6000);
        return;
      }
      armed = false;
      btn.disabled = true;
      btn.textContent = "Resetting...";
      btn.classList.remove("is-armed");
      msg.textContent = "";
      detail.innerHTML = "";

      var res = await sb().rpc("reset_test_student", { p_code: TEST_CODE });
      if (res.error) {
        // Postgres says "function ... does not exist"; PostgREST says "Could
        // not find the function ... in the schema cache", which it also says
        // when the function IS there but its cache is stale. Catch both, and
        // name the cache reload, because re-running the SQL alone does not
        // always clear it.
        var m = res.error.message || "";
        msg.textContent = /does not exist|schema cache|could not find the function/i.test(m)
          ? "The database does not have reset_test_student yet. Run supabase-schema.sql " +
            "in the Supabase SQL Editor, then run:  notify pgrst, 'reload schema';"
          : "Could not reset: " + (m || "unknown error");
      } else {
        var rows = res.data || [];
        var total = rows.reduce(function (t, r) { return t + (r.rows_deleted || 0); }, 0);
        var local = clearLocalFor(TEST_CODE);
        msg.textContent = total + " rows deleted, " + local + " browser keys cleared. " +
          TEST_CODE + " is blank again.";
        detail.innerHTML = '<ul class="reset-rows">' + rows.map(function (r) {
          return "<li><span>" + escapeHtml(r.part) + "</span><strong>" + (r.rows_deleted || 0) + "</strong></li>";
        }).join("") + "</ul>";
      }
      btn.disabled = false;
      btn.textContent = "Reset " + TEST_CODE;
    });
  }

  // ---- Class list + archiving -------------------------------------------------

  var ALL_CLASSES = [];
  var ARCHIVED = [];
  var NOT_ARCHIVABLE = ["TEACHER", "TEST", "CLUB"];

  function isArchived(c) { return ARCHIVED.indexOf(c) !== -1; }

  // Year order (8ITA, 9IT1A, 10ITA6), not text order (10 before 8).
  function byYear(a, b) {
    return (parseInt(a, 10) || 99) - (parseInt(b, 10) || 99) || a.localeCompare(b);
  }

  // Fills the class dropdown with this year's classes, then the staff/test
  // accounts. Archived classes are hidden unless "Show archived" is ticked
  // (their work is still there to look at, and that is how you unarchive).
  // Returns the current classes. keep = the class to leave selected.
  function fillClassSelect(keep) {
    var showOld = el("teacher-show-archived").checked;
    var current = ALL_CLASSES.filter(function (c) {
      return !isArchived(c) && NOT_ARCHIVABLE.indexOf(c) === -1;
    }).sort(byYear);
    var staff = ALL_CLASSES.filter(function (c) { return NOT_ARCHIVABLE.indexOf(c) !== -1; });
    var old = ALL_CLASSES.filter(isArchived).sort(byYear);
    var opts = function (list) {
      return list.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join("");
    };
    var sel = el("teacher-class");
    sel.innerHTML = opts(current) + opts(staff) +
      (showOld && old.length ? '<optgroup label="Archived">' + opts(old) + '</optgroup>' : "");
    el("teacher-show-archived").parentNode.hidden = !old.length;
    if (keep && Array.prototype.some.call(sel.options, function (o) { return o.value === keep; })) {
      sel.value = keep;
    }
    return current.concat(staff);
  }

  function updateArchiveButton() {
    var btn = el("teacher-archive");
    var cls = el("teacher-class").value;
    btn.hidden = !cls || NOT_ARCHIVABLE.indexOf(cls) !== -1;
    btn.textContent = isArchived(cls) ? "Unarchive class" : "Archive class";
  }

  async function toggleArchive() {
    var cls = el("teacher-class").value;
    if (!cls) return;
    var archiving = !isArchived(cls);
    var question = archiving
      ? "Archive " + cls + "?\n\nIt gets the year on the end (like 7A-2026), drops off the " +
        "leaderboard and moves under Archived here, so a new " + cls + " next year starts fresh. " +
        "Its students can still sign in, do work and keep everything they've done."
      : "Unarchive " + cls + "?\n\nIt goes back on the leaderboard and to the top of this list.";
    if (!window.confirm(question)) return;

    var btn = el("teacher-archive");
    btn.disabled = true;
    var res = await sb().rpc("it_set_archived", { p_key: staffKey(), p_class: cls, p_archived: archiving });
    btn.disabled = false;
    if (res.error) {
      var m = String(res.error.message || "");
      el("teacher-status").textContent = /could not find|does not exist|schema cache/i.test(m)
        ? "Archiving isn't set up yet: run supabase-rollover.sql in the Supabase SQL editor."
        : "Couldn't " + (archiving ? "archive " : "unarchive ") + cls + ": " + m;
      return;
    }
    // Archiving renames the class (7A -> 7A-2026), so re-read both lists.
    var newName = typeof res.data === "string" && res.data ? res.data : cls;
    ALL_CLASSES = await loadClasses();
    ARCHIVED = await loadArchived();
    var current = fillClassSelect(newName);
    var hw = el("hw-class");
    if (hw) {
      var hwKeep = hw.value;
      hw.innerHTML = current.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join("") + '<option value="ALL">ALL classes</option>';
      if (hwKeep) hw.value = hwKeep;
      if (!hw.value) hw.selectedIndex = 0;
    }
    updateArchiveButton();
    await refresh();
    el("teacher-status").textContent = archiving
      ? cls + " archived as " + newName + "."
      : cls + " is back as a current class.";
  }

  async function startTool() {
    if (!window.ITBasics || !window.ITBasics.isOnline()) {
      el("teacher-status").textContent =
        "This page needs the Supabase database (it's offline right now).";
      return;
    }
    try { await loadHomeworkRows(); } catch (e) { /* table may not exist yet */ }
    setupReset();
    buildTasks();
    fillTaskSelect();

    var classes;
    try {
      ALL_CLASSES = await loadClasses();
      ARCHIVED = await loadArchived();
      classes = fillClassSelect(null);
    } catch (e) {
      el("teacher-status").textContent = "Couldn't load classes: " + (e.message || e);
      return;
    }

    el("teacher-class").addEventListener("change", function () { updateArchiveButton(); refresh(); });
    el("teacher-archive").addEventListener("click", toggleArchive);
    el("teacher-show-archived").addEventListener("change", function () {
      var was = el("teacher-class").value;
      fillClassSelect(was);
      updateArchiveButton();
      if (el("teacher-class").value !== was) refresh();
    });
    updateArchiveButton();
    el("teacher-task").addEventListener("change", refresh);
    el("teacher-copy").addEventListener("click", copyCsv);
    el("teacher-download").addEventListener("click", downloadCsv);
    initHomeworkBuilder(classes);
    refresh();
  }

  // ---- Homework builder -------------------------------------------------------

  function hwCatalog() {
    var groups = [];
    var HS = window.HWStatus;
    groups.push({
      label: "Modules",
      items: Object.keys(HS.MODULE_RULES).map(function (k) {
        return { type: "module", key: k, label: HS.MODULE_RULES[k].label };
      })
    });
    groups.push({
      label: "Assignments",
      items: Object.keys(HS.ASSIGNMENT_INFO).map(function (k) {
        return { type: "assignment", key: k, label: HS.ASSIGNMENT_INFO[k].label.replace(/\s*\(.*\)$/, "") };
      })
    });
    var catalog = window.ITBASICS_CHALLENGE_CATALOG || [];
    if (catalog.length) {
      groups.push({
        label: "Coding challenges",
        items: catalog.map(function (c) {
          return { type: "challenge", key: c.id, label: c.title };
        })
      });
    }
    return groups;
  }

  function initHomeworkBuilder(classes) {
    var box = el("hw-builder");
    if (!box || !window.HWStatus) return;

    el("hw-class").innerHTML =
      classes.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join("") + '<option value="ALL">ALL classes</option>';

    el("hw-items").innerHTML = hwCatalog().map(function (g) {
      return '<fieldset class="hw-group"><legend>' + escapeHtml(g.label) + '</legend>' +
        g.items.map(function (it) {
          return '<label class="hw-pick"><input type="checkbox" ' +
            'data-type="' + escapeHtml(it.type) + '" data-key="' + escapeHtml(it.key) + '" ' +
            'data-label="' + escapeHtml(it.label) + '" /> ' + escapeHtml(it.label) + '</label>';
        }).join("") +
      '</fieldset>';
    }).join("");

    el("hw-create").addEventListener("click", createHomework);
    renderExistingHomework();
  }

  async function createHomework() {
    var msg = el("hw-msg");
    msg.textContent = "";
    msg.className = "auth-msg";
    var title = el("hw-title").value.trim();
    var items = [];
    el("hw-items").querySelectorAll("input:checked").forEach(function (cb) {
      // The label is stored with the item so pages that don't load the
      // challenge catalog (like the student home page) still show nice names.
      items.push({ type: cb.dataset.type, key: cb.dataset.key, label: cb.dataset.label });
    });
    if (!items.length) { msg.textContent = "Tick at least one item."; msg.classList.add("error"); return; }
    if (!title) {
      title = "Homework: " + new Date().toLocaleDateString("en-AU", { day: "numeric", month: "short" });
    }

    var row = {
      class: el("hw-class").value,
      title: title,
      items: items,
      due_date: el("hw-due").value || null
    };
    var res = await sb().from("homework").insert(row);
    if (res.error) {
      var m = String(res.error.message || "");
      msg.textContent = /does not exist|schema cache/i.test(m)
        ? "The homework table isn't set up yet: run the homework block from supabase-schema.sql."
        : "Couldn't save: " + m;
      msg.classList.add("error");
      return;
    }
    msg.textContent = "Set! Students in " + row.class + " will see it when they sign in.";
    el("hw-title").value = "";
    el("hw-items").querySelectorAll("input:checked").forEach(function (cb) { cb.checked = false; });
    await loadHomeworkRows();
    buildTasks();
    fillTaskSelect();
    renderExistingHomework();
  }

  function renderExistingHomework() {
    var host = el("hw-existing");
    if (!host) return;
    if (!HOMEWORK_ROWS.length) { host.innerHTML = ""; return; }
    host.innerHTML = "<h3>Current homework</h3>" + HOMEWORK_ROWS.map(function (hw) {
      var names = (hw.items || []).map(function (it) {
        return window.HWStatus.itemLabel(it).replace(/\s*\(.*\)$/, "");
      }).join(", ");
      return '<div class="hw-row" data-id="' + hw.id + '">' +
        '<span><strong>' + escapeHtml(hw.title) + '</strong> · ' + escapeHtml(hw.class) +
          (hw.due_date ? ' · due ' + escapeHtml(hw.due_date) : '') +
          '<span class="hw-row-items">' + escapeHtml(names) + '</span></span>' +
        '<button type="button" class="btn btn-ghost hw-delete">Remove</button>' +
      '</div>';
    }).join("");
    host.querySelectorAll(".hw-delete").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var rowEl = btn.closest(".hw-row");
        var id = parseInt(rowEl.dataset.id, 10);
        var hw = HOMEWORK_ROWS.filter(function (h) { return h.id === id; })[0];
        if (!window.confirm('Remove homework "' + (hw ? hw.title : id) + '"? Students will no longer see it.')) return;
        await sb().from("homework").delete().eq("id", id);
        await loadHomeworkRows();
        buildTasks();
        fillTaskSelect();
        renderExistingHomework();
      });
    });
  }

  function unlock() {
    el("teacher-gate").hidden = true;
    el("teacher-tool").hidden = false;
    startTool();
  }

  function showGate(message) {
    el("teacher-tool").hidden = true;
    el("teacher-gate").hidden = false;
    var msg = el("teacher-gate-msg");
    msg.textContent = message || "";
    msg.classList.toggle("error", Boolean(message));
  }

  async function keyWorks(key) {
    if (!key || !window.ITBasics || !window.ITBasics.isOnline()) return false;
    var res = await sb().rpc("it_is_staff", { p_key: key });
    return !res.error && res.data === true;
  }

  async function boot() {
    var form = el("teacher-gate-form");
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var val = el("teacher-pass").value.trim();
      if (await keyWorks(val)) {
        try { localStorage.setItem(STAFF_KEY, val); } catch (err) {}
        el("teacher-pass").value = "";
        unlock();
      } else {
        showGate("That staff key was not recognised.");
      }
    });

    if (!window.ITBasics || !window.ITBasics.isOnline()) {
      // Offline there are no names to protect; startTool explains the rest.
      unlock();
      return;
    }
    var saved = staffKey();
    if (saved && await keyWorks(saved)) { unlock(); return; }
    if (saved) {
      try { localStorage.removeItem(STAFF_KEY); } catch (err) {}
      showGate("Your saved staff key no longer works. Enter a current one.");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else { boot(); }
})();

/*
 * THE MODULE LIST, plus the shared homework machinery.
 *
 * MODULES below is the one place a module is registered. Everything that
 * lists, scores or assigns modules reads it from here:
 *   homework.js      the student's homework panel
 *   module-badges.js the ticks on module cards and lesson pages
 *   progress.js      My Progress (cards, % and notes)
 *   teacher.js       the class view and the homework builder
 *   build.js         --check fails if /modules/ has no card for a module, or a
 *                    card sits in the wrong section
 * Adding a module: a lesson page, an entry here, and its card on /modules/.
 * No other file needs touching.
 *
 * Each entry:
 *   key       the folder under /topics/ and the quiz_name of its module test
 *   label     the name shown everywhere
 *   section   which block of /modules/ its card lives in (see SECTIONS)
 *   test      quiz_name of the module test
 *   tasks     quiz_names of graded tasks (a row whose answers.challenge is set)
 *   answers   { name: "answers-<key>", total }: the written boxes on the page
 *   weights   [test, ...tasks, written] shares of 100%. Test-only modules
 *             leave it out (the test is everything).
 *   taskName  what the teacher view calls a single task ("Leaderboard v1")
 *   legacy    a retired lesson: still scored if sat, never counted as to-do
 *
 * A homework item is { type, key }:
 *   type "module"     - key is the module (e.g. "loops")
 *   type "assignment" - key matches assignment_progress.assignment
 *   type "challenge"  - key is a Live Coding challenge id (e.g. "greeter")
 *
 * Status is one of "done", "started", "todo". No DOM in here.
 */
(function () {
  "use strict";

  // The blocks on /modules/, top to bottom. Planned: Coding grows into levels
  // (Foundations, Building blocks, Organising code, Designing systems). See
  // "Module list and the coding levels" in CLAUDE.md.
  var SECTIONS = {
    coding:    "Coding",
    computers: "How computers work",
    prevet:    "Pre-VET IT (Year 10)",
    advanced:  "Advanced",
    legacy:    "Legacy pages"
  };

  var MODULES = [
    // Coding
    { key: "pseudocode", label: "Pseudocode", section: "coding",
      tasks: ["pseudocode-task"], weights: [0.5, 0.5] },
    { key: "variables", label: "Variables", section: "coding",
      tasks: ["variables-task"], weights: [0.5, 0.5] },
    { key: "strings", label: "Strings", section: "coding",
      tasks: ["strings-task"], weights: [0.5, 0.5] },
    { key: "errors", label: "Spot the Error", section: "coding" },
    { key: "decisions", label: "Making Decisions", section: "coding",
      tasks: ["decisions-task"], weights: [0.5, 0.5] },
    { key: "loops", label: "Loops", section: "coding",
      tasks: ["loops-for-task", "loops-while-task"], weights: [0.5, 0.25, 0.25] },
    { key: "libraries", label: "Libraries & import", section: "coding" },
    // How computers work
    { key: "os", label: "Computer Skills", section: "computers" },
    { key: "systems", label: "Digital Systems", section: "computers",
      answers: { name: "answers-systems", total: 3 }, weights: [0.6, 0.4] },
    { key: "binary", label: "Binary & Data", section: "computers" },
    { key: "codes", label: "Codes & Colour", section: "computers",
      tasks: ["codes-task"], weights: [0.5, 0.5] },
    { key: "networks", label: "Networks & Safety", section: "computers" },
    // Pre-VET: test, task and written answers together
    { key: "binary-excel", label: "Binary meets Excel", section: "prevet", taskName: "Formula",
      tasks: ["binary-excel-task"], answers: { name: "answers-binary-excel", total: 3 }, weights: [0.4, 0.3, 0.3] },
    { key: "excel-basics", label: "Excel 1: What is a spreadsheet?", section: "prevet", taskName: "Leaderboard v1",
      tasks: ["excel-basics-task"], answers: { name: "answers-excel-basics", total: 3 }, weights: [0.4, 0.3, 0.3] },
    { key: "excel-format", label: "Excel 2: Make it readable", section: "prevet", taskName: "Leaderboard v2",
      tasks: ["excel-format-task"], answers: { name: "answers-excel-format", total: 3 }, weights: [0.4, 0.3, 0.3] },
    { key: "excel-formulas", label: "Excel 3: Let Excel do the maths", section: "prevet", taskName: "Leaderboard v3",
      tasks: ["excel-formulas-task"], answers: { name: "answers-excel-formulas", total: 3 }, weights: [0.4, 0.3, 0.3] },
    // Advanced
    { key: "ideas", label: "Game Ideas & Design", section: "advanced",
      answers: { name: "answers-ideas", total: 4 }, weights: [0.6, 0.4] },
    { key: "terminal", label: "The Terminal", section: "advanced" },
    { key: "ai", label: "AI Tools", section: "advanced",
      answers: { name: "answers-ai", total: 3 }, weights: [0.6, 0.4] },
    // Retired lessons
    { key: "programming", label: "Programming", section: "legacy", legacy: true },
    { key: "html", label: "HTML", section: "legacy", legacy: true },
    { key: "python", label: "Python", section: "legacy", legacy: true }
  ];

  // Fill in the defaults, so every reader sees the same complete shape.
  MODULES.forEach(function (m) {
    m.href = m.href || "/topics/" + m.key + "/";
    m.test = m.test || m.key;
    m.tasks = m.tasks || [];
    if (!m.weights) m.weights = [1];
    var parts = 1 + m.tasks.length + (m.answers ? 1 : 0);
    if (m.weights.length !== parts) throw new Error("hw-status.js: " + m.key + " needs " + parts + " weights");
  });

  // Keyed copy for lookups. The shape older code expects.
  var MODULE_RULES = {};
  MODULES.forEach(function (m) { MODULE_RULES[m.key] = m; });

  // A real written answer: 15 characters or more.
  function writtenCount(answers) {
    if (!answers) return 0;
    return Object.keys(answers).filter(function (k) {
      return String(answers[k] || "").trim().length >= 15;
    }).length;
  }

  // How far a student is through one module. rows are their quiz_attempts
  // rows; answers is the saved { q: text } of the module's written boxes (or
  // null). Returns:
  //   attempted   anything at all done
  //   pct         0-100, the weighted blend of the parts
  //   test        { best, total } or null if never sat
  //   tasksDone   [bool per task]; taskRows the matching rows (or null)
  //   written     real answers so far; writtenTotal how many the page asks for
  function moduleScore(key, rows, answers) {
    var m = MODULE_RULES[key];
    if (!m) return { attempted: false, pct: 0, test: null, tasksDone: [], taskRows: [], written: 0, writtenTotal: 0 };
    rows = rows || [];
    var testRows = rows.filter(function (r) { return r.quiz_name === m.test; });
    var test = null, testPct = 0;
    if (testRows.length) {
      var best = testRows.reduce(function (a, r) { return (r.score || 0) > (a.score || 0) ? r : a; }, testRows[0]);
      var total = testRows.reduce(function (t, r) { return Math.max(t, r.total || 0); }, 0);
      test = { best: best.score || 0, total: total, attempts: testRows.length };
      testPct = total ? Math.round((test.best / total) * 100) : 0;
    }
    var taskRows = m.tasks.map(function (t) {
      return rows.filter(function (r) { return r.quiz_name === t && r.answers && r.answers.challenge; })[0] || null;
    });
    var tasksDone = taskRows.map(Boolean);
    var written = m.answers ? writtenCount(answers) : 0;
    var writtenTotal = m.answers ? m.answers.total : 0;

    var pct = m.weights[0] * testPct;
    tasksDone.forEach(function (done, i) { pct += m.weights[i + 1] * (done ? 100 : 0); });
    if (m.answers) pct += m.weights[m.weights.length - 1] * 100 * Math.min(1, written / writtenTotal);

    return {
      attempted: Boolean(test) || tasksDone.some(Boolean) || written > 0,
      pct: Math.round(pct),
      test: test,
      tasksDone: tasksDone,
      taskRows: taskRows,
      written: written,
      writtenTotal: writtenTotal
    };
  }

  // One line describing a score: "Test 4/5 · Task done · Answers 2/3".
  // Test-only modules read "Best 4/5". taskName swaps in for "Task".
  function scoreNote(key, sc) {
    var m = MODULE_RULES[key];
    if (!m) return "";
    if (!m.tasks.length && !m.answers) {
      return sc.test ? "Best " + sc.test.best + "/" + sc.test.total : "No test taken yet";
    }
    var bits = ["Test " + (sc.test ? sc.test.best + "/" + sc.test.total : "not yet")];
    if (m.tasks.length === 1) {
      var row = sc.taskRows[0];
      var extra = row && row.answers && row.answers.formula ? " (" + row.answers.formula + ")" : "";
      bits.push((m.taskName || "Task") + " " + (row ? "done" + extra : "not yet"));
    } else if (m.tasks.length > 1) {
      bits.push("Tasks " + sc.tasksDone.filter(Boolean).length + "/" + m.tasks.length);
    }
    if (m.answers) bits.push("Answers " + sc.written + "/" + sc.writtenTotal);
    return bits.join(" · ");
  }

  // What a module asks for, for a student who hasn't started it.
  function todoNote(key) {
    var m = MODULE_RULES[key];
    if (!m) return "";
    var bits = ["take the test"];
    if (m.tasks.length === 1) bits.push("do the task");
    if (m.tasks.length > 1) bits.push("do the " + m.tasks.length + " tasks");
    if (m.answers) bits.push("write the " + m.answers.total + " answers on the lesson page");
    var s = bits.length > 1 ? bits.slice(0, -1).join(", ") + " and " + bits[bits.length - 1] : bits[0];
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // Every quiz_name the module list can produce (tests and tasks).
  function allQuizNames() {
    var names = [];
    MODULES.forEach(function (m) { names.push(m.test); names = names.concat(m.tasks); });
    return names;
  }

  var ASSIGNMENT_INFO = {
    petprogram: { label: "The Pet Project (assignment)", href: "/assignments/pet-program/" },
    pixelart:   { label: "Pixel Painter (assignment)",   href: "/assignments/pixel-painter/" }
  };

  function moduleHref(key) { return "/topics/" + key + "/"; }

  function itemLabel(item) {
    var base;
    if (item.label) {
      base = item.label;
    } else if (item.type === "module") {
      var r = MODULE_RULES[item.key];
      base = r ? r.label : item.key;
    } else if (item.type === "assignment") {
      var a = ASSIGNMENT_INFO[item.key];
      base = a ? a.label.replace(/\s*\(.*\)$/, "") : item.key;
    } else {
      base = item.key;
    }
    var suffix = item.type === "module" ? " (module)"
      : item.type === "assignment" ? " (assignment)"
      : " (coding challenge)";
    return base + suffix;
  }

  function itemHref(item) {
    if (item.type === "module") return moduleHref(item.key);
    if (item.type === "assignment") {
      var a = ASSIGNMENT_INFO[item.key];
      return a ? a.href : "/assignments/";
    }
    return "/challenges/#" + encodeURIComponent(item.key);
  }

  // Every quiz_name that must be fetched from quiz_attempts to judge these
  // items. Keeping the fetch narrow matters: freeplay rows would otherwise
  // blow past PostgREST's row cap for a whole class.
  function neededQuizNames(items) {
    var set = {};
    (items || []).forEach(function (item) {
      if (item.type === "module") {
        var r = MODULE_RULES[item.key];
        if (!r) return;
        set[r.test] = true;
        (r.tasks || []).forEach(function (t) { set[t] = true; });
      } else if (item.type === "challenge") {
        set.livecoding = true;
      }
    });
    return Object.keys(set);
  }

  function neededAnswerNames(items) {
    var names = [];
    (items || []).forEach(function (item) {
      if (item.type !== "module") return;
      var r = MODULE_RULES[item.key];
      if (r && r.answers) names.push(r.answers.name);
    });
    return names;
  }

  // data per student:
  //   attempts     - quiz_attempts rows [{quiz_name, score, total, answers}]
  //   assignments  - { assignmentKey: { submitted: bool } } from assignment_progress
  //   answers      - { "answers-systems": {q: text} }
  function itemStatus(item, data) {
    data = data || {};
    var attempts = data.attempts || [];

    if (item.type === "assignment") {
      var a = (data.assignments || {})[item.key];
      if (!a) return "todo";        // no progress row = never opened it
      return a.submitted ? "done" : "started";
    }

    if (item.type === "challenge") {
      var passed = attempts.some(function (r) {
        return r.answers && r.answers.challenge === item.key;
      });
      return passed ? "done" : "todo";
    }

    // Module: the same blend as My Progress and the teacher view.
    var r = MODULE_RULES[item.key];
    if (!r) return "todo";
    var ans = r.answers ? (data.answers || {})[r.answers.name] : null;
    var sc = moduleScore(item.key, attempts, ans);
    if (sc.pct >= 100) return "done";
    return sc.attempted ? "started" : "todo";
  }

  window.HWStatus = {
    SECTIONS: SECTIONS,
    MODULES: MODULES,
    MODULE_RULES: MODULE_RULES,
    moduleScore: moduleScore,
    scoreNote: scoreNote,
    todoNote: todoNote,
    allQuizNames: allQuizNames,
    ASSIGNMENT_INFO: ASSIGNMENT_INFO,
    itemLabel: itemLabel,
    itemHref: itemHref,
    itemStatus: itemStatus,
    neededQuizNames: neededQuizNames,
    neededAnswerNames: neededAnswerNames
  };
})();

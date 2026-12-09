(function () {
  "use strict";

  // The course modules come from the one module list in hw-status.js, in its
  // order. Retired lessons (legacy) still show a score a student actually
  // earned, but never sit in the to-do pile or count towards the total.
  var HS = window.HWStatus;
  var MODULES = HS.MODULES;
  var CURRENT = MODULES.filter(function (m) { return !m.legacy; });

  // Assignments shown on the progress page. Keys match the `assignment`
  // column in assignment_progress (and assignments.js).
  var ASSIGNMENTS = [
    { key: "petprogram", label: "Task 1: My First Program", href: "/assignments/pet-program/" },
    { key: "numberguess", label: "Task 2: The Number Guesser", href: "/assignments/number-guess/" },
    { key: "pixelart",   label: "Task 3: Pixel Painter",    href: "/assignments/pixel-painter/" }
  ];
  var TRACK_NAMES = { calc: "Pet Age Calculator", turtle: "Pet Turtle" };

  function el(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // Teacher accounts get a shortcut to the export tool (/teacher/) right on their
  // own profile, so it does not have to be reached by typing the URL. Reuses the
  // same staff list as the /teacher/ passphrase skip (window.TEACHER_CODES in
  // supabase-config.js) so the two never drift apart.
  function isTeacher(student) {
    var codes = window.TEACHER_CODES || [];
    return Boolean(student && codes.indexOf(student.code) !== -1);
  }

  // Insert (or remove) the teacher-only link at the top of the progress page.
  function renderTeacherLink(student) {
    var existing = el("progress-teacher");
    if (!isTeacher(student)) { if (existing) existing.remove(); return; }
    if (existing) return;
    var content = el("progress-content");
    if (!content) return;
    var box = document.createElement("div");
    box.id = "progress-teacher";
    box.innerHTML =
      '<h2 class="section-title">Teacher</h2>' +
      '<div class="progress-cta">' +
        '<a href="/teacher/" class="btn btn-primary">Open the export tool</a>' +
      '</div>';
    content.insertBefore(box, content.firstChild);
  }

  // Every attempt row for the signed-in student. Online: one query scoped to
  // this student. Offline: rebuild rows from the localStorage buckets app.js
  // (and the module tests) write per quiz_name.
  async function loadAttempts(student) {
    if (window.ITBasics.isOnline()) {
      var sb = window.ITBasics.client();
      var res = await sb.from("quiz_attempts")
        .select("quiz_name, score, total, answers")
        .eq("student_code", student.code);
      if (res.error) return { error: res.error.message, rows: [] };
      return { rows: res.data || [] };
    }
    var names = HS.allQuizNames().concat(["freeplay", "livecoding"]);
    var rows = [];
    names.forEach(function (name) {
      var raw = localStorage.getItem("itbasics-attempts-" + student.code + "-" + name);
      if (!raw) return;
      var arr;
      try { arr = JSON.parse(raw); } catch (e) { arr = []; }
      arr.forEach(function (a) {
        rows.push({ quiz_name: name, score: a.score, total: a.total, answers: a.answers });
      });
    });
    return { rows: rows };
  }

  // Every module scored by the shared HWStatus.moduleScore, so My Progress,
  // the homework panel and the teacher view can never disagree. written holds
  // each module's saved answers, keyed by module ("systems": {q: text}).
  function summarise(rows, written) {
    written = written || {};
    var modules = {};
    MODULES.forEach(function (m) {
      var sc = HS.moduleScore(m.key, rows, written[m.key]);
      var testOnly = !m.tasks.length && !m.answers;
      var note = sc.attempted
        ? HS.scoreNote(m.key, sc) + (testOnly && sc.test && sc.test.attempts > 1 ? " · " + sc.test.attempts + " tries" : "")
        : HS.todoNote(m.key);
      modules[m.key] = { attempted: sc.attempted, pct: sc.pct, note: note };
    });

    var freeplay = rows
      .filter(function (r) { return r.quiz_name === "freeplay"; })
      .reduce(function (s, r) { return s + (r.score || 0); }, 0);

    var seen = {};
    rows.filter(function (r) { return r.quiz_name === "livecoding"; }).forEach(function (r) {
      var id = r.answers && r.answers.challenge;
      if (id != null) seen[id] = true;
    });

    return { modules: modules, freeplay: freeplay, livecoding: Object.keys(seen).length };
  }

  function moduleCard(m, data) {
    // Most modules derive % from best/total; some (Making Decisions) supply a
    // pre-blended pct and a custom note.
    var pct = data.pct != null
      ? data.pct
      : (data.attempted && data.total ? Math.round((data.best / data.total) * 100) : 0);
    var state, right, note;
    if (!data.attempted) {
      state = "todo";
      right = '<span class="progress-quiz-state">Not tried</span>';
      note = data.note || "No test taken yet";
    } else {
      var perfect = pct === 100;
      state = perfect ? "perfect" : "done";
      right =
        '<span class="progress-quiz-score">' + pct + '%</span>' +
        '<span class="progress-quiz-state ' + state + '">' + (perfect ? "Perfect!" : "Done") + '</span>';
      note = data.note != null
        ? data.note
        : "Best " + data.best + "/" + data.total + (data.attempts > 1 ? " · " + data.attempts + " tries" : "");
    }
    return (
      '<a class="progress-quiz ' + state + '" href="' + m.href + '">' +
        '<div class="progress-quiz-top">' +
          '<span class="progress-quiz-label">' + escapeHtml(m.label) + '</span>' +
          '<span class="progress-quiz-right">' + right + '</span>' +
        '</div>' +
        '<div class="progress-bar"><span style="width:' + pct + '%"></span></div>' +
        '<p class="progress-quiz-note">' + escapeHtml(note) + '</p>' +
      '</a>'
    );
  }

  // One assignment_progress row per assignment holds the state plus the
  // submitted_at flag: submitted_at set = handed in, row with no flag = in
  // progress, no row = not started.
  async function loadSubmissions(student) {
    var byKey = {};
    if (window.ITBasics.isOnline()) {
      var sb = window.ITBasics.client();
      var res = await sb.from("assignment_progress")
        .select("*")
        .eq("student_code", student.code);
      if (!res.error && res.data) {
        res.data.forEach(function (r) { byKey[r.assignment] = r; });
      }
    }
    return byKey;
  }

  function assignmentCard(a, sub) {
    var state, right, note, pct;
    var submitted = sub && sub.submitted_at;
    if (submitted) {
      state = "perfect";
      right = '<span class="progress-quiz-state perfect">Submitted</span>';
      var track = sub.state && sub.state.track;
      var date = new Date(sub.submitted_at);
      note = (TRACK_NAMES[track] || "Submitted") + (isNaN(date) ? "" : " · handed in " + date.toLocaleDateString("en-AU", { day: "numeric", month: "short" }));
      pct = 100;
    } else if (sub) {
      state = "partial";
      right = '<span class="progress-quiz-state">In progress</span>';
      note = "Started but not handed in yet. Tap to keep going.";
      pct = 50;
    } else {
      state = "todo";
      right = '<span class="progress-quiz-state">Not started</span>';
      note = "Nothing here yet. Tap to start.";
      pct = 0;
    }
    return (
      '<a class="progress-quiz ' + state + '" href="' + a.href + '">' +
        '<div class="progress-quiz-top">' +
          '<span class="progress-quiz-label">' + escapeHtml(a.label) + '</span>' +
          '<span class="progress-quiz-right">' + right + '</span>' +
        '</div>' +
        '<div class="progress-bar"><span style="width:' + pct + '%"></span></div>' +
        '<p class="progress-quiz-note">' + escapeHtml(note) + '</p>' +
      '</a>'
    );
  }

  function render(student, summary) {
    el("progress-greeting").textContent = "Hey " + (student.first_name || student.code) + "!";

    // Anything they have actually sat comes first, retired lessons included:
    // a score they earned is still theirs. Everything untouched drops into a
    // shut drawer, so the page reads as what you have done rather than a wall
    // of "Not tried".
    var tried = MODULES.filter(function (m) { return summary.modules[m.key].attempted; });
    var todo  = CURRENT.filter(function (m) { return !summary.modules[m.key].attempted; });

    var html = tried.map(function (m) { return moduleCard(m, summary.modules[m.key]); }).join("");
    if (todo.length) {
      html +=
        '<details class="progress-todo">' +
          '<summary>' +
            '<svg class="progress-todo-chev" viewBox="0 0 12 8" aria-hidden="true">' +
              '<path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" ' +
                    'stroke-linecap="round" stroke-linejoin="round"/></svg>' +
            (tried.length ? "Not started yet" : "Modules to try") +
            '<span class="progress-todo-count">' + todo.length + '</span>' +
          '</summary>' +
          '<div class="progress-todo-body">' +
            todo.map(function (m) { return moduleCard(m, summary.modules[m.key]); }).join("") +
          '</div>' +
        '</details>';
    }
    el("progress-quizzes").innerHTML = html;

    el("progress-livecoding").textContent = summary.livecoding;
    el("progress-freeplay").textContent = summary.freeplay;

    // Counted against the modules actually set, so the retired three cannot
    // make the total unreachable.
    var done = CURRENT.filter(function (m) { return summary.modules[m.key].attempted; }).length;
    el("progress-done-count").textContent = done;
    el("progress-total-count").textContent = CURRENT.length;
    var mCount = el("progress-done-count").parentNode;
    if (mCount) mCount.classList.toggle("is-done", done === CURRENT.length && done > 0);

    var msg;
    if (done === 0 && tried.length) {
      // Everything they have sat is a retired lesson, so "nothing taken yet"
      // would be calling their own score above a lie.
      msg = "Nothing from this term's modules yet. Open one and try its test at the bottom!";
    } else if (done === 0) {
      msg = "You haven't taken a module test yet. Open a module and try its test at the bottom!";
    } else if (done === CURRENT.length) {
      msg = "All " + CURRENT.length + " module tests done. Legend! Now chase those 100%s.";
    } else {
      msg = done + " of " + CURRENT.length + " module tests done. Keep going!";
    }
    el("progress-summary").textContent = msg;
  }

  async function boot() {
    var student = window.ITBasics && window.ITBasics.getSession();
    if (!student) { location.replace("/"); return; }

    var status = el("progress-status");
    var result = await loadAttempts(student);
    if (result.error) {
      status.textContent = "Couldn't load your progress. " + result.error;
      return;
    }
    var written = {};
    var withAnswers = MODULES.filter(function (m) { return m.answers; });
    for (var w = 0; w < withAnswers.length; w++) {
      try { written[withAnswers[w].key] = await window.ITBasics.loadProgress(withAnswers[w].answers.name); } catch (e) { /* fine */ }
    }
    render(student, summarise(result.rows, written));

    var subs = await loadSubmissions(student);
    var assignBox = el("progress-assignments");
    if (assignBox) {
      // Same rule as the modules: what they have touched comes first, the
      // rest folds away. A row of "Not started" is not progress.
      var started = ASSIGNMENTS.filter(function (a) { return subs[a.key]; });
      var untouched = ASSIGNMENTS.filter(function (a) { return !subs[a.key]; });
      var out = started.map(function (a) { return assignmentCard(a, subs[a.key]); }).join("");
      if (untouched.length) {
        out +=
          '<details class="progress-todo">' +
            '<summary>' +
              '<svg class="progress-todo-chev" viewBox="0 0 12 8" aria-hidden="true">' +
                '<path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" ' +
                      'stroke-linecap="round" stroke-linejoin="round"/></svg>' +
              (started.length ? "Not started yet" : "Assignments to try") +
              '<span class="progress-todo-count">' + untouched.length + '</span>' +
            '</summary>' +
            '<div class="progress-todo-body">' +
              untouched.map(function (a) { return assignmentCard(a, null); }).join("") +
            '</div>' +
          '</details>';
      }
      assignBox.innerHTML = out;

      var aCount = el("assign-count");
      var aSum = el("assign-summary");
      if (aCount) {
        aCount.textContent = started.length + "/" + ASSIGNMENTS.length;
        aCount.classList.toggle("is-done",
          started.length === ASSIGNMENTS.length && started.length > 0);
      }
      if (aSum) {
        aSum.textContent = started.length === 0
          ? "Nothing started yet. Pick one and have a go!"
          : started.length === ASSIGNMENTS.length
            ? "Every assignment started. Nice."
            : started.length + " of " + ASSIGNMENTS.length + " started.";
      }
    }
    status.textContent = "";
    el("progress-content").hidden = false;
    renderTeacherLink(student);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else { boot(); }

  // Sign-out from the auth bar drops you back to the login screen.
  window.addEventListener("itbasics:auth", function (e) {
    if (!e.detail || !e.detail.student) { location.replace("/"); return; }
    boot();
  });
})();

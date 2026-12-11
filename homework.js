/*
 * "Your homework" panel on the signed-in home page. Fetches the homework
 * rows for the student's class (plus 'ALL'), works out their status on each
 * item from their own attempts/submissions/progress, and renders a checklist
 * with links. Shows nothing at all when no homework is set or offline.
 */
(function () {
  "use strict";

  function el(id) { return document.getElementById(id); }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  async function loadStudentData(sb, student, items) {
    var data = { attempts: [], assignments: {}, answers: {} };
    var quizNames = window.HWStatus.neededQuizNames(items);
    if (quizNames.length) {
      var ares = await sb.from("quiz_attempts")
        .select("quiz_name, score, total, answers")
        .eq("student_code", student.code)
        .in("quiz_name", quizNames);
      if (!ares.error) data.attempts = ares.data || [];
    }
    var hasAssignments = items.some(function (i) { return i.type === "assignment"; });
    if (hasAssignments) {
      var pres = await sb.from("assignment_progress")
        .select("*").eq("student_code", student.code);
      if (!pres.error) (pres.data || []).forEach(function (r) {
        data.assignments[r.assignment] = { submitted: Boolean(r.submitted_at) };
      });
    }
    var answerNames = window.HWStatus.neededAnswerNames(items);
    for (var i = 0; i < answerNames.length; i++) {
      var qres = await sb.from("quiz_progress")
        .select("answers").eq("student_code", student.code).eq("quiz_name", answerNames[i]).maybeSingle();
      if (!qres.error && qres.data) data.answers[answerNames[i]] = qres.data.answers || {};
    }
    return data;
  }

  function dueLabel(iso) {
    if (!iso) return "";
    // Whole calendar days between today and the due date (both at midnight),
    // so homework due today says "due TODAY" all day, not "due tomorrow".
    var d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return "";
    var now = new Date(); now.setHours(0, 0, 0, 0);
    var days = Math.round((d - now) / 86400000);
    var when = d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
    if (days < 0) return "was due " + when;
    if (days === 0) return "due TODAY";
    if (days === 1) return "due tomorrow";
    return "due " + when;
  }

  // A set left untitled is called "Homework: 11 Dec" (the day it was set,
  // teacher.js). On that same day it reads "Homework: Today"; after that the
  // date says when it was given. A title the teacher typed is left alone.
  function setTitle(hw) {
    var t = String(hw.title || "");
    if (!/^Homework: \d{1,2} [A-Za-z]{3,4}\.?$/.test(t) || !hw.created_at) return t;
    var made = new Date(hw.created_at), now = new Date();
    var same = made.getFullYear() === now.getFullYear() && made.getMonth() === now.getMonth() && made.getDate() === now.getDate();
    return same ? "Homework: Today" : t;
  }

  var STATUS = {
    done:    { cls: "done",    text: "Done ✓" },
    started: { cls: "started", text: "Started" },
    todo:    { cls: "todo",    text: "Not started" }
  };

  // Signing in happens without a page load, so every early return has to
  // leave the panel hidden and empty: otherwise a signed-out (or signed-in
  // as someone else) view would linger until a refresh.
  // ---- the hero takeover -------------------------------------------------
  // Unfinished homework replaces the "Hey Sara, let's code." greeting, so it
  // is the first thing a student sees. "Hide for now" puts the greeting back
  // for the rest of the day, with a small pill to bring it back; a new set
  // from the teacher shows straight away even if they hid the old one.
  var HIDE_KEY = "itbasics-hw-hidden";
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }
  function hiddenIds() {
    try {
      var h = JSON.parse(localStorage.getItem(HIDE_KEY));
      return h && h.day === today() && Array.isArray(h.ids) ? h.ids : [];
    } catch (e) { return []; }
  }
  function setHidden(ids) {
    try {
      if (ids) localStorage.setItem(HIDE_KEY, JSON.stringify({ day: today(), ids: ids }));
      else localStorage.removeItem(HIDE_KEY);
    } catch (e) {}
  }

  // The hero's set as a checklist card (its due date and the overall count
  // are in the eyebrow above).
  function heroSetHtml(set) {
    return '<div class="hw-set hero-hw-set">' +
      '<div class="hw-set-head"><strong>' + escapeHtml(setTitle(set.hw)) + "</strong></div>" +
      '<ul class="hw-list">' + set.items.map(function (x) {
        var st = STATUS[x.status];
        return '<li class="hw-item"><a href="' + escapeHtml(window.HWStatus.itemHref(x.item)) + '">' +
          escapeHtml(window.HWStatus.itemLabel(x.item)) + '</a><span class="hw-chip ' + st.cls + '">' + st.text + "</span></li>";
      }).join("") + "</ul>" +
    "</div>";
  }

  // Back to the plain greeting, with an optional pill above it. The full
  // "Your homework" list below comes back too (the takeover hides it),
  // unless the homework was only hidden for now: then the "!" is all of it.
  function plainHero(pillHtml, keepListHidden) {
    var copy = document.querySelector(".hero-copy:not(.hero-hw)");
    var hw = el("hero-hw");
    if (hw) { hw.hidden = true; hw.innerHTML = ""; }
    if (copy) copy.hidden = false;
    var panel = el("homework-panel");
    if (panel && panel.innerHTML) panel.hidden = !!keepListHidden;
    var old = el("hero-hw-pill");
    if (old) old.remove();
    if (copy && pillHtml) copy.insertAdjacentHTML("afterbegin", pillHtml);
  }

  // sets: [{ hw, items: [{ item, status }], done, total, due }] for this student.
  function paintHero(student, sets) {
    var hw = el("hero-hw");
    var copy = document.querySelector(".hero-copy:not(.hero-hw)");
    if (!hw || !copy) return;
    var open = sets.filter(function (s) { return s.done < s.total; });
    if (!open.length) {
      // All done: no takeover and no "!", just a green pill. The finished
      // list stays folded away until the pill is clicked.
      if (!sets.length) { plainHero(""); return; }
      plainHero('<button type="button" class="hero-hw-pill done" id="hero-hw-pill" aria-expanded="false" aria-controls="homework-panel">Homework done ✓</button>', true);
      var pill = el("hero-hw-pill"), list = el("homework-panel");
      pill.addEventListener("click", function () {
        var opening = list.hidden;
        list.hidden = !opening;
        pill.setAttribute("aria-expanded", String(opening));
        if (opening) list.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      return;
    }
    // sets arrive newest first, so this is the most recently set unfinished one.
    var focus = open[0];
    // Done out of everything assigned, across every set: "0/3 done".
    var allDone = 0, allTotal = 0;
    sets.forEach(function (s) { allDone += s.done; allTotal += s.total; });
    var ids = open.map(function (s) { return s.hw.id; });
    var hidden = hiddenIds();
    if (ids.every(function (id) { return hidden.indexOf(id) !== -1; })) {
      plainHero('<button type="button" class="hero-hw-pill bang-only" id="hero-hw-pill" title="Show your homework" ' +
        'aria-label="Show your homework (' + allDone + " of " + allTotal + ' done)"><span class="hw-bang" aria-hidden="true">!</span></button>', true);
      el("hero-hw-pill").addEventListener("click", function () { setHidden(null); paintHero(student, sets); });
      return;
    }

    var next = focus.items.filter(function (x) { return x.status !== "done"; })[0];
    var nextLabel = window.HWStatus.itemLabel(next.item).replace(/\s*\([^)]*\)$/, "");   // "AI Tools (module)" -> "AI Tools"
    var due = focus.due;
    var urgent = due && (due.indexOf("was due") === 0 || due === "due TODAY");
    var name = (student.first_name || "").trim() || "there";
    hw.innerHTML =
      '<p class="eyebrow' + (urgent ? " hw-eyebrow-urgent" : "") + '">Homework · ' + allDone + "/" + allTotal + " done" + (due ? " · " + escapeHtml(due) : "") + "</p>" +
      "<h1>Hey " + escapeHtml(name) + ", homework first.</h1>" +
      heroSetHtml(focus) +
      '<div class="hero-ctas">' +
        '<a class="btn btn-primary" href="' + escapeHtml(window.HWStatus.itemHref(next.item)) + '">' +
          (next.status === "started" ? "Keep going: " : "Start: ") + escapeHtml(nextLabel) + "</a>" +
        '<button type="button" class="btn btn-ghost" id="hero-hw-hide">Hide for now</button>' +
        (sets.length > 1 ? '<button type="button" class="hero-hw-more" id="hero-hw-more" aria-expanded="false" aria-controls="homework-panel">+' + (sets.length - 1) + " more</button>" : "") +
      "</div>";
    var oldPill = el("hero-hw-pill");
    if (oldPill) oldPill.remove();
    copy.hidden = true;
    hw.hidden = false;
    // While the hero shows homework, the full "Your homework" list below stays
    // hidden: "+N more" (the other sets) opens it and scrolls down to it.
    var panel = el("homework-panel");
    if (panel) panel.hidden = true;
    el("hero-hw-hide").addEventListener("click", function () { setHidden(ids); paintHero(student, sets); });
    var more = el("hero-hw-more");
    if (more && panel) more.addEventListener("click", function () {
      var opening = panel.hidden;
      panel.hidden = !opening;
      more.setAttribute("aria-expanded", String(opening));
      more.textContent = opening ? "Show less" : "+" + (sets.length - 1) + " more";
      if (opening) panel.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function clearPanel(host) {
    plainHero("");
    if (!host) return;
    host.innerHTML = "";
    host.hidden = true;
  }

  async function boot(run) {
    var host = el("homework-panel");
    if (!host || !window.ITBasics || !window.HWStatus) return;
    var student = window.ITBasics.getSession();
    if (!student || !window.ITBasics.isOnline()) { clearPanel(host); return; }
    var sb = window.ITBasics.client();

    var res = await sb.from("homework")
      .select("id, class, title, items, due_date, created_at")
      .in("class", [student.class || "", "ALL"])
      .order("created_at", { ascending: false });
    if (res.error || !res.data || !res.data.length) { clearPanel(host); return; }

    // Status is computed once from the union of all items across sets.
    var allItems = [];
    res.data.forEach(function (hw) { allItems = allItems.concat(hw.items || []); });
    var data;
    try { data = await loadStudentData(sb, student, allItems); }
    catch (e) { clearPanel(host); return; }

    var html = "";
    var heroSets = [];
    res.data.forEach(function (hw) {
      var items = hw.items || [];
      var doneCount = 0;
      var heroItems = [];
      var rows = items.map(function (item) {
        var status = window.HWStatus.itemStatus(item, data);
        heroItems.push({ item: item, status: status });
        if (status === "done") doneCount++;
        var s = STATUS[status];
        return '<li class="hw-item">' +
          '<a href="' + escapeHtml(window.HWStatus.itemHref(item)) + '">' +
            escapeHtml(window.HWStatus.itemLabel(item)) + '</a>' +
          '<span class="hw-chip ' + s.cls + '">' + s.text + '</span>' +
        '</li>';
      }).join("");
      var due = dueLabel(hw.due_date);
      var allDone = doneCount === items.length && items.length > 0;
      if (items.length) heroSets.push({ hw: hw, items: heroItems, done: doneCount, total: items.length, due: due });
      html +=
        '<div class="hw-set' + (allDone ? " all-done" : "") + '">' +
          '<div class="hw-set-head">' +
            '<strong>' + escapeHtml(setTitle(hw)) + '</strong>' +
            '<span class="hw-set-meta">' + doneCount + '/' + items.length + ' done' +
              (due ? ' · <span class="hw-due' + (due.indexOf("was due") === 0 || due === "due TODAY" ? " urgent" : "") + '">' + escapeHtml(due) + '</span>' : '') +
            '</span>' +
          '</div>' +
          '<ul class="hw-list">' + rows + '</ul>' +
        '</div>';
    });

    if (run !== latestRun) return;   // a newer sign-in overtook this one
    host.innerHTML = '<h2>Your homework</h2>' + html;
    host.hidden = false;
    paintHero(student, heroSets);
  }

  // Every boot gets a ticket; only the newest one is allowed to paint, so a
  // slow fetch from a previous session can never overwrite a newer render.
  var latestRun = 0;
  function refresh() {
    latestRun = latestRun + 1;
    var run = latestRun;
    return boot(run);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", refresh);
  } else { refresh(); }

  // Signing in and out happens without a page load, so re-render on the
  // auth event: homework appears immediately instead of after a refresh.
  window.addEventListener("itbasics:auth", refresh);
})();

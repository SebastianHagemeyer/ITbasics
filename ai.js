/* ai.js: the two activities on /topics/ai/.
 *
 *   #ai-predict  Be the language model: pick the next word from a few
 *                options, each with how likely it is, or let the "model"
 *                pick the most likely or a weighted-random one.
 *   #ai-chat     Fact-check a chatbot answer: tap the wrong fact and the
 *                made-up source, then Check.
 *
 * The privacy sorter reuses the device sorter in systems.js, and the knowledge
 * checks come from there too. Nothing here is saved: the graded parts are the
 * module test and the written answers.
 */
(function () {
  "use strict";

  // ---- next-word predictor -------------------------------------------------
  // Each key is the last word picked; its options are what can follow, with
  // how likely the model rates them (out of 100). They don't add up to 100:
  // the rest is every other word in the language.
  var START = "After school, I like to";
  var NEXT = {
    start:    [["play", 38], ["watch", 27], ["eat", 19], ["juggle", 2]],
    play:     [["games", 46], ["football", 31], ["outside", 15], ["the trumpet", 3]],
    watch:    [["YouTube", 44], ["TV", 33], ["movies", 18], ["the clouds", 2]],
    eat:      [["snacks", 41], ["pizza", 29], ["toast", 17], ["cake", 8]],
    juggle:   [["oranges", 35], ["balls", 30], ["socks", 9], ["chainsaws", 1]],
    ending:   [["with my friends.", 42], ["at home.", 31], ["all afternoon.", 14], ["underwater.", 1]]
  };

  function initPredict() {
    var root = document.getElementById("ai-predict");
    if (!root) return;
    var textEl = root.querySelector(".ai-predict-text");
    var optsEl = root.querySelector(".ai-predict-opts");
    var note = root.querySelector(".ai-predict-note");
    var autoBtns = root.querySelectorAll("[data-act=likely], [data-act=random]");
    var words, stage;

    function options() {
      if (stage === 0) return NEXT.start;
      if (stage === 1) return NEXT[words[0]] || NEXT.ending;
      if (stage === 2) return NEXT.ending;
      return [];
    }

    function render() {
      textEl.innerHTML = "";
      var base = document.createElement("span");
      base.textContent = START;
      textEl.appendChild(base);
      words.forEach(function (w) {
        var s = document.createElement("span");
        s.className = "ai-predict-word";
        s.textContent = " " + w;
        textEl.appendChild(s);
      });
      var opts = options();
      if (opts.length) {
        var cur = document.createElement("span");
        cur.className = "ai-predict-cursor";
        cur.setAttribute("aria-hidden", "true");
        textEl.appendChild(cur);
      }
      optsEl.innerHTML = "";
      opts.forEach(function (o) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "ai-predict-opt";
        b.setAttribute("aria-label", o[0] + ", " + o[1] + " percent likely");
        b.innerHTML = '<span class="ai-predict-label"></span><span class="ai-predict-bar"><span></span></span><span class="ai-predict-pct"></span>';
        b.querySelector(".ai-predict-label").textContent = o[0];
        b.querySelector(".ai-predict-bar span").style.width = o[1] + "%";
        b.querySelector(".ai-predict-pct").textContent = o[1] + "%";
        b.addEventListener("click", function () { choose(o); });
        optsEl.appendChild(b);
      });
      Array.prototype.forEach.call(autoBtns, function (b) { b.disabled = !opts.length; });
      if (!opts.length) finish();
    }

    function finish() {
      var odd = words.some(function (w) {
        return ["juggle", "the trumpet", "the clouds", "socks", "chainsaws", "underwater."].indexOf(w) !== -1;
      });
      note.hidden = false;
      note.textContent = odd
        ? "You picked some unlikely words, so the sentence got strange. A real model sometimes takes an unlikely path too, and then it keeps going just as confidently. That's one way hallucinations start."
        : "A perfectly normal sentence, built one likely word at a time. The model never checked whether it's true about you: it only knew these words often go together.";
    }

    function choose(o) {
      words.push(o[0]);
      stage++;
      render();
    }

    function pickRandom(opts) {
      var total = opts.reduce(function (t, o) { return t + o[1]; }, 0);
      var r = Math.random() * total;
      for (var i = 0; i < opts.length; i++) { r -= opts[i][1]; if (r < 0) return opts[i]; }
      return opts[opts.length - 1];
    }

    function reset() {
      words = []; stage = 0; note.hidden = true; render();
    }

    root.querySelector("[data-act=likely]").addEventListener("click", function () {
      var opts = options();
      if (opts.length) choose(opts[0]);
    });
    root.querySelector("[data-act=random]").addEventListener("click", function () {
      var opts = options();
      if (opts.length) choose(pickRandom(opts));
    });
    root.querySelector("[data-act=reset]").addEventListener("click", reset);
    reset();
  }

  // ---- fact-check the chatbot ----------------------------------------------
  function initChat() {
    var root = document.getElementById("ai-chat");
    if (!root) return;
    var claims = root.querySelectorAll(".ai-claim");
    var fb = root.querySelector(".bx-fb");
    var checked = false;

    function clearMarks() {
      Array.prototype.forEach.call(claims, function (c) {
        c.classList.remove("right", "missed", "wrongflag");
        var why = c.parentNode.querySelector(".ai-claim-why");
        if (why) why.parentNode.removeChild(why);
      });
    }

    Array.prototype.forEach.call(claims, function (c) {
      c.setAttribute("aria-pressed", "false");
      c.addEventListener("click", function () {
        if (checked) { clearMarks(); checked = false; fb.hidden = true; }
        var on = !c.classList.contains("flagged");
        c.classList.toggle("flagged", on);
        c.setAttribute("aria-pressed", on ? "true" : "false");
      });
    });

    root.querySelector("[data-act=check]").addEventListener("click", function () {
      clearMarks();
      var caught = 0, falseAlarms = 0, bad = 0;
      Array.prototype.forEach.call(claims, function (c) {
        var isBad = c.getAttribute("data-bad") === "1";
        var flagged = c.classList.contains("flagged");
        if (isBad) bad++;
        if (isBad && flagged) { caught++; c.classList.add("right"); }
        else if (isBad) c.classList.add("missed");
        else if (flagged) { falseAlarms++; c.classList.add("wrongflag"); }
        if (isBad || flagged) {
          var why = document.createElement("span");
          why.className = "ai-claim-why";
          why.textContent = c.getAttribute("data-why");
          c.insertAdjacentElement("afterend", why);
        }
      });
      checked = true;
      fb.hidden = false;
      var all = caught === bad && !falseAlarms;
      fb.className = "bx-fb " + (all ? "ok" : "no");
      fb.textContent = all
        ? "Caught both. The answer was friendly, confident and 60% true, which is exactly why the wrong 40% is easy to miss."
        : caught === bad
          ? "You caught both problems, but you also flagged something true. Checking is never wrong, but read why it's fine."
          : "You found " + caught + " of " + bad + ". Read the notes, then try again: look for exact-sounding numbers and sources you couldn't find.";
    });

    root.querySelector("[data-act=reset]").addEventListener("click", function () {
      clearMarks();
      Array.prototype.forEach.call(claims, function (c) {
        c.classList.remove("flagged"); c.setAttribute("aria-pressed", "false");
      });
      checked = false; fb.hidden = true;
    });
  }

  function boot() { initPredict(); initChat(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/* dragsort.js: reusable sort-into-bins activity.
 *
 * Markup (any number per page):
 *   <div class="ds-sorter">
 *     <div class="ds-tray">
 *       <button type="button" class="ds-chip" data-cat="input">Keyboard</button> ...
 *     </div>
 *     <div class="ds-bins">            (add ds-bins-2 for two bins)
 *       <div class="ds-bin" data-cat="input"><h4>Input</h4><div class="ds-drop"></div></div> ...
 *     </div>
 *     <div class="ds-actions">
 *       <button type="button" class="btn btn-primary ds-check">Check</button>
 *       <button type="button" class="btn btn-ghost ds-reset">Reset</button>
 *       <span class="ds-result" aria-live="polite"></span>
 *     </div>
 *   </div>
 *
 * Three ways to move a chip, all at once:
 *   drag    press a chip and drag it onto a bin (mouse, touch or pen). Uses
 *           pointer events, not the HTML drag-and-drop API, which does nothing
 *           on touchscreens.
 *   tap     tap a chip, then tap a bin (or the tray to send it back).
 *   keys    Tab to a chip, Enter to pick it up, Tab to a bin, Enter to drop.
 * Check marks each chip right or wrong; Reset puts everything back.
 */
(function () {
  "use strict";

  var THRESHOLD = 6; // px a press must travel before it counts as a drag

  function initSorter(sorter) {
    var tray = sorter.querySelector(".ds-tray");
    var result = sorter.querySelector(".ds-result");
    var bins = Array.prototype.slice.call(sorter.querySelectorAll(".ds-bin"));
    var selected = null;
    var justDragged = false;

    function dropZoneOf(target) { return target === tray ? tray : target.querySelector(".ds-drop"); }

    function select(chip) {
      if (selected) selected.classList.remove("selected");
      selected = chip === selected ? null : chip;
      if (selected) selected.classList.add("selected");
      sorter.classList.toggle("ds-holding", Boolean(selected));
    }

    function place(chip, target) {
      dropZoneOf(target).appendChild(chip);
      chip.classList.remove("selected", "correct", "wrong");
      if (selected === chip) selected = null;
      sorter.classList.toggle("ds-holding", Boolean(selected));
      clearResult();
    }

    function clearResult() {
      if (!result || !result.textContent) return;
      sorter.querySelectorAll(".ds-chip").forEach(function (c) { c.classList.remove("correct", "wrong"); });
      result.textContent = "";
      result.className = "ds-result";
    }

    // ---- tap and keyboard ---------------------------------------------------
    sorter.querySelectorAll(".ds-chip").forEach(function (chip) {
      chip.addEventListener("click", function (e) {
        e.stopPropagation();
        if (justDragged) { justDragged = false; return; }
        select(chip);
      });
    });

    bins.concat([tray]).forEach(function (target) {
      if (target !== tray) {
        target.setAttribute("tabindex", "0");
        target.setAttribute("role", "button");
        var h = target.querySelector("h4");
        target.setAttribute("aria-label", "Put the chosen item in " + (h ? h.textContent : "this bin"));
      }
      target.addEventListener("click", function () { if (selected) place(selected, target); });
      target.addEventListener("keydown", function (e) {
        if ((e.key === "Enter" || e.key === " ") && e.target === target && selected) {
          e.preventDefault();
          place(selected, target);
        }
      });
    });

    // ---- drag ---------------------------------------------------------------
    var drag = null; // { chip, ghost, startX, startY, dx, dy, over, id, moved }

    function targetAt(x, y) {
      var el = document.elementFromPoint(x, y);
      if (!el || !sorter.contains(el)) return null;
      var bin = el.closest(".ds-bin");
      if (bin && sorter.contains(bin)) return bin;
      var t = el.closest(".ds-tray");
      return t === tray ? tray : null;
    }

    function setOver(t) {
      if (drag.over === t) return;
      if (drag.over) drag.over.classList.remove("ds-over");
      drag.over = t;
      if (t) t.classList.add("ds-over");
    }

    function startDrag(e) {
      var chip = drag.chip;
      var r = chip.getBoundingClientRect();
      drag.dx = drag.startX - r.left;
      drag.dy = drag.startY - r.top;
      var ghost = chip.cloneNode(true);
      ghost.classList.remove("selected", "correct", "wrong");
      ghost.classList.add("ds-ghost");
      ghost.setAttribute("aria-hidden", "true");
      ghost.style.width = r.width + "px";
      ghost.style.height = r.height + "px";
      document.body.appendChild(ghost);
      drag.ghost = ghost;
      drag.moved = true;
      chip.classList.add("ds-dragging");
      sorter.classList.add("ds-holding");
      if (selected && selected !== chip) select(selected); // drop any tap selection
      moveGhost(e);
    }

    function moveGhost(e) {
      drag.ghost.style.transform = "translate(" + (e.clientX - drag.dx) + "px," + (e.clientY - drag.dy) + "px)";
      setOver(targetAt(e.clientX, e.clientY));
    }

    function endDrag(dropIt) {
      if (!drag) return;
      var d = drag;
      drag = null;
      if (!d.moved) return; // a plain tap: the click handler deals with it
      justDragged = true;
      setTimeout(function () { justDragged = false; }, 0);
      if (d.over) d.over.classList.remove("ds-over");
      if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
      d.chip.classList.remove("ds-dragging");
      if (dropIt && d.over) place(d.chip, d.over);
      else sorter.classList.toggle("ds-holding", Boolean(selected));
    }

    sorter.querySelectorAll(".ds-chip").forEach(function (chip) {
      chip.addEventListener("pointerdown", function (e) {
        if (e.button !== 0 || drag) return;
        drag = { chip: chip, startX: e.clientX, startY: e.clientY, over: null, id: e.pointerId, moved: false };
        try { chip.setPointerCapture(e.pointerId); } catch (err) { /* old browser: fine */ }
      });
      chip.addEventListener("pointermove", function (e) {
        if (!drag || drag.chip !== chip || e.pointerId !== drag.id) return;
        if (!drag.moved) {
          if (Math.abs(e.clientX - drag.startX) < THRESHOLD && Math.abs(e.clientY - drag.startY) < THRESHOLD) return;
          startDrag(e);
        }
        e.preventDefault();
        moveGhost(e);
      });
      chip.addEventListener("pointerup", function (e) {
        if (drag && drag.chip === chip && e.pointerId === drag.id) endDrag(true);
      });
      chip.addEventListener("pointercancel", function () { endDrag(false); });
      chip.addEventListener("lostpointercapture", function () { if (drag && drag.chip === chip) endDrag(true); });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && drag) endDrag(false);
    });

    // ---- check and reset ----------------------------------------------------
    var check = sorter.querySelector(".ds-check");
    if (check) check.addEventListener("click", function () {
      var chips = sorter.querySelectorAll(".ds-chip");
      var correct = 0, sorted = 0, total = chips.length;
      chips.forEach(function (chip) {
        chip.classList.remove("correct", "wrong");
        var bin = chip.closest(".ds-bin");
        if (!bin) return;
        sorted++;
        if (bin.dataset.cat === chip.dataset.cat) { chip.classList.add("correct"); correct++; }
        else chip.classList.add("wrong");
      });
      result.className = "ds-result" + (correct === total ? " all" : "");
      result.textContent = correct + " / " + total + " sorted correctly" +
        (sorted < total ? " (" + (total - sorted) + " still in the tray)" : "");
    });

    var reset = sorter.querySelector(".ds-reset");
    if (reset) reset.addEventListener("click", function () {
      sorter.querySelectorAll(".ds-chip").forEach(function (chip) {
        chip.classList.remove("correct", "wrong", "selected");
        tray.appendChild(chip);
      });
      selected = null;
      sorter.classList.remove("ds-holding");
      result.textContent = "";
      result.className = "ds-result";
    });
  }

  function boot() {
    document.querySelectorAll(".ds-sorter").forEach(function (s) {
      if (s.dataset.dsReady) return;
      s.dataset.dsReady = "1";
      initSorter(s);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

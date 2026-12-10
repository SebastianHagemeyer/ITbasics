#!/usr/bin/env node
/* Builds the H3 background art: one left and one right SVG per topic, into
 * this folder (h3test/deco/<topic>-left.svg, <topic>-right.svg).
 *
 *   node h3test/deco/build-deco.js
 *
 * h3.css uses the SVGs as MASKS, so only shapes and opacity matter: the colour
 * comes from the --deco token there, which follows light and dark. Each side
 * is drawn in a 420 x 1000 box; the viewBox starts at y = -110 to leave room
 * for the masthead. Left art hugs the left edge (x 30 to 380), right art hugs
 * the right edge (x 40 to 390). h3.js picks the topic for a set or chapter
 * (see DECO in h3.js). home-left.svg and home-right.svg (the front page) are
 * hand-drawn and not made here.
 *
 * Text that is not plain ASCII uses characters every school device has; the
 * old number systems (Egyptian, Babylonian, Mayan) are drawn as shapes. */
"use strict";
const fs = require("fs");
const path = require("path");

const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -110 420 1110" width="420" height="1110">
  <!-- H3 background art. Made by build-deco.js: edit that, not this file. -->
  <defs>
    <style>
      .t  { font-family: Georgia, "Times New Roman", serif; }
      .i  { font-family: Georgia, "Times New Roman", serif; font-style: italic; }
      .m  { font-family: Consolas, "Courier New", monospace; }
      .dv { font-family: "Nirmala UI", "Noto Sans Devanagari", "Mangal", serif; }
      .ar { font-family: "Segoe UI", "Noto Naskh Arabic", "Arial", serif; }
      .cap { font-family: Georgia, serif; font-size: 13px; letter-spacing: 1px; }
      .ln { fill: none; stroke: #000; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      .thin { fill: none; stroke: #000; stroke-width: 1.2; }
      .dash { fill: none; stroke: #000; stroke-width: 1.5; stroke-dasharray: 6 5; }
      .fill { fill: #000; }
    </style>
    <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
      <path d="M0 0 L10 5 L0 10 z" fill="#000"/>
    </marker>
  </defs>
`;
const g = (opacity, body) => `  <g opacity="${opacity}">\n${body}\n  </g>\n`;
const T = (x, y, size, text, cls = "t", extra = "") => `    <text class="${cls}" x="${x}" y="${y}" font-size="${size}"${extra}>${text}</text>`;
const P = (d, cls = "ln", extra = "") => `    <path class="${cls}" d="${d}"${extra}/>`;
const C = (cx, cy, r, cls = "ln") => `    <circle class="${cls}" cx="${cx}" cy="${cy}" r="${r}"/>`;
const R = (x, y, w, h, cls = "thin", extra = "") => `    <rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"${extra}/>`;
const lines = (...a) => a.join("\n");

// A labelled row of digits in a box, split in two halves (like a numeral chart).
function numeralRow(x, y, a, b, cls, caption, rtlFix) {
  const fix = rtlFix ? ' direction="ltr" unicode-bidi="bidi-override"' : "";
  return lines(
    R(x, y, 300, 46, "thin", ' rx="3"'),
    P(`M${x + 150} ${y + 4} L${x + 150} ${y + 42}`, "thin"),
    T(x + 14, y + 34, 28, a, cls, fix),
    T(x + 162, y + 34, 28, b, cls, fix),
    T(x + 150, y + 64, 13, caption, "cap", ' text-anchor="middle"')
  );
}
const down = (x, y) => P(`M${x} ${y} L${x} ${y + 30}`, "ln", ' marker-end="url(#arr)"');

// Egyptian numerals drawn as shapes: stroke (1), heel bone (10), coil (100).
const eg1 = (x, y) => P(`M${x} ${y} v34`);
const eg10 = (x, y) => P(`M${x} ${y + 34} v-18 a12 12 0 0 1 24 0 v18`);
const eg100 = (x, y) => P(`M${x + 12} ${y + 34} v-14 a10 10 0 1 1 10 -10 a6 6 0 1 1 -6 -6`);
// Babylonian wedges: one (a nail) and ten (a corner).
const bab1 = (x, y) => lines(P(`M${x} ${y} l12 0 l-6 10 z`, "fill"), P(`M${x + 6} ${y + 8} v26`));
const bab10 = (x, y) => lines(P(`M${x + 14} ${y} l-14 10 l14 10`), P(`M${x + 14} ${y} v20`, "thin"));
// Mayan: dot (1), bar (5).
const dot = (x, y) => `    <circle class="fill" cx="${x}" cy="${y}" r="5"/>`;
const bar = (x, y) => R(x, y, 46, 9, "fill", ' rx="3"');

// Simple axes with an arrow on each.
const axes = (x0, y0, w, h) => lines(
  P(`M${x0 - w / 2} ${y0} L${x0 + w / 2} ${y0}`, "ln", ' marker-end="url(#arr)"'),
  P(`M${x0} ${y0 + h / 3} L${x0} ${y0 - h}`, "ln", ' marker-end="url(#arr)"')
);

const TOPICS = {
  // 1A: place value in ancient number systems
  ancient: {
    left: g(0.9, lines(
      T(30, 30, 15, "EGYPTIAN", "cap"),
      eg1(40, 50), T(34, 112, 18, "1"),
      eg10(80, 50), T(84, 112, 18, "10"),
      eg100(130, 50), T(132, 112, 18, "100"),
      T(30, 170, 15, "1 + 1 + 10 + 10 + 10 + 100 = 132", "cap"),
      eg100(30, 190), eg10(80, 190), eg10(112, 190), eg10(144, 190), eg1(184, 190), eg1(198, 190)
    )) + g(0.8, lines(
      T(30, 330, 15, "BABYLONIAN", "cap"),
      bab1(40, 350), T(36, 410, 18, "1"),
      bab10(90, 352), T(92, 410, 18, "10"),
      bab10(150, 352), bab10(172, 352), bab1(200, 350), bab1(216, 350), bab1(232, 350), T(152, 410, 18, "23")
    )) + g(0.75, lines(
      T(30, 500, 15, "MAYAN", "cap"),
      dot(44, 540), T(38, 580, 18, "1"),
      bar(80, 536), T(96, 580, 18, "5"),
      dot(164, 524), dot(180, 524), bar(150, 536), bar(150, 552), T(162, 600, 18, "12"),
      P("M240 548 q20 -22 40 0 q-20 22 -40 0 z"), T(250, 590, 18, "0")
    )) + g(0.7, lines(
      T(30, 720, 15, "ROMAN", "cap"),
      T(30, 770, 34, "MCMLXXXIV"),
      T(30, 810, 22, "= 1000 + 900 + 80 + 4"),
      T(30, 900, 26, "I  V  X  L  C  D  M")
    )),
    right: g(0.85, lines(
      T(390, 40, 22, "No zero, no place value:", "i", ' text-anchor="end"'),
      T(390, 72, 22, "every symbol has one value", "i", ' text-anchor="end"'),
      R(150, 120, 240, 150, "thin", ' rx="4"'),
      eg100(170, 150), eg100(200, 150), eg10(240, 150), eg1(280, 150), eg1(294, 150), eg1(308, 150),
      T(270, 240, 24, "= 213", "t", ' text-anchor="middle"')
    )) + g(0.75, lines(
      T(390, 400, 15, "BASE 60 (BABYLON)", "cap", ' text-anchor="end"'),
      T(390, 440, 26, "60 seconds, 60 minutes", "t", ' text-anchor="end"'),
      C(300, 560, 80), P("M300 560 L300 495 M300 560 L350 590"),
      P("M300 484 v10 M300 626 v10 M224 560 h10 M366 560 h10", "thin")
    )) + g(0.65, lines(
      T(390, 760, 15, "MAYAN BASE 20", "cap", ' text-anchor="end"'),
      bar(250, 790), bar(250, 806), bar(250, 822), dot(270, 778), dot(290, 778),
      T(390, 880, 24, "= 17", "t", ' text-anchor="end"')
    ))
  },

  // 1B: place value in Hindu-Arabic numbers
  digits: {
    left: g(0.95, lines(
      T(30, 26, 15, "WHERE OUR DIGITS CAME FROM", "cap"),
      R(105, 44, 150, 46, "thin", ' rx="3"'),
      P("M123 66 h26 M165 60 h26 M165 72 h26 M207 56 h26 M207 66 h26 M207 76 h26", "ln"),
      T(180, 108, 13, "BRAHMI: 1, 2, 3", "cap", ' text-anchor="middle"'),
      down(180, 116),
      numeralRow(30, 156, "१ २ ३ ४ ५", "६ ७ ८ ९ ०", "dv", "INDIAN", false),
      down(180, 228),
      numeralRow(30, 268, "١ ٢ ٣ ٤ ٥", "٦ ٧ ٨ ٩ ٠", "ar", "EAST ARABIC", true),
      down(180, 340),
      numeralRow(30, 380, "1 2 3 4 5", "6 7 8 9 0", "t", "TODAY", false)
    )) + g(0.75, lines(
      T(30, 560, 22, "The zero holds a place:", "i"),
      T(30, 610, 40, "405  ≠  45"),
      T(30, 700, 22, "Ten digits make every number", "i"),
      T(30, 760, 30, "0 1 2 3 4 5 6 7 8 9", "m")
    )),
    right: g(0.9, lines(
      T(390, 30, 15, "PLACE VALUE", "cap", ' text-anchor="end"'),
      R(110, 50, 280, 110, "thin"),
      P("M180 50 v110 M250 50 v110 M320 50 v110 M110 90 h280", "thin"),
      T(145, 78, 14, "Th", "cap", ' text-anchor="middle"'), T(215, 78, 14, "H", "cap", ' text-anchor="middle"'),
      T(285, 78, 14, "T", "cap", ' text-anchor="middle"'), T(355, 78, 14, "O", "cap", ' text-anchor="middle"'),
      T(145, 138, 34, "4", "t", ' text-anchor="middle"'), T(215, 138, 34, "7", "t", ' text-anchor="middle"'),
      T(285, 138, 34, "0", "t", ' text-anchor="middle"'), T(355, 138, 34, "3", "t", ' text-anchor="middle"')
    )) + g(0.8, lines(
      T(390, 240, 26, "4703 =", "t", ' text-anchor="end"'),
      T(390, 284, 22, "4 × 1000 + 7 × 100", "t", ' text-anchor="end"'),
      T(390, 320, 22, "+ 0 × 10 + 3 × 1", "t", ' text-anchor="end"')
    )) + g(0.7, lines(
      T(390, 440, 24, "× 10", "i", ' text-anchor="end"'),
      T(390, 490, 28, "1 → 10 → 100 → 1000", "t", ' text-anchor="end"'),
      T(390, 600, 26, "1 000 000", "m", ' text-anchor="end"'),
      T(390, 630, 13, "ONE MILLION", "cap", ' text-anchor="end"')
    )) + g(0.6, lines(
      T(390, 760, 22, "Al-Khwarizmi, about 825 CE", "i", ' text-anchor="end"'),
      T(390, 800, 22, "Fibonacci, 1202", "i", ' text-anchor="end"'),
      T(390, 880, 30, "2 0 2 6", "m", ' text-anchor="end"')
    ))
  },

  // The rest of Year 7 chapter 1: adding, subtracting, multiplying
  number: {
    left: g(0.9, lines(
      T(40, 40, 15, "COLUMN ADDITION", "cap"),
      T(70, 70, 15, "1   1", "t"),
      T(70, 110, 34, "  476", "m"), T(40, 150, 34, "+ 258", "m"),
      P("M40 166 h150"), T(70, 206, 34, "  734", "m")
    )) + g(0.8, lines(
      T(40, 320, 15, "TIMES TABLE", "cap"),
      R(40, 336, 250, 250, "thin"),
      P("M90 336 v250 M140 336 v250 M190 336 v250 M240 336 v250 M40 386 h250 M40 436 h250 M40 486 h250 M40 536 h250", "thin"),
      T(65, 370, 18, "×", "t", ' text-anchor="middle"'),
      T(115, 370, 18, "1", "t", ' text-anchor="middle"'), T(165, 370, 18, "2", "t", ' text-anchor="middle"'),
      T(215, 370, 18, "3", "t", ' text-anchor="middle"'), T(265, 370, 18, "4", "t", ' text-anchor="middle"'),
      T(65, 420, 18, "2", "t", ' text-anchor="middle"'), T(115, 420, 18, "2", "t", ' text-anchor="middle"'),
      T(165, 420, 18, "4", "t", ' text-anchor="middle"'), T(215, 420, 18, "6", "t", ' text-anchor="middle"'),
      T(265, 420, 18, "8", "t", ' text-anchor="middle"'),
      T(65, 470, 18, "3", "t", ' text-anchor="middle"'), T(115, 470, 18, "3", "t", ' text-anchor="middle"'),
      T(165, 470, 18, "6", "t", ' text-anchor="middle"'), T(215, 470, 18, "9", "t", ' text-anchor="middle"'),
      T(265, 470, 18, "12", "t", ' text-anchor="middle"')
    )) + g(0.7, lines(
      T(40, 700, 30, "25 × 4 = 100"),
      T(40, 760, 30, "36 + 99 = 36 + 100 − 1"),
      T(40, 860, 26, "a + b = b + a", "i")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "ABACUS", "cap", ' text-anchor="end"'),
      R(170, 50, 220, 230, "ln"),
      P("M170 110 h220", "ln"),
      P("M205 50 v230 M245 50 v230 M285 50 v230 M325 50 v230 M365 50 v230", "thin"),
      `    <ellipse class="fill" cx="205" cy="96" rx="14" ry="9"/>`, `    <ellipse class="fill" cx="285" cy="96" rx="14" ry="9"/>`,
      `    <ellipse class="fill" cx="245" cy="126" rx="14" ry="9"/>`, `    <ellipse class="fill" cx="245" cy="146" rx="14" ry="9"/>`,
      `    <ellipse class="fill" cx="325" cy="126" rx="14" ry="9"/>`, `    <ellipse class="fill" cx="365" cy="126" rx="14" ry="9"/>`,
      `    <ellipse class="fill" cx="365" cy="146" rx="14" ry="9"/>`, `    <ellipse class="fill" cx="365" cy="166" rx="14" ry="9"/>`
    )) + g(0.8, lines(
      T(390, 400, 15, "LONG MULTIPLICATION", "cap", ' text-anchor="end"'),
      T(390, 446, 32, "37", "m", ' text-anchor="end"'), T(390, 486, 32, "× 24", "m", ' text-anchor="end"'),
      P("M250 500 h140"),
      T(390, 540, 32, "148", "m", ' text-anchor="end"'), T(390, 580, 32, "740", "m", ' text-anchor="end"'),
      P("M250 594 h140"), T(390, 634, 32, "888", "m", ' text-anchor="end"')
    )) + g(0.65, lines(
      T(390, 760, 28, "1000 − 1 = 999", "t", ' text-anchor="end"'),
      T(390, 860, 28, "12 × 12 = 144", "t", ' text-anchor="end"')
    ))
  },

  // Factors, primes, indices (Year 7 chapter 2)
  primes: {
    left: g(0.9, lines(
      T(30, 30, 15, "PRIMES UP TO 30", "cap"),
      ...Array.from({ length: 30 }, (_, i) => {
        const n = i + 1, x = 50 + (i % 6) * 52, y = 74 + Math.floor(i / 6) * 50;
        const prime = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29].includes(n);
        return T(x, y, 20, String(n), "t", ' text-anchor="middle"') + (prime ? "\n" + C(x, y - 7, 19, "thin") : "");
      })
    )) + g(0.8, lines(
      T(30, 420, 15, "FACTOR TREE", "cap"),
      T(140, 460, 28, "60", "t", ' text-anchor="middle"'),
      P("M128 470 L90 510 M152 470 L190 510", "thin"),
      T(85, 540, 26, "6", "t", ' text-anchor="middle"'), T(195, 540, 26, "10", "t", ' text-anchor="middle"'),
      P("M78 550 L56 586 M92 550 L114 586 M188 550 L166 586 M202 550 L224 586", "thin"),
      T(52, 616, 24, "2", "t", ' text-anchor="middle"'), T(118, 616, 24, "3", "t", ' text-anchor="middle"'),
      T(162, 616, 24, "2", "t", ' text-anchor="middle"'), T(228, 616, 24, "5", "t", ' text-anchor="middle"'),
      T(30, 680, 26, "60 = 2² × 3 × 5")
    )) + g(0.65, lines(
      T(30, 800, 26, "2, 3, 5, 7, 11, 13 …"),
      T(30, 880, 26, "2 × 2 × 2 = 2³")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "FACTORS", "cap", ' text-anchor="end"'),
      C(220, 160, 90, "ln"), C(320, 160, 90, "ln"),
      T(175, 140, 20, "12", "t", ' text-anchor="middle"'), T(175, 190, 20, "4", "t", ' text-anchor="middle"'),
      T(270, 145, 20, "1 2", "t", ' text-anchor="middle"'), T(270, 185, 20, "3 6", "t", ' text-anchor="middle"'),
      T(360, 140, 20, "9", "t", ' text-anchor="middle"'), T(360, 190, 20, "18", "t", ' text-anchor="middle"'),
      T(170, 280, 14, "OF 12", "cap", ' text-anchor="middle"'), T(370, 280, 14, "OF 18", "cap", ' text-anchor="middle"')
    )) + g(0.8, lines(
      T(390, 380, 26, "HCF(12, 18) = 6", "t", ' text-anchor="end"'),
      T(390, 430, 26, "LCM(4, 6) = 12", "t", ' text-anchor="end"'),
      T(390, 540, 15, "DIVISIBLE BY 3?", "cap", ' text-anchor="end"'),
      T(390, 580, 24, "add the digits", "i", ' text-anchor="end"'),
      T(390, 620, 26, "471: 4 + 7 + 1 = 12", "t", ' text-anchor="end"')
    )) + g(0.65, lines(
      T(390, 760, 34, "10⁶", "t", ' text-anchor="end"'),
      T(390, 800, 22, "= 1 000 000", "t", ' text-anchor="end"'),
      T(390, 880, 26, "√49 = 7", "t", ' text-anchor="end"')
    ))
  },

  // Fractions, decimals, percentages, ratios, money
  fractions: {
    left: g(0.9, lines(
      T(30, 30, 15, "THREE QUARTERS", "cap"),
      C(120, 130, 80, "ln"),
      P("M120 50 V210 M40 130 H200", "ln"),
      P("M120 130 L120 50 A80 80 0 1 1 40 130 Z", "fill", ' opacity="0.25"'),
      T(230, 150, 40, "¾")
    )) + g(0.8, lines(
      T(30, 300, 15, "FRACTION WALL", "cap"),
      R(30, 316, 320, 36), T(190, 342, 18, "1", "t", ' text-anchor="middle"'),
      R(30, 352, 160, 36), R(190, 352, 160, 36), T(110, 378, 18, "½", "t", ' text-anchor="middle"'), T(270, 378, 18, "½", "t", ' text-anchor="middle"'),
      R(30, 388, 106.7, 36), R(136.7, 388, 106.7, 36), R(243.4, 388, 106.6, 36),
      T(83, 414, 18, "⅓", "t", ' text-anchor="middle"'), T(190, 414, 18, "⅓", "t", ' text-anchor="middle"'), T(297, 414, 18, "⅓", "t", ' text-anchor="middle"'),
      R(30, 424, 80, 36), R(110, 424, 80, 36), R(190, 424, 80, 36), R(270, 424, 80, 36),
      T(70, 450, 18, "¼", "t", ' text-anchor="middle"'), T(150, 450, 18, "¼", "t", ' text-anchor="middle"'),
      T(230, 450, 18, "¼", "t", ' text-anchor="middle"'), T(310, 450, 18, "¼", "t", ' text-anchor="middle"')
    )) + g(0.7, lines(
      T(30, 580, 30, "½ = 2⁄4 = 3⁄6"),
      T(30, 660, 30, "1⅔ = 5⁄3"),
      T(30, 780, 15, "RATIO", "cap"),
      ...[0, 1, 2].map(i => C(50 + i * 34, 820, 12, "fill")),
      ...[0, 1].map(i => C(170 + i * 34, 820, 12, "ln")),
      T(30, 880, 28, "3 : 2")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "SAME AMOUNT", "cap", ' text-anchor="end"'),
      T(390, 80, 36, "¾ = 0.75 = 75%", "t", ' text-anchor="end"'),
      P("M110 170 H390", "ln"),
      P("M110 160 v20 M180 164 v12 M250 160 v20 M320 164 v12 M390 160 v20", "thin"),
      T(110, 210, 18, "0", "t", ' text-anchor="middle"'), T(180, 210, 18, "¼", "t", ' text-anchor="middle"'),
      T(250, 210, 18, "½", "t", ' text-anchor="middle"'), T(320, 210, 18, "¾", "t", ' text-anchor="middle"'),
      T(390, 210, 18, "1", "t", ' text-anchor="middle"')
    )) + g(0.8, lines(
      T(390, 330, 15, "PERCENT", "cap", ' text-anchor="end"'),
      R(140, 350, 250, 40, "ln"), R(140, 350, 100, 40, "fill", ' opacity="0.25"'),
      T(265, 420, 22, "40% of 250 = 100", "t", ' text-anchor="middle"')
    )) + g(0.7, lines(
      T(390, 560, 30, "0.1 + 0.2 = 0.3", "t", ' text-anchor="end"'),
      T(390, 630, 30, "3.14 × 10 = 31.4", "t", ' text-anchor="end"'),
      T(390, 760, 34, "$12.50", "t", ' text-anchor="end"'),
      T(390, 840, 24, "10% off: $11.25", "i", ' text-anchor="end"'),
      T(390, 900, 24, "60 km/h", "i", ' text-anchor="end"')
    ))
  },

  // Algebraic techniques, expressions, index laws
  algebra: {
    left: g(0.9, lines(
      T(30, 30, 15, "EXPANDING BRACKETS", "cap"),
      R(60, 60, 200, 90, "ln"), P("M200 60 v90", "ln"),
      T(130, 112, 26, "2a", "i", ' text-anchor="middle"'), T(230, 112, 26, "6", "t", ' text-anchor="middle"'),
      T(130, 50, 22, "a", "i", ' text-anchor="middle"'), T(230, 50, 22, "3", "t", ' text-anchor="middle"'),
      T(40, 112, 22, "2", "t", ' text-anchor="middle"'),
      T(30, 210, 28, "2(a + 3) = 2a + 6", "i")
    )) + g(0.8, lines(
      T(30, 340, 30, "3x + 2x = 5x", "i"),
      T(30, 410, 30, "4y − y = 3y", "i"),
      T(30, 480, 30, "a × b = ab", "i"),
      T(30, 560, 15, "LIKE TERMS", "cap"),
      R(30, 580, 60, 60, "ln"), R(100, 580, 60, 60, "ln"), R(170, 580, 60, 60, "ln"),
      T(60, 620, 22, "x", "i", ' text-anchor="middle"'), T(130, 620, 22, "x", "i", ' text-anchor="middle"'), T(200, 620, 22, "x", "i", ' text-anchor="middle"'),
      R(250, 596, 28, 28, "ln"), R(290, 596, 28, 28, "ln"),
      T(30, 700, 26, "3x + 2", "i")
    )) + g(0.65, lines(
      T(30, 820, 30, "x² × x³ = x⁵", "i"),
      T(30, 890, 26, "a + b = b + a", "i")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "SUBSTITUTE", "cap", ' text-anchor="end"'),
      T(390, 80, 28, "if n = 4,", "i", ' text-anchor="end"'),
      T(390, 124, 28, "3n + 1 = 13", "i", ' text-anchor="end"')
    )) + g(0.8, lines(
      T(390, 230, 15, "TABLE OF VALUES", "cap", ' text-anchor="end"'),
      R(130, 250, 260, 100), P("M130 300 h260 M182 250 v100 M234 250 v100 M286 250 v100 M338 250 v100", "thin"),
      T(156, 284, 20, "n", "i", ' text-anchor="middle"'), T(156, 334, 20, "2n", "i", ' text-anchor="middle"'),
      T(208, 284, 20, "1", "t", ' text-anchor="middle"'), T(260, 284, 20, "2", "t", ' text-anchor="middle"'),
      T(312, 284, 20, "3", "t", ' text-anchor="middle"'), T(364, 284, 20, "4", "t", ' text-anchor="middle"'),
      T(208, 334, 20, "2", "t", ' text-anchor="middle"'), T(260, 334, 20, "4", "t", ' text-anchor="middle"'),
      T(312, 334, 20, "6", "t", ' text-anchor="middle"'), T(364, 334, 20, "8", "t", ' text-anchor="middle"')
    )) + g(0.7, lines(
      T(390, 480, 30, "(x + 2)(x + 3)", "i", ' text-anchor="end"'),
      T(390, 530, 28, "= x² + 5x + 6", "i", ' text-anchor="end"'),
      T(390, 660, 30, "ab ÷ b = a", "i", ' text-anchor="end"'),
      T(390, 780, 30, "(2³)² = 2⁶", "t", ' text-anchor="end"'),
      T(390, 880, 28, "x⁰ = 1", "i", ' text-anchor="end"')
    ))
  },

  // Negative numbers, integers
  integers: {
    left: g(0.9, lines(
      T(30, 30, 15, "THERMOMETER", "cap"),
      R(90, 50, 34, 420, "ln", ' rx="17"'), C(107, 500, 34, "ln"),
      R(100, 260, 14, 230, "fill", ' opacity="0.3"'), C(107, 500, 24, "fill"),
      ...[10, 5, 0, -5, -10].map((v, i) => lines(
        P(`M124 ${90 + i * 80} h20`, "thin"),
        T(152, 97 + i * 80, 20, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "°", "t")))
    )) + g(0.75, lines(
      T(30, 650, 30, "−7 &lt; −2"),
      T(30, 720, 30, "−3 + 5 = 2"),
      T(30, 790, 30, "4 − 9 = −5"),
      T(30, 880, 26, "below sea level: −20 m", "i")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "NUMBER LINE", "cap", ' text-anchor="end"'),
      P("M60 140 H390", "ln", ' marker-end="url(#arr)"'),
      ...[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((v, i) => lines(
        P(`M${70 + i * 30} 130 v20`, "thin"),
        T(70 + i * 30, 176, 15, (v < 0 ? "−" : "") + Math.abs(v), "t", ' text-anchor="middle"'))),
      P("M130 120 q45 -50 90 0 M220 120 q45 -50 90 0", "ln", ' marker-end="url(#arr)"'),
      T(220, 64, 18, "+3, +3", "i", ' text-anchor="middle"')
    )) + g(0.8, lines(
      T(390, 330, 30, "(−2) × (−3) = 6", "t", ' text-anchor="end"'),
      T(390, 400, 30, "(−8) ÷ 2 = −4", "t", ' text-anchor="end"'),
      T(390, 470, 30, "5 − (−2) = 7", "t", ' text-anchor="end"')
    )) + g(0.65, lines(
      T(390, 620, 15, "SAME SIGNS: POSITIVE", "cap", ' text-anchor="end"'),
      T(390, 650, 15, "DIFFERENT SIGNS: NEGATIVE", "cap", ' text-anchor="end"'),
      T(390, 780, 34, "+ × + = +", "t", ' text-anchor="end"'),
      T(390, 840, 34, "− × − = +", "t", ' text-anchor="end"'),
      T(390, 900, 34, "+ × − = −", "t", ' text-anchor="end"')
    ))
  },

  // Equations and inequalities
  equations: {
    left: g(0.9, lines(
      T(30, 30, 15, "KEEP IT BALANCED", "cap"),
      P("M180 90 L180 260 M120 260 h120", "ln"),
      P("M60 120 L300 120", "ln"), P("M180 90 l-12 -18 h24 z", "fill"),
      P("M60 120 l-30 60 h60 z M300 120 l-30 60 h60 z", "thin"),
      R(38, 150, 44, 28, "ln"), T(60, 172, 20, "x", "i", ' text-anchor="middle"'),
      T(58, 210, 18, "x + 3", "i", ' text-anchor="middle"'), T(300, 210, 18, "7", "t", ' text-anchor="middle"')
    )) + g(0.8, lines(
      T(30, 350, 30, "x + 3 = 7", "i"),
      T(30, 400, 22, "− 3      − 3", "t"),
      T(30, 450, 30, "x = 4", "i"),
      T(30, 580, 30, "2x − 5 = 11", "i"),
      T(30, 630, 30, "2x = 16", "i"),
      T(30, 680, 30, "x = 8", "i")
    )) + g(0.65, lines(
      T(30, 820, 30, "3(x + 1) = 18", "i"),
      T(30, 890, 30, "x⁄4 = 5", "i")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "INEQUALITY", "cap", ' text-anchor="end"'),
      T(390, 80, 32, "x &gt; 2", "i", ' text-anchor="end"'),
      P("M100 160 H390", "ln", ' marker-end="url(#arr)"'),
      ...[0, 1, 2, 3, 4, 5].map(i => lines(P(`M${120 + i * 50} 150 v20`, "thin"),
        T(120 + i * 50, 196, 16, String(i), "t", ' text-anchor="middle"'))),
      C(220, 160, 9, "ln"), P("M229 160 H380", "ln")
    )) + g(0.8, lines(
      T(390, 330, 15, "BACKTRACKING", "cap", ' text-anchor="end"'),
      R(130, 350, 70, 46, "ln"), R(240, 350, 70, 46, "ln"),
      T(165, 380, 18, "× 2", "t", ' text-anchor="middle"'), T(275, 380, 18, "+ 1", "t", ' text-anchor="middle"'),
      P("M100 373 h28 M200 373 h38 M310 373 h40", "thin"),
      T(90, 430, 18, "x", "i"), T(350, 430, 18, "9", "t")
    )) + g(0.7, lines(
      T(390, 580, 30, "y = 3x + 2", "i", ' text-anchor="end"'),
      T(390, 650, 30, "if y = 14, x = 4", "i", ' text-anchor="end"'),
      T(390, 800, 30, "−2x ≤ 6", "i", ' text-anchor="end"'),
      T(390, 860, 30, "x ≥ −3", "i", ' text-anchor="end"')
    ))
  },

  // Statistics, probability, counting
  stats: {
    left: g(0.9, lines(
      T(30, 30, 15, "COLUMN GRAPH", "cap"),
      P("M50 280 H330 M50 280 V50", "ln"),
      R(70, 180, 40, 100, "fill", ' opacity="0.3"'), R(130, 120, 40, 160, "fill", ' opacity="0.3"'),
      R(190, 210, 40, 70, "fill", ' opacity="0.3"'), R(250, 90, 40, 190, "fill", ' opacity="0.3"'),
      R(70, 180, 40, 100, "thin"), R(130, 120, 40, 160, "thin"), R(190, 210, 40, 70, "thin"), R(250, 90, 40, 190, "thin")
    )) + g(0.8, lines(
      T(30, 380, 15, "DOT PLOT", "cap"),
      P("M40 520 H330", "ln"),
      ...[[60, 1], [110, 3], [160, 4], [210, 2], [260, 1], [310, 2]].map(([x, n]) =>
        Array.from({ length: n }, (_, k) => C(x, 504 - k * 22, 8, "fill")).join("\n")),
      ...[3, 4, 5, 6, 7, 8].map((v, i) => T(60 + i * 50, 548, 16, String(v), "t", ' text-anchor="middle"'))
    )) + g(0.7, lines(
      T(30, 660, 15, "STEM | LEAF", "cap"),
      T(40, 700, 24, "1 | 2 5 7", "m"),
      T(40, 736, 24, "2 | 0 3 3 8", "m"),
      T(40, 772, 24, "3 | 1 4", "m"),
      T(30, 880, 28, "mean = sum ÷ count", "i")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "SECTOR GRAPH", "cap", ' text-anchor="end"'),
      C(280, 150, 100, "ln"),
      P("M280 150 L280 50 M280 150 L380 150 M280 150 L210 221", "ln"),
      P("M280 150 L280 50 A100 100 0 0 1 380 150 Z", "fill", ' opacity="0.25"')
    )) + g(0.8, lines(
      T(390, 340, 15, "PROBABILITY", "cap", ' text-anchor="end"'),
      R(170, 370, 90, 90, "ln", ' rx="12"'), C(196, 396, 7, "fill"), C(234, 434, 7, "fill"), C(215, 415, 7, "fill"),
      R(290, 370, 90, 90, "ln", ' rx="12"'), C(312, 392, 7, "fill"), C(358, 392, 7, "fill"), C(312, 438, 7, "fill"), C(358, 438, 7, "fill"),
      T(390, 520, 28, "P(3) = 1⁄6", "t", ' text-anchor="end"'),
      T(390, 580, 28, "P(heads) = ½", "t", ' text-anchor="end"')
    )) + g(0.7, lines(
      T(390, 700, 15, "TREE DIAGRAM", "cap", ' text-anchor="end"'),
      P("M200 800 L300 740 M200 800 L300 860 M300 740 L380 715 M300 740 L380 765 M300 860 L380 835 M300 860 L380 885", "thin"),
      T(290, 730, 16, "H", "t"), T(290, 885, 16, "T", "t"),
      T(390, 960, 26, "median, mode, range", "i", ' text-anchor="end"')
    ))
  },

  // Measurement: length, area, volume, circles
  measurement: {
    left: g(0.9, lines(
      T(30, 30, 15, "RULER (CM)", "cap"),
      R(30, 50, 340, 60, "ln", ' rx="4"'),
      ...Array.from({ length: 21 }, (_, i) => P(`M${45 + i * 15.5} 50 v${i % 2 ? 12 : 22}`, "thin")),
      ...[0, 1, 2, 3, 4, 5].map(i => T(45 + i * 62, 98, 14, String(i), "t", ' text-anchor="middle"'))
    )) + g(0.8, lines(
      T(30, 220, 15, "AREA OF A RECTANGLE", "cap"),
      R(40, 240, 240, 150, "ln"),
      T(160, 420, 20, "8 cm", "t", ' text-anchor="middle"'), T(296, 322, 20, "5 cm", "t"),
      T(30, 480, 26, "A = l × w = 40 cm²")
    )) + g(0.7, lines(
      T(30, 600, 15, "PARALLELOGRAM", "cap"),
      P("M80 760 L140 640 L330 640 L270 760 Z", "ln"), P("M140 640 L140 760", "dash"),
      T(150, 710, 18, "h", "i"), T(170, 790, 18, "b", "i"),
      T(30, 850, 26, "A = b × h", "i"),
      T(30, 920, 26, "1 m = 100 cm", "t")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "CIRCLE", "cap", ' text-anchor="end"'),
      C(280, 160, 90, "ln"), P("M190 160 H370", "dash"), C(280, 160, 4, "fill"),
      T(240, 150, 18, "d", "i"), T(390, 300, 28, "C = πd", "i", ' text-anchor="end"'),
      T(390, 344, 24, "π ≈ 3.14", "t", ' text-anchor="end"')
    )) + g(0.8, lines(
      T(390, 440, 15, "VOLUME OF A PRISM", "cap", ' text-anchor="end"'),
      P("M170 520 h150 v110 h-150 Z M170 520 l50 -40 h150 l-50 40 M320 630 l50 -40 v-110", "ln"),
      T(390, 690, 26, "V = l × w × h", "i", ' text-anchor="end"')
    )) + g(0.65, lines(
      T(390, 800, 26, "1 L = 1000 mL", "t", ' text-anchor="end"'),
      T(390, 860, 26, "1 ha = 10 000 m²", "t", ' text-anchor="end"'),
      T(390, 920, 26, "SA = 2(lw + lh + wh)", "i", ' text-anchor="end"')
    ))
  },

  // Geometry: angles, parallel lines, triangles, polygons, transformations, networks
  geometry: {
    left: g(0.9, lines(
      T(30, 30, 15, "PARALLEL LINES", "cap"),
      P("M30 110 H360 M30 230 H360", "ln"), P("M150 300 L270 40", "ln"),
      P("M226 110 a26 26 0 0 0 -13 -23", "thin"), P("M171 230 a26 26 0 0 0 -13 -23", "thin"),
      T(232, 96, 18, "a", "i"), T(178, 216, 18, "b", "i"),
      T(30, 340, 26, "a = b (corresponding)", "i")
    )) + g(0.8, lines(
      T(30, 450, 15, "ANGLES IN A TRIANGLE", "cap"),
      P("M50 640 L190 480 L330 640 Z", "ln"),
      P("M80 640 a30 30 0 0 0 -11 -22 M300 640 a30 30 0 0 1 11 -22 M176 497 a24 24 0 0 0 28 0", "thin"),
      T(30, 700, 26, "a + b + c = 180°", "i")
    )) + g(0.7, lines(
      T(30, 800, 15, "REFLECTION", "cap"),
      P("M190 820 V960", "dash"),
      P("M60 850 L150 850 L150 930 Z", "ln"), P("M320 850 L230 850 L230 930 Z", "ln")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "PROTRACTOR", "cap", ' text-anchor="end"'),
      P("M150 240 A120 120 0 0 1 390 240 Z", "ln"),
      ...Array.from({ length: 19 }, (_, i) => {
        const a = Math.PI * i / 18, x1 = 270 - Math.cos(a) * 120, y1 = 240 - Math.sin(a) * 120;
        const x2 = 270 - Math.cos(a) * (i % 9 === 0 ? 96 : 108), y2 = 240 - Math.sin(a) * (i % 9 === 0 ? 96 : 108);
        return P(`M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`, "thin");
      }),
      P("M270 240 L340 160", "ln"), T(300, 222, 16, "50°", "t")
    )) + g(0.8, lines(
      T(390, 360, 15, "HEXAGON", "cap", ' text-anchor="end"'),
      P("M240 400 L320 400 L360 470 L320 540 L240 540 L200 470 Z", "ln"),
      T(390, 600, 22, "angles add to 720°", "i", ' text-anchor="end"')
    )) + g(0.7, lines(
      T(390, 700, 15, "NETWORK", "cap", ' text-anchor="end"'),
      P("M180 760 L300 730 L370 820 L260 900 L180 760 L370 820", "thin"),
      ...[[180, 760], [300, 730], [370, 820], [260, 900]].map(([x, y]) => C(x, y, 8, "fill")),
      T(390, 960, 22, "vertices and edges", "i", ' text-anchor="end"')
    ))
  },

  // Pythagoras' theorem and trigonometry
  pythagoras: {
    left: g(0.9, lines(
      T(30, 30, 15, "PYTHAGORAS", "cap"),
      P("M110 260 L110 170 L230 260 Z", "ln"),
      P("M110 248 h12 v12", "thin"),
      R(110, 260, 120, 120, "thin"), R(20, 170, 90, 90, "thin"),
      P("M110 170 L200 50 L320 140 L230 260", "thin"),
      T(170, 330, 22, "16", "t", ' text-anchor="middle"'), T(65, 222, 22, "9", "t", ' text-anchor="middle"'),
      T(215, 160, 22, "25", "t", ' text-anchor="middle"'),
      T(30, 450, 30, "a² + b² = c²", "i"),
      T(30, 500, 26, "3² + 4² = 5²", "t")
    )) + g(0.75, lines(
      T(30, 620, 15, "TRIPLES", "cap"),
      T(30, 660, 26, "3, 4, 5"), T(30, 700, 26, "5, 12, 13"), T(30, 740, 26, "8, 15, 17"),
      T(30, 860, 26, "c = √(a² + b²)", "i")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "TRIGONOMETRY", "cap", ' text-anchor="end"'),
      P("M120 260 L380 260 L380 70 Z", "ln"), P("M368 260 v-12 h12", "thin"),
      P("M170 260 a50 50 0 0 0 -8 -30", "thin"), T(178, 248, 20, "θ", "i"),
      T(250, 292, 18, "adjacent", "i", ' text-anchor="middle"'), T(390, 170, 18, "opp", "i", ' text-anchor="end"'),
      T(232, 150, 18, "hypotenuse", "i", ' text-anchor="middle"')
    )) + g(0.8, lines(
      T(390, 400, 34, "SOH CAH TOA", "t", ' text-anchor="end"'),
      T(390, 470, 26, "sin θ = opp ⁄ hyp", "i", ' text-anchor="end"'),
      T(390, 516, 26, "cos θ = adj ⁄ hyp", "i", ' text-anchor="end"'),
      T(390, 562, 26, "tan θ = opp ⁄ adj", "i", ' text-anchor="end"')
    )) + g(0.65, lines(
      T(390, 700, 26, "sin 30° = 0.5", "t", ' text-anchor="end"'),
      T(390, 780, 15, "BEARINGS", "cap", ' text-anchor="end"'),
      C(320, 860, 50, "thin"), P("M320 800 V920 M260 860 H380", "thin"), P("M320 860 L360 830", "ln", ' marker-end="url(#arr)"'),
      T(330, 815, 16, "N", "t")
    ))
  },

  // Linear relationships, straight-line graphs
  graphs: {
    left: g(0.9, lines(
      T(30, 30, 15, "STRAIGHT LINE", "cap"),
      axes(190, 280, 320, 230),
      ...[-3, -2, -1, 1, 2, 3].map(i => P(`M${190 + i * 45} 274 v12`, "thin")),
      ...[1, 2, 3, 4].map(i => P(`M184 ${280 - i * 45} h12`, "thin")),
      P("M122 370 L258 100", "ln"),
      T(250, 110, 22, "y = 2x + 1", "i")
    )) + g(0.8, lines(
      T(30, 480, 15, "GRADIENT", "cap"),
      P("M60 700 L300 520", "ln"), P("M120 655 H240 V565", "dash"),
      T(170, 690, 18, "run", "i", ' text-anchor="middle"'), T(250, 616, 18, "rise", "i"),
      T(30, 780, 28, "m = rise ⁄ run", "i")
    )) + g(0.65, lines(
      T(30, 880, 28, "y = mx + c", "i"),
      T(30, 940, 22, "(x, y) = (2, 5)", "t")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "TABLE OF VALUES", "cap", ' text-anchor="end"'),
      R(110, 50, 280, 100), P("M110 100 h280 M166 50 v100 M222 50 v100 M278 50 v100 M334 50 v100", "thin"),
      T(138, 84, 20, "x", "i", ' text-anchor="middle"'), T(138, 134, 20, "y", "i", ' text-anchor="middle"'),
      ...[0, 1, 2, 3].map(i => T(194 + i * 56, 84, 20, String(i), "t", ' text-anchor="middle"')),
      ...[1, 3, 5, 7].map((v, i) => T(194 + i * 56, 134, 20, String(v), "t", ' text-anchor="middle"'))
    )) + g(0.8, lines(
      T(390, 260, 15, "PLOTTING POINTS", "cap", ' text-anchor="end"'),
      axes(240, 520, 280, 220),
      ...[[160, 560], [200, 480], [280, 440], [320, 360]].map(([x, y]) => C(x, y, 6, "fill")),
      T(330, 352, 16, "(2, 4)", "t")
    )) + g(0.65, lines(
      T(390, 700, 26, "x-intercept: y = 0", "i", ' text-anchor="end"'),
      T(390, 750, 26, "y-intercept: x = 0", "i", ' text-anchor="end"'),
      T(390, 860, 26, "distance-time graph", "i", ' text-anchor="end"'),
      P("M200 960 L260 900 L320 900 L390 940", "ln")
    ))
  },

  // Indices, surds, exponentials, logarithms
  indices: {
    left: g(0.9, lines(
      T(30, 30, 15, "INDEX LAWS", "cap"),
      T(30, 80, 30, "aᵐ × aⁿ = aᵐ⁺ⁿ", "i"),
      T(30, 130, 30, "aᵐ ÷ aⁿ = aᵐ⁻ⁿ", "i"),
      T(30, 180, 30, "(aᵐ)ⁿ = aᵐⁿ", "i"),
      T(30, 230, 30, "a⁰ = 1", "i")
    )) + g(0.8, lines(
      T(30, 360, 15, "POWERS OF TWO", "cap"),
      T(30, 400, 26, "2, 4, 8, 16, 32, 64 …"),
      T(30, 460, 30, "2³ = 2 × 2 × 2 = 8"),
      T(30, 600, 15, "SCIENTIFIC NOTATION", "cap"),
      T(30, 646, 30, "3.2 × 10⁴ = 32 000"),
      T(30, 700, 30, "5 × 10⁻³ = 0.005")
    )) + g(0.65, lines(
      T(30, 840, 30, "√12 = 2√3"),
      T(30, 910, 30, "√2 × √8 = 4")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "EXPONENTIAL GROWTH", "cap", ' text-anchor="end"'),
      axes(160, 340, 160, 300),
      P("M90 330 C190 320 250 270 290 60", "ln"),
      T(390, 120, 24, "y = 2ˣ", "i", ' text-anchor="end"')
    )) + g(0.8, lines(
      T(390, 480, 15, "LOGARITHMS", "cap", ' text-anchor="end"'),
      T(390, 530, 30, "log₂ 8 = 3", "t", ' text-anchor="end"'),
      T(390, 580, 26, "because 2³ = 8", "i", ' text-anchor="end"'),
      T(390, 660, 30, "log 1000 = 3", "t", ' text-anchor="end"')
    )) + g(0.65, lines(
      T(390, 800, 30, 'x<tspan dy="-12" font-size="18">1/2</tspan><tspan dy="12"> = √x</tspan>', "i", ' text-anchor="end"'),
      T(390, 880, 30, "2⁻¹ = ½", "t", ' text-anchor="end"')
    ))
  },

  // Quadratics, parabolas, polynomials, functions
  quadratics: {
    left: g(0.9, lines(
      T(30, 30, 15, "PARABOLA", "cap"),
      axes(190, 300, 320, 300),
      P("M113 119 Q190 657 267 119", "ln"),
      C(146, 300, 6, "fill"), C(234, 300, 6, "fill"), C(190, 388, 6, "fill"),
      T(204, 396, 16, "turning point", "i"),
      T(30, 420, 26, "y = x² − 4", "i")
    )) + g(0.8, lines(
      T(30, 540, 15, "FACTORISE", "cap"),
      T(30, 590, 30, "x² − x − 6", "i"),
      T(30, 640, 30, "= (x − 3)(x + 2)", "i"),
      T(30, 700, 26, "x = 3 or x = −2", "i")
    )) + g(0.65, lines(
      T(30, 840, 30, "(a + b)² = a² + 2ab + b²", "i"),
      T(30, 910, 30, "a² − b² = (a − b)(a + b)", "i")
    )),
    right: g(0.85, lines(
      T(390, 30, 15, "QUADRATIC FORMULA", "cap", ' text-anchor="end"'),
      T(390, 90, 30, "x = −b ± √(b² − 4ac)", "i", ' text-anchor="end"'),
      P("M150 108 H390", "ln"),
      T(270, 146, 30, "2a", "i", ' text-anchor="middle"')
    )) + g(0.8, lines(
      T(390, 280, 15, "CUBIC", "cap", ' text-anchor="end"'),
      axes(270, 460, 220, 160),
      P("M180 560 C240 380 300 540 360 320", "ln"),
      T(390, 600, 24, "y = x³", "i", ' text-anchor="end"')
    )) + g(0.65, lines(
      T(390, 720, 26, "f(x) = x² + 2x + 1", "i", ' text-anchor="end"'),
      T(390, 780, 26, "Δ = b² − 4ac", "i", ' text-anchor="end"'),
      T(390, 880, 26, "P(x) = x³ − 2x + 5", "i", ' text-anchor="end"')
    ))
  }
};

for (const [name, sides] of Object.entries(TOPICS)) {
  for (const side of ["left", "right"]) {
    const svg = head + sides[side] + "</svg>\n";
    fs.writeFileSync(path.join(__dirname, `${name}-${side}.svg`), svg);
  }
}
console.log("built " + Object.keys(TOPICS).length * 2 + " SVGs: " + Object.keys(TOPICS).join(", "));

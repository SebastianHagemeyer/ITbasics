#!/usr/bin/env node
/* Expand the shared chunks of markup into every page.
 *
 * The site is 32 hand-written HTML files and about a quarter of every one of
 * them was the same head, nav and footer copied over and over. Changing the
 * footer meant editing 31 files and hoping none got missed. One of them did:
 * three assignment pages sat on the wrong year range for months.
 *
 * This is deliberately not a static site generator. The pages stay real files
 * you can open straight off disk, GitHub Pages keeps serving them untouched,
 * and there is nothing to install. All this does is keep marked regions in
 * sync with the partials in partials/.
 *
 * A region looks like:
 *
 *   <!-- include: footer -->
 *   ...whatever partials/footer.html says...
 *   <!-- /include -->
 *
 * Running the script rewrites the inside of the region and leaves the rest of
 * the file alone. That is why the markers survive into the output: the file is
 * both the source and the thing that gets served, so there is no build folder
 * to forget to deploy and no generated copy to drift.
 *
 *   node build.js          rewrite every page
 *   node build.js --check  fail if any page is out of date, changing nothing
 *
 * Params go on the opening marker and fill {{name}} slots in the partial:
 *
 *   <!-- include: nav active="learn" -->
 */

"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const PARTIALS = path.join(ROOT, "partials");

// Which nav item wears the highlight. Assignments lives inside the Learn menu,
// so picking it lights up Learn too, which is what the pages already did by
// hand. Anything not listed here is a typo and stops the build rather than
// quietly rendering a nav with nothing selected.
const NAV_STATES = {
  home: { home: ' class="active"' },
  learn: { learn: " active" },
  play: { play: " active" },
  assignments: { learn: " active", assignments: ' class="active"' },
  none: {},
};

const NAV_SLOTS = ["home", "learn", "play", "assignments"];

function readPartial(name) {
  const file = path.join(PARTIALS, name + ".html");
  if (!fs.existsSync(file)) {
    throw new Error("no such partial: partials/" + name + ".html");
  }
  // Partials are stored already indented to match where they land, and with a
  // trailing newline that the region supplies itself.
  return toLF(fs.readFileSync(file, "utf8")).replace(/\n$/, "");
}

function render(name, params) {
  let out = readPartial(name);

  if (name === "nav") {
    const which = params.active || "none";
    if (!Object.prototype.hasOwnProperty.call(NAV_STATES, which)) {
      throw new Error(
        'nav active="' + which + '" is not one of: ' +
          Object.keys(NAV_STATES).join(", ")
      );
    }
    const on = NAV_STATES[which];
    NAV_SLOTS.forEach(function (slot) {
      out = out.split("{{" + slot + "}}").join(on[slot] || "");
    });
  }

  const left = out.match(/\{\{[a-z-]+\}\}/);
  if (left) {
    throw new Error(
      "partial " + name + " still has an unfilled slot: " + left[0]
    );
  }
  return out;
}

// Opening marker, body, closing marker. The body is matched lazily so a page
// with several regions does not swallow everything between the first opener
// and the last closer.
// An empty region (opener on one line, closer on the next) is matched by the
// lazy "??": without it the body had to hold at least one line, so an empty
// region ran on to the NEXT region's closer and the build deleted everything
// in between (a new page once lost its title, stylesheet and nav that way).
const REGION = /([ \t]*)<!-- include: ([a-z-]+)((?: [a-z-]+="[^"]*")*) -->\r?\n(?:[\s\S]*?\r?\n)??[ \t]*<!-- \/include -->/g;

// Git here runs with core.autocrlf, so the same page is LF in the repo and CRLF
// in the working tree. Everything below works on LF text and the original line
// ending goes back on at write time. Without this the region regex matches
// nothing at all on a Windows checkout: the script reports "0 changed" and
// --check exits clean, so the safety net reads green while the pages quietly
// drift away from partials/.
function toLF(src) {
  return src.replace(/\r\n/g, "\n");
}

function eolOf(src) {
  return src.indexOf("\r\n") === -1 ? "\n" : "\r\n";
}

function parseParams(raw) {
  const params = {};
  const re = /([a-z-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(raw)) !== null) params[m[1]] = m[2];
  return params;
}

function expand(src, label) {
  return src.replace(REGION, function (whole, indent, name, rawParams) {
    let body;
    try {
      body = render(name, parseParams(rawParams));
    } catch (err) {
      throw new Error(label + ": " + err.message);
    }
    return (
      indent + "<!-- include: " + name + rawParams + " -->\n" +
      body + "\n" +
      indent + "<!-- /include -->"
    );
  });
}

function pages(dir, found) {
  found = found || [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    if (entry.name === ".git" || entry.name === "node_modules") return;
    if (entry.name === "partials") return;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) pages(full, found);
    else if (entry.name.endsWith(".html")) found.push(full);
  });
  return found;
}

// The module list lives in hw-status.js. Every module needs a lesson page and
// exactly one card on /modules/, inside the <details data-section="..."> block
// for its section; every lesson card there must be a module on the list.
// Returns a list of problems (empty when all is well).
function checkModuleList() {
  const vm = require("vm");
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "hw-status.js"), "utf8"), sandbox);
  const mods = sandbox.window.HWStatus.MODULES;
  const html = toLF(fs.readFileSync(path.join(ROOT, "modules", "index.html"), "utf8"));
  const problems = [];
  const found = {}; // key -> [sections its card appears in]
  const block = /<details[^>]*\bdata-section="([a-z]+)"[^>]*>([\s\S]*?)<\/details>/g;
  let b;
  while ((b = block.exec(html)) !== null) {
    const card = /<a class="card[^"]*" href="\/topics\/([a-z0-9-]+)\/"/g;
    let c;
    while ((c = card.exec(b[2])) !== null) (found[c[1]] = found[c[1]] || []).push(b[1]);
  }
  const known = {};
  mods.forEach(function (m) {
    known[m.key] = true;
    if (!fs.existsSync(path.join(ROOT, "topics", m.key, "index.html"))) {
      problems.push(m.key + ": no lesson page at topics/" + m.key + "/index.html");
    }
    const where = found[m.key] || [];
    if (!where.length) problems.push(m.key + ": no card on /modules/ (it belongs in the " + m.section + " block)");
    else if (where.length > 1) problems.push(m.key + ": " + where.length + " cards on /modules/");
    else if (where[0] !== m.section) problems.push(m.key + ": card is in the " + where[0] + " block, the list says " + m.section);
  });
  Object.keys(found).forEach(function (k) {
    if (!known[k]) problems.push(k + ": has a card on /modules/ but is not in the module list (hw-status.js)");
  });
  return problems;
}

function main() {
  const check = process.argv.includes("--check");
  const files = pages(ROOT).sort();
  let changed = 0;
  let touched = 0;

  files.forEach(function (file) {
    const rel = path.relative(ROOT, file);
    const raw = fs.readFileSync(file, "utf8");
    if (raw.indexOf("<!-- include:") === -1) return;
    touched++;
    const eol = eolOf(raw);
    const before = toLF(raw);
    const after = expand(before, rel);
    if (after === before) return;
    changed++;
    if (check) console.log("out of date: " + rel);
    else {
      fs.writeFileSync(file, eol === "\n" ? after : after.split("\n").join(eol));
      console.log("updated: " + rel);
    }
  });

  const moduleProblems = checkModuleList();
  if (moduleProblems.length) {
    console.error("Module list and /modules/ disagree:\n  " + moduleProblems.join("\n  "));
    process.exit(1);
  }

  if (check && changed) {
    console.error(
      "\n" + changed + " page(s) out of date. Run: node build.js"
    );
    process.exit(1);
  }
  console.log(
    (check ? "checked " : "built ") + touched + " page(s), " +
      changed + " changed"
  );
}

main();

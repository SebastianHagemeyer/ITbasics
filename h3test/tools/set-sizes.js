/* Writes the h3_set_size rows in supabase-h3-leaderboard.sql from the banks.
 *
 * The leaderboard caps each sub-chapter at its real number of questions, so
 * made-up answers sent straight to the database cannot push anyone past what
 * exists. The database does not have the banks, so this table tells it.
 *
 * Run after adding or changing questions:   node h3test/tools/set-sizes.js
 * then run supabase-h3-leaderboard.sql again in the Supabase SQL editor.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "..");
global.window = {};
["bank", "bank-y8", "bank-y9", "bank-y10"].forEach(f => require(path.join(root, "h3test", f + ".js")));
const sets = window.H3_BANK.sets;

const rows = sets.map(s => `  ('${s.id.replace(/'/g, "''")}', ${s.questions.length})`).join(",\n");
const block = `-- generated: set sizes (node h3test/tools/set-sizes.js)\n` +
  `insert into h3_set_size (set_id, questions) values\n${rows}\n` +
  `on conflict (set_id) do update set questions = excluded.questions;\n` +
  `-- /generated`;

const file = path.join(root, "supabase-h3-leaderboard.sql");
const sql = fs.readFileSync(file, "utf8");
const re = /-- generated: set sizes[\s\S]*?-- \/generated/;
if (!re.test(sql)) throw new Error("No generated block in " + file);
fs.writeFileSync(file, sql.replace(re, block));
console.log(`${sets.length} sets written to supabase-h3-leaderboard.sql`);

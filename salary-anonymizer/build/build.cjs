/* Builds the anonymiser page from the template and the strings.
 *
 *   node build/build.cjs    writes ../index.html, ../method.html and the sample CSV
 *
 * Exit 1 if a placeholder is left unfilled or a long dash slipped into a built page.
 */
const fs = require("fs");
const path = require("path");

const SRC = path.join(__dirname, "src");
const STR = require("./src/strings.js");
const { makeSample } = require("./src/sample.js");
const { toCSV } = require("./src/engine.js");

const fail = (msg) => { console.error("FAIL:", msg); process.exitCode = 1; };

const langs = ["en"];

const tpl = fs.readFileSync(path.join(SRC, "template.html"), "utf8");
const sample = fs.readFileSync(path.join(SRC, "sample.js"), "utf8");
const engine = fs.readFileSync(path.join(SRC, "engine.js"), "utf8");
// A lead block is a paragraph, or a row of tiles (verb, object) with a line above it.
const leadHtml = (blocks) => blocks.map((b) => typeof b === "string" ? `<p>${escHtml(b)}</p>`
  : `<p>${escHtml(b.title)}</p><ul class="does">${b.items.map(([verb, what]) => `<li><b>${escHtml(verb)}</b> <span>${escHtml(what)}</span></li>`).join("")}</ul>`).join("\n    ");
const escHtml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

(async () => {
for (const lang of langs) {
  const T = STR[lang];
  let html = tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in T)) { fail(`${lang}: no string for {{${k}}}`); return m; }
    return escHtml(T[k]);
  });
  // Function replacers: the inlined code contains "$" sequences.
  // The paragraphs before the tiles are the caption under the title.
  const tiles = T.lead.findIndex((b) => typeof b !== "string");
  const cut = tiles < 0 ? T.lead.length : tiles;
  html = html.replace("<!--@@LEDE@@-->", () => leadHtml(T.lead.slice(0, cut)))
    .replace("<!--@@LEAD@@-->", () => leadHtml(T.lead.slice(cut)))
    .replace("/*@@SAMPLE@@*/", () => sample)
    .replace("/*@@ENGINE@@*/", () => engine)
    .replace("/*@@STRINGS@@*/null", () => JSON.stringify(T).replace(/</g, "\\u003c"));
  if (/\{\{\w+\}\}|@@\w+@@/.test(html)) fail(`${lang}: unfilled placeholder`);
  if (html.includes("—")) fail(`${lang}: long dash in the built page`);
  const dir = path.join(__dirname, "..");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
  // The method page: plain HTML.
  const method = path.join(SRC, `method.${lang}.html`);
  if (fs.existsSync(method)) {
    const [head, body] = fs.readFileSync(method, "utf8").split("<body>");
    const page = head + "<body>" + body
      // The last two words stay together: no line of a single word.
      .replace(/ (\S+)(<\/(?:p|li)>)/g, "\u00a0$1$2");
    if (page.includes("—")) fail(`${lang}: long dash in the method page`);
    fs.writeFileSync(path.join(dir, "method.html"), page);
  }
  const rows = makeSample(lang);
  fs.writeFileSync(path.join(dir, T.fileSample), "﻿" + toCSV(rows[0], rows.slice(1), T.delimiter));
  console.log(`${lang}: index.html ${(html.length / 1024).toFixed(1)} KB, sample ${rows.length - 1} rows`);
}
})().catch((e) => fail(e.stack));

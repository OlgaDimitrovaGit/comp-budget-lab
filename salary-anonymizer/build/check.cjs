/* End-to-end check of the built anonymiser.
 *
 *   node build/check.cjs [--shots]   exit 1 on any failure
 *
 * Needs playwright-core and Chrome; set CHROME_PATH if Chrome is not found.
 *
 * - no network request on load, after a file pick, after a refused file, after downloads
 * - the sample goes through the real file input and the page accepts it
 * - no original name, email or employee ID survives in the anonymised preview
 *   or in the downloaded file
 * - a comments column is offered for removal; keeping it shows a warning
 * - the small-group check reports, and applying the plan lowers the count
 * - recognisable people can be excluded: none of them is in the file,
 *   the rest is unchanged, and undo brings them back
 * - the same on 4,000 simulated rows, within a time limit
 * - a file from the AI tool comes back with the right name in every row, excluded
 *   rows are added at the end, in the same session and with a saved key file
 * - full namesakes, also in the same job, are told apart by the employee number and
 *   each gets the right salary and number back; without a number the page warns
 * - no console errors
 * --shots also saves light, dark and 390x844 screenshots to ./shots
 */
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { chromium } = require("playwright-core");
const STR = require("./src/strings.js");
const { makeSample } = require("./src/sample.js");

const shots = process.argv.includes("--shots");
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed++; };

/** 4,000 rows: 3,980 in large groups and 20 one-off executives, named in others' comments. */
function bigTable(lang) {
  const s = makeSample(lang), head = s[0], L = "abcdefghij";
  const T = STR[lang];
  const surname = (i) => "Zh" + String(i).padStart(4, "0").split("").map((d) => L[d]).join("") + "ton";
  const top = new Set(Array.from({ length: 20 }, (_, j) => 100 + j * 190));
  const rows = [], topNames = [];
  for (let i = 0; i < 4000; i++) {
    const r = s[1 + (i % 4)].slice();
    r[0] = String(500000 + i);
    r[1] = `Oleg ${surname(i)}`;
    r[2] = s[1][2]; r[8] = s[1][8]; r[9] = String(100000 + (i % 700) * 100); r[11] = `b${i}@company.com`;
    r[12] = i % 3 ? "" : `${surname(100 + (i % 20) * 190)}: ok`;
    if (top.has(i)) { r[5] = `Top ${i}`; r[9] = String(3000000 + i); r[12] = ""; topNames.push(surname(i)); }
    rows.push(r);
  }
  return { csv: require("./src/engine.js").toCSV(head, rows, T.delimiter), topNames, head, rows, top };
}

/** The figures quoted on the method page, recomputed from the sample. */
const METHOD = {
  // Base salary in the English sample is annual, so the scenarios are not multiplied by 12.
  en: { pay: "Base salary", one: "Mark Collins", cfo: "Daniel Price", months: 1, sep: ",",
    all: (n) => `${n} employees`, parts: (a, b) => `${a} rows plus ${b} excluded`,
    step: (s) => `Remove ${s.name.toLowerCase()}\t${s.rows}` },
};
function methodNumbers(text, lang) {
  const M = METHOD[lang];
  const E = require("./src/engine.js");
  const [header, ...rows] = makeSample(lang);
  const T = STR[lang];
  const table = E.parseTable(E.toCSV(header, rows, ";"));
  const cols = E.analyse(table), opts = { k: 3, labels: T, codes: {} };
  const plan = E.suggestions(table, cols, opts);
  plan.forEach((s) => { cols[s.index].action = s.action; });
  const out = E.smallGroups(E.transform(table, cols, opts), cols, 3).members;
  const pay = header.findIndex((h) => h.startsWith(M.pay));
  const sum = (list) => list.reduce((a, r) => a + Number(r[pay]), 0);
  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, M.sep);
  const gone = rows.filter((r, i) => out.includes(i));
  const one = Number(rows.find((r) => r[1] === M.one)[pay]);
  const want = [M.all(rows.length), fmt(sum(rows)), fmt(sum(gone)), fmt(sum(rows) - sum(gone)),
    fmt(one), fmt(Math.round(one * M.months * 1.05)), fmt(Math.round(one * M.months * 1.1)), M.parts(rows.length - gone.length, gone.length),
    ...plan.map(M.step)];
  const lost = want.filter((w) => !text.includes(w));
  check(!lost.length && gone.some((r) => r[1] === M.cfo), `${lang}: figures on the method page match the sample${lost.length ? ": " + lost.join(" | ") : ""}`);
}

/** Codes are unique. */
function uniqueCodes() {
  const E = require("./src/engine.js");
  // Codes stay distinct and the draw ends even with a constant random source.
  const many = Array.from({ length: 5000 }, (x, i) => [`Person${i}`]);
  const m = E.transform({ header: ["Full name"], rows: many }, [{ index: 0, name: "Full name", type: "name", action: "pseudo" }], { labels: STR.en, codes: {}, random: () => 0.5 });
  check(new Set(m.key.map((k) => k[0])).size === 5000, "codes are unique");
}

/** Headers met in real exports get the right type; old Excel encodings are readable. */
function headersAndEncodings() {
  const E = require("./src/engine.js");
  const want = {
    name: ["Employee", "Employees", "Full name", "full_name", "Forename", "Given name", "Family name", "Employee name", "Name of employee", "Line manager", "Manager", "Manager name", "Supervisor", "ФИО", "Сотрудник", "Работник", "Руководитель", "Руководитель ФИО"],
    id: ["ID", "Employee ID", "employee_id", "Emp ID", "Staff number", "Payroll number", "Payroll ID", "Personnel no", "Manager ID", "Табельный номер", "Код сотрудника", "Номер работника"],
    taxid: ["NI number", "National ID", "National Insurance number", "ИНН"],
    quasi: ["Pay grade", "Pay band", "pay_band", "Salary band", "Pay group", "Base location", "Job title", "Department", "Department name", "Должность", "Грейд"],
    money: ["Base salary, EUR", "Annual bonus, EUR", "Base pay", "Position allowance", "Pay band minimum", "Оклад", "Премия"],
    text: ["Manager comment", "Employee notes", "Комментарий руководителя", "Комментарий"],
  };
  for (const [type, headers] of Object.entries(want)) {
    const wrong = headers.map((h) => [h, E.analyse({ header: [h], rows: [["x1"], ["y2"], ["x1"]] })[0].type]).filter((x) => x[1] !== type);
    check(!wrong.length, `headers recognised as ${type}${wrong.length ? ": " + wrong.map((x) => x.join(" -> ")).join(", ") : ""}`);
  }
  const other = ["Employee type", "Account Manager"].filter((h) => ["name", "id"].includes(E.analyse({ header: [h], rows: [["x"], ["y"]] })[0].type));
  check(!other.length, `other headers are not taken for names${other.length ? ": " + other.join(", ") : ""}`);
  const bytes = (list) => new Uint8Array(list).buffer;
  check(E.decodeBytes(bytes([0x4a, 0x6f, 0x73, 0xe9]), "windows-1252") === "José", "a Western European CSV keeps accented letters");
  check(E.decodeBytes(bytes([0xc8, 0xe2, 0xe0, 0xed]), "windows-1251") === "Иван", "a Cyrillic CSV is still readable");
  check(E.decodeBytes(new TextEncoder().encode("José Иван").buffer, "windows-1252") === "José Иван", "UTF-8 is read as UTF-8");
}

/** Full namesakes: one code per name and employee number, and the way back. */
function namesakes() {
  const E = require("./src/engine.js"), T = STR.en;
  const header = ["Employee ID", "Full name", "Job title", "Base salary", "Line manager", "Comment"];
  const boss = "Peter Hayes", ivan = "James Walker";
  const rows = [
    ["0017", ivan, "Warehouse Operative", "60000", boss, ""],
    ["0018", ivan, "Warehouse Operative", "71000", boss, "same bonus as Hayes"],
    ["0019", ivan, "Warehouse Operative", "82000", boss, ""],
    ["0020", "Anna Bennett", "Accountant", "90000", boss, "swap shifts with Walker"],
    ["0020", "Anna Bennett", "Cashier", "30000", boss, ""],
    ["0021", boss, "Director", "300000", "", ""],
  ];
  const run = (list, head, skip, change) => {
    const t = E.parseTable(E.toCSV(head, list, ";")), cols = E.analyse(t);
    if (change) change(cols);
    return E.transform(t, cols, { labels: T, codes: {}, skip });
  };
  const marker = "cut";
  const save = (r) => ({ key: r.key, header: r.header, removed: r.removed, idName: r.idName });
  const viaFile = (r) => E.parseKey(E.toCSV(["Code", "Original value", "Column", ...(r.idName ? [r.idName] : [])], E.keyRows(save(r), marker), ";"), marker);
  const answer = (r) => E.toCSV([...r.header, "x12"], r.rows.map((x) => [...x, String(x[r.header.indexOf("Base salary")] * 12)]).reverse(), ",");
  const triples = (t, num) => t.rows.map((x) => [num ? x[t.header.indexOf(num)] : "", x[t.header.indexOf("Full name")], x[t.header.indexOf("Base salary")]].join("|")).sort().join();
  const want = rows.map((x) => [x[0], x[1], x[3]].join("|")).sort().join();

  const r = run(rows, header);
  const at = r.header.indexOf("Full name"), code = r.rows.map((x) => x[at]);
  check(new Set(code.slice(0, 3)).size === 3, "namesakes in the same job get three different codes");
  check(code[3] === code[4], "one employee in two rows keeps one code");
  check(new Set(r.rows.slice(0, 5).map((x) => x[r.header.indexOf("Line manager")])).size === 1, "a manager keeps one code whatever the employee's number is");
  check(!/00(17|18|19|20|21)(?!\d)/.test(r.rows.map((x) => x.map((v) => v.replace(/^(EMP|ID)\d*-\d+$/, "")).join(";")).join("\n")) && !r.header.includes(header[0]), "employee numbers are not in the anonymised file");
  check(!r.header.includes("Comment"), "comments are removed by default");
  check(r.namesakes.told.join() === ivan && !r.namesakes.unclear.length, "namesakes with numbers raise no warning");

  for (const [when, skip] of [["nobody excluded", new Set()], ["two namesakes excluded", new Set([0, 2])]]) {
    const x = run(rows, header, skip);
    for (const [how, saved] of [["same session", save(x)], ["key file", viaFile(x)]]) {
      const back = E.restoreTable(answer(x), saved, { comma: true });
      check(triples(back, header[0]) === want, `namesakes, ${when}, ${how}: number, name and salary belong together`);
      check(back.header.filter((h) => h === header[0]).length === 1 && back.header.indexOf(header[0]) === back.header.indexOf("Full name") + 1, `namesakes, ${when}, ${how}: the number stands next to the name`);
    }
  }
  for (const action of ["keep", "pseudo"]) {
    const x = run(rows, header, new Set([1]), (cols) => { cols[0].action = action; });
    const back = E.restoreTable(answer(x), viaFile(x));
    check(triples(back, header[0]) === want && back.header.filter((h) => h === header[0]).length === 1, `number column set to "${action}": it is not added twice`);
  }
  // Codes inside a sentence, where no column can hold the number.
  const text = E.restoreTable(E.toCSV(["Finding"], [[`${code[0]} is below the range, ${code[3]} is within it`]], ";"), save(r));
  check(text.rows[0].join() === `${ivan} (0017) is below the range, Anna Bennett is within it`, `a namesake inside a sentence comes back with the number ("${text.rows[0].join()}")`);

  // No number, or a blank one: the page cannot know and says so.
  const bare = run(rows.map((x) => x.slice(1)), header.slice(1));
  check(bare.namesakes.unclear.length === 2 && bare.rows[0][0] === bare.rows[1][0], "without a number column repeated names are reported");
  const old = E.restoreTable(answer(bare), viaFile(bare));
  check(triples(old) === rows.map((x) => ["", x[1], x[3]].join("|")).sort().join() && !old.header.includes(header[0]), "a key without numbers still works and adds no column");
  const half = run(rows.map((x) => x.slice(1)), header.slice(1), new Set([0]));
  check(triples(E.restoreTable(answer(half), viaFile(half))) === rows.map((x) => ["", x[1], x[3]].join("|")).sort().join(), "an excluded row is not lost when a namesake in the same job stays in the file");
  const early = run(rows, header), late = Object.assign(save(early), { removed: [early.rows[0].map((v) => (v === "60000" ? "60 000,00" : v))] });
  check(E.restoreTable(answer(early), late).added === 0, "an excluded row that is already in the file is not added twice");
  const gap = run(rows.map((x, i) => (i === 1 ? ["", ...x.slice(1)] : x)), header);
  check(gap.namesakes.unclear.join() === ivan, "a namesake with a blank number is reported");
  const split = run([["Carter", "Paul"], ["Carter", "Adam"]], ["Surname", "First name"]);
  check(!split.namesakes.unclear.length, "same surname with another first name is not a namesake");
}

(async () => {
  uniqueCodes();
  namesakes();
  headersAndEncodings();
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" }) });
  for (const lang of ["en"]) {
    const T = STR[lang];
    const dir = path.join(__dirname, "..");
    const open = async () => {
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const requests = [], errors = [];
    page.on("request", (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) requests.push(u); });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

    return { ctx, page, requests, errors };
    };
    const behaviour = async () => {
    const { page, ctx, requests, errors } = await open();
    await page.goto(pathToFileURL(path.join(dir, "index.html")).href);
    await page.waitForTimeout(300);
    check(requests.length === 0, `${lang}: no requests on load`);

    check(await page.isVisible("#next") && !(await page.isVisible("#s2")), `${lang}: next steps are announced before a file is loaded`);

    // Real file input with the sample file.
    await page.setInputFiles("#file", path.join(dir, T.fileSample));
    await page.waitForTimeout(500);
    const status = await page.textContent("#status");
    check(status.startsWith(T.loaded.split("{")[0]) && status.includes("37"), `${lang}: file accepted (${status})`);
    check(!(await page.isVisible("#next")), `${lang}: the announcement goes away once the steps are open`);

    const rows = makeSample(lang);
    const names = rows.slice(1).map((r) => r[1]);
    const ids = rows.slice(1).map((r) => r[0]);
    const emails = rows.slice(1).map((r) => r[11]);
    const preview = await page.textContent("#preview");
    check(!names.some((n) => preview.includes(n)), `${lang}: no names in preview`);
    check(!emails.some((e) => preview.includes(e)), `${lang}: no emails in preview`);
    check(/EMP-\d{3}/.test(preview), `${lang}: codes in preview`);

    const dl = await Promise.all([page.waitForEvent("download"), page.click("#dlData")]).then(([d]) => d);
    const file = fs.readFileSync(await dl.path(), "utf8");
    check(!names.some((n) => file.includes(n)) && !ids.some((x) => new RegExp(`(^|[;,])${x}([;,]|$)`, "m").test(file)) && !emails.some((e) => file.includes(e)), `${lang}: downloaded file has no names, IDs or emails`);
    {
      const at = 12, col = rows[0][at], pick = page.locator("#cols select").nth(at);
      check(!file.split(/\r?\n/)[0].includes(col) && rows.slice(1).every((r) => !r[at] || !file.includes(r[at])), `${lang}: the comments column is not in the file`);
      const choices = await pick.locator("option").evaluateAll((o) => o.map((x) => x.value).join());
      check((await pick.inputValue()) === "drop" && choices === "drop,keep", `${lang}: comments are offered for removal (${choices})`);
      const plain = async () => (await page.textContent("#leaks")).replace(/\u00a0/g, " ").trim();
      const before = await plain(), warning = T.textWarn.replace("{col}", col);
      await pick.selectOption("keep");
      check(!before.includes(warning) && (await plain()).includes(warning), `${lang}: comments kept as is show a warning`);
      await pick.selectOption("drop");
      check((await plain()) === before, `${lang}: the warning goes away once comments are removed`);
    }
    check(!/\+\d[\d\s-]{8,}/.test(file), `${lang}: no phone numbers in file`);

    // The file is for calculations: every amount must arrive exactly as it was.
    // Parsed as CSV: a header with a comma in it ("Base salary, EUR") is quoted in the English file.
    const parsed = require("./src/engine.js").parseTable(file, T.delimiter), lines = [parsed.header, ...parsed.rows];
    for (const i of [9, 10]) {
      const j = lines[0].indexOf(rows[0][i]);
      check(j >= 0 && lines.length === rows.length && lines.every((l, n) => l[j] === rows[n][i]), `${lang}: amounts unchanged in the file (${rows[0][i]})`);
    }
    check(!(await page.$('#cols option[value="round"], #cols option[value="index"]')), `${lang}: no option alters an amount`);

    check(await page.locator("#s4 button").count() === 3, `${lang}: step 4 offers the file, its copy and the key only`);

    const verdict = await page.textContent("#verdict");
    const before = parseInt(verdict, 10);
    check(before > 0, `${lang}: small-group check reports ${before} rows`);
    const shown = (await page.locator("#groups .group span").allTextContents()).flatMap((s) => s.split(" · "));
    check(shown.length > 0 && shown.every((s) => /\p{L}/u.test(s)) && !(await page.$("#s3 input")), `${lang}: every number in a small group is named, no group size field`);
    if (await page.$("#applyPlan")) {
      await page.click("#applyPlan");
      await page.waitForTimeout(300);
      const after = parseInt(await page.textContent("#verdict"), 10) || 0;
      check(after < before, `${lang}: plan lowers rows in small groups ${before} -> ${after}`);
    } else check(false, `${lang}: plan button present`);

    // Excluding recognisable people. Only offered here once the plan is applied.
    {
      const save = async (id) => {
        const d = await Promise.all([page.waitForEvent("download"), page.click(id)]).then(([x]) => x);
        return fs.readFileSync(await d.path(), "utf8").replace(/^\uFEFF/, "").trim().split(/\r?\n/);
      };
      const plain = (lines) => lines.slice(1).map((l) => l.replace(/EMP-\d+/g, "#")).sort();
      const num = async () => parseInt((await page.textContent("#cutRows")).match(/\d+/)[0], 10);
      const full = await save("#dlData");
      const n = await num();
      check(n === parseInt(await page.textContent("#verdict"), 10), `${lang}: the exclude button names the same number as the check (${n})`);
      await page.click("#cutRows");
      const cut = await save("#dlData");
      check(cut.length === full.length - n, `${lang}: kept ${cut.length - 1} + excluded ${n} = ${full.length - 1} rows`);
      const rest = plain(full);
      check(plain(cut).every((l) => { const i = rest.indexOf(l); if (i < 0) return false; rest.splice(i, 1); return true; }) && rest.length === n, `${lang}: excluding changes nothing in the remaining rows`);
      check(!(await page.$("#cutRows")) && !!(await page.$("#verdict .ok")), `${lang}: no small groups left after excluding`);
      check((await page.textContent("#cutNote")).includes(`${n}`), `${lang}: step 4 warns that totals exclude ${n} rows`);
      const first = page.locator("#cols select").first(), was = await first.inputValue();
      await first.selectOption("keep"); await first.selectOption(was);
      check((await save("#dlData")).length === cut.length, `${lang}: changing a column does not bring anyone back`);
      await page.click("#cutUndo");
      check(plain(await save("#dlData")).join() === plain(full).join() && !(await page.$("#cutNote *")), `${lang}: undo restores the full file`);

      // 4,000 rows with 20 executives, offered straight away.
      const big = bigTable(lang);
      let t0 = Date.now();
      await page.setInputFiles("#file", { name: "big.csv", mimeType: "text/csv", buffer: Buffer.from(big.csv) });
      await page.waitForFunction(() => document.querySelector("#status").textContent.includes("4000"), null, { timeout: 60000 });
      const took = Date.now() - t0;
      check(took < 10000, `${lang}: 4,000 rows processed in ${(took / 1000).toFixed(1)} s`);
      check(!!(await page.$("#applyPlan")) && (await num()) === 20, `${lang}: 20 of 4,000 can be excluded without touching the columns`);
      await page.click("#cutRows");
      const out = await save("#dlData"), body = out.join("\n");
      check(out.length === 3981, `${lang}: 3,980 rows left (${out.length - 1})`);
      // Codes are random numbers of the same length as these salaries, so they are taken out first.
      const leaks = (text) => /Top \d/.test(text) || /300\d{4}/.test(text.replace(/[A-Z]+\d*-\d+/g, ""));
      check(leaks(big.csv) && !leaks(body), `${lang}: no excluded job or salary in the file`);
      check(!big.topNames.some((x) => body.includes(x)), `${lang}: no excluded name in the file, comments included`);
      await page.setInputFiles("#file", path.join(dir, T.fileSample));
      await page.waitForTimeout(300);
      check(!(await page.$("#cutUndo")) && (await save("#dlData")).length === rows.length, `${lang}: a new file starts with nobody excluded`);
    }

    // Names back into the file from the AI tool: file in, file out.
    {
      const E = require("./src/engine.js");
      const nb = (s) => s.replace(/\u00a0/g, " ");
      const grab = async (id) => {
        const d = await Promise.all([page.waitForEvent("download"), page.click(id)]).then(([x]) => x);
        return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), "utf8") };
      };
      const give = async (id, name, text) => {
        await page.setInputFiles(id, { name, mimeType: "text/csv", buffer: Buffer.isBuffer(text) ? text : Buffer.from(text) });
        await page.waitForTimeout(250);
      };
      const said = async () => nb(await page.textContent("#restoreStatus"));
      const start = (s) => s.split("{")[0];

      await page.click("#applyPlan");
      const cutN = parseInt((await page.textContent("#cutRows")).match(/\d+/)[0], 10);
      await page.click("#cutRows");
      const data = E.parseTable((await grab("#dlData")).text);
      const keyFile = (await grab("#dlKey")).text;
      // What the AI tool sends back: commas, no BOM, rows reordered, two columns added.
      const extra = ["Payroll 12m, base", "Payroll 12m, +10%"];
      const amount = data.header.indexOf(rows[0][9]);
      const answerRows = data.rows.map((r) => [...r, String(r[amount] * 12), String((r[amount] * 13.2).toFixed(1))]).reverse();
      const answer = E.toCSV([...data.header, ...extra], answerRows, ",");

      // Settings changed after the download must not swap people around.
      await page.click("#cutUndo");
      const sel = page.locator("#cols select").first(), was = await sel.inputValue();
      await sel.selectOption("keep"); await sel.selectOption(was);

      const verify = async (when) => {
        await give("#answerFile", "answer.csv", answer);
        check(await page.isVisible("#restore") && !(await page.$("#restoreStatus .warn")), `${lang}: file from the AI tool accepted, ${when} (${await said()})`);
        const got = await grab("#restore");
        check(got.name === T.fileAnswer && got.text.startsWith("\uFEFF"), `${lang}: ${when}: saved as ${got.name}, Excel reads its encoding`);
        const out = E.parseTable(got.text);
        const col = (h) => out.header.indexOf(h);
        const nameAt = col(rows[0][1]), payAt = col(rows[0][9]), x = extra.map(col);
        const kept = out.rows.slice(0, answerRows.length), back = out.rows.slice(answerRows.length);
        const pair = (n, p) => `${n}|${p}`;
        const source = rows.slice(1).map((r) => pair(r[1], r[9]));
        check(out.rows.length === rows.length - 1 && back.length === cutN, `${lang}: ${when}: ${kept.length} rows + ${back.length} excluded = ${out.rows.length}`);
        check(out.rows.map((r) => pair(r[nameAt], r[payAt])).sort().join() === source.sort().join(), `${lang}: ${when}: every name stands next to its own salary, nobody lost or doubled`);
        const numAt = col(rows[0][0]);
        const triple = (n, m, p) => `${n}|${m}|${p}`;
        check(numAt === nameAt + 1 && out.rows.map((r) => triple(r[numAt], r[nameAt], r[payAt])).sort().join() === rows.slice(1).map((r) => triple(r[0], r[1], r[9])).sort().join(), `${lang}: ${when}: the employee number stands next to the name and fits it, full namesakes included`);
        check(kept.every((r, i) => r[payAt] === answerRows[i][amount]) && back.every((r) => x.every((i) => r[i] === "")) && kept.every((r) => x.every((i) => r[i] !== "")), `${lang}: ${when}: excluded rows are last, new columns are blank only for them`);
        if (T.delimiter === ";") check(kept.every((r, i) => r[x[1]] === answerRows[i][answerRows[i].length - 1].replace(".", ",")), `${lang}: ${when}: decimals use a comma, so Excel reads numbers`);
        check(!/EMP-\d/.test(got.text), `${lang}: ${when}: no codes left`);
      };
      await verify("same session");

      await page.reload();
      await page.click("#sample");
      await give("#answerFile", "answer.csv", answer);
      check(await said() === nb(T.noKey) && !(await page.isVisible("#restore")), `${lang}: after a reload the page asks for the key, never guesses names`);
      await give("#keyFile", "wrong.csv", fs.readFileSync(path.join(dir, T.fileSample)));
      check(nb(await page.textContent("#keyStatus")) === nb(T.keyBad), `${lang}: a file that is not a key is refused`);
      await give("#keyFile", "key.csv", keyFile);
      check(await page.isVisible("#restore"), `${lang}: a key loaded after the answer is used at once`);
      await verify("after a reload, with the key file");

      await give("#answerFile", "a.csv", E.toCSV(["ID", "Pay"], [["EMP-998", "1"], ["EMP-999", "2"]], ";"));
      check((await said()).startsWith(start(T.restoredUnknown)) && !(await page.isVisible("#restore")), `${lang}: codes from another key are reported, no file offered`);
      // The same list anonymised again: its key must not fit the earlier file.
      await page.reload();
      await page.click("#sample");
      const otherKey = (await grab("#dlKey")).text;
      await page.reload();
      await give("#keyFile", "other.csv", otherKey);
      await give("#answerFile", "answer.csv", answer);
      check((await said()).includes(start(T.restoredUnknown)) && !(await page.isVisible("#restore")), `${lang}: a key from another table never returns names`);
      await give("#answerFile", "a.csv", "A;B\n1;2\n");
      check(await said() === nb(T.restoredNone) && !(await page.isVisible("#restore")), `${lang}: a file without codes is reported`);
      await give("#answerFile", "a.xlsx", Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 6, 0]));
      check(await said() === nb(T.answerBad) && !(await page.isVisible("#restore")), `${lang}: a workbook instead of CSV is refused`);
      check(!(await page.$("#s5 textarea")), `${lang}: no paste field in step 5`);
    }

    // Large sums in a pay column are not phones; a real phone or email there still warns.
    {
      const E = require("./src/engine.js");
      const pay = rows[0].findIndex((h) => /^Base/.test(h));
      const shown = async (value) => {
        const body = rows.slice(1).map((r, i) => (i ? r : r.map((v, j) => (j === pay ? value : v))));
        await page.setInputFiles("#file", { name: "pay.csv", mimeType: "text/csv", buffer: Buffer.from(E.toCSV(rows[0], body, T.delimiter)) });
        await page.waitForTimeout(150);
        return (await page.textContent("#leaks")).trim();
      };
      check(pay >= 0, `${lang}: the sample has a base pay column`);
      for (const v of ["120000000", " 120 000 000,50 ", "1 234 567,89", "1\u00a0234\u00a0567", "104166.666666667", "1 234 567 ₽"]) {
        const text = await shown(v);
        check(text === "", `${lang}: the sum "${v}" is not taken for a phone`);
      }
      for (const v of ["+7 916 123-45-67", "89161234567", "a.b@company.example"]) {
        const text = (await shown(v)).replace(/\u00a0/g, " ");
        check(text.includes("(1)") && text.endsWith(T.leakWarn.split("({n}).")[1].trim()), `${lang}: a contact in the pay column still warns (${v})`);
      }
    }

    // Repeated names: silent with employee numbers, a warning without them.
    {
      const E = require("./src/engine.js");
      const warned = async () => (await page.textContent("#leaks")).replace(/\u00a0/g, " ").includes(T.twinsWarn.split("{")[0].replace(/\u00a0/g, " "));
      await page.setInputFiles("#file", path.join(dir, T.fileSample));
      await page.waitForTimeout(300);
      const quiet = !(await warned());
      const bare = E.toCSV(rows[0].slice(1), rows.slice(1).map((r) => r.slice(1)), T.delimiter);
      await page.setInputFiles("#file", { name: "bare.csv", mimeType: "text/csv", buffer: Buffer.from(bare) });
      await page.waitForTimeout(300);
      check(quiet && await warned(), `${lang}: repeated names raise a warning only without employee numbers`);
    }

    // Theme button: auto, light, dark. The method link leads to a page that exists.
    {
      const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
      const seen = [await dark()];
      for (let i = 0; i < 3; i++) { await page.click("#theme"); seen.push(await dark()); }
      check(seen.join() === "false,false,true,false", `${lang}: theme button goes auto, light, dark, auto`);
      check(fs.existsSync(path.join(dir, await page.getAttribute(".source a", "href"))), `${lang}: the method page is in place`);
    }

    // Wrong files get a plain message and no steps; a good file afterwards still works.
    const good = fs.readFileSync(path.join(dir, T.fileSample));
    const zip = Buffer.from([0x50, 0x4b, 3, 4, 20, 0, 6, 0, 8, 0, 0, 0]);
    for (const [name, buffer, message] of [
      ["pay.xlsx", zip, T.readError], ["pay.csv", zip, T.readError], ["pay.txt", good, T.readError],
      ["empty.csv", Buffer.from(""), T.empty], ["header.csv", Buffer.from("A;B\n"), T.empty],
    ]) {
      await page.setInputFiles("#file", { name, mimeType: "application/octet-stream", buffer });
      await page.waitForTimeout(200);
      const said = (await page.textContent("#status")).replace(/\u00a0/g, " ");
      check(said === message && !(await page.isVisible("#s2")) && await page.isVisible("#next"), `${lang}: ${name} (${buffer.length} bytes) refused with a clear message`);
    }
    await page.setInputFiles("#file", path.join(dir, T.fileSample));
    await page.waitForTimeout(300);
    check((await page.textContent("#status")).includes("37") && await page.isVisible("#s2"), `${lang}: a good file loads after a refused one`);
    check(!(await page.$("#s1 textarea")), `${lang}: no paste field in step 1`);

    check(requests.length === 0, `${lang}: no requests after all actions${requests.length ? ": " + requests.join(", ") : ""}`);
    check(errors.length === 0, `${lang}: no console errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await ctx.close();

    };
    const layout = async () => {
    const { page, ctx } = await open();
    await page.goto(pathToFileURL(path.join(dir, "index.html")).href);
    {
      const asked = [];
      page.on("request", (r) => { if (!r.url().startsWith("file:")) asked.push(r.url()); });
      await page.goto(pathToFileURL(path.join(dir, "method.html")).href);
      for (const width of [360, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        check(over <= 0, `en: method page fits ${width}px`);
      }
      check(!asked.length, "en: method page makes no requests");
      methodNumbers(await page.evaluate(() => document.querySelector("main").innerText), "en");
      if (shots) for (const [name, width, colorScheme] of [["light", 1280, "light"], ["dark", 1280, "dark"], ["390", 390, "light"]]) {
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme });
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(__dirname, "shots", `method-en-${name}.png`), fullPage: true });
      }
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(pathToFileURL(path.join(dir, "index.html")).href);
      await page.setViewportSize({ width: 1280, height: 900 });
    }

    if (shots) {
      fs.mkdirSync(path.join(__dirname, "shots"), { recursive: true });
      await page.click("#sample");
      await page.waitForTimeout(300);
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(__dirname, "shots", `${lang}-light.png`), fullPage: true });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(__dirname, "shots", `${lang}-dark.png`), fullPage: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(__dirname, "shots", `${lang}-390.png`), fullPage: false });
      // Horizontal overflow on a phone breaks the layout.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(overflow <= 0, `${lang}: no horizontal scroll at 390px (${overflow}px)`);
    }
    await ctx.close();
    };
    // Independent halves, each in its own context.
    await Promise.all([behaviour(), layout()]);
  }
  await browser.close();
  console.log(failed ? `${failed} check(s) failed` : "all checks passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

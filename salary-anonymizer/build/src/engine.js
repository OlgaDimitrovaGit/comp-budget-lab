/* Anonymiser engine: parsing, column detection, transformations, small-group
 * check and re-identification. No DOM and no network: the page and the Node
 * checks share this file, so what the checks prove is what the page runs.
 */
(function (root) {
  "use strict";

  // ---------- parsing ----------

  function detectDelimiter(text) {
    const first = text.split(/\r?\n/).find((l) => l.trim()) || "";
    let best = ",", bestCount = -1;
    for (const d of ["\t", ";", ",", "|"]) {
      let count = 0, q = false;
      for (const ch of first) {
        if (ch === '"') q = !q;
        else if (ch === d && !q) count++;
      }
      if (count > bestCount) { best = d; bestCount = count; }
    }
    return best;
  }

  function parseTable(text, delimiter) {
    text = text.replace(/^﻿/, "");
    const d = delimiter || detectDelimiter(text);
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
        } else cell += ch;
      } else if (ch === '"' && cell === "") q = true;
      else if (ch === d) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += ch;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    const clean = rows.filter((r) => r.some((c) => c.trim() !== ""));
    if (!clean.length) return { header: [], rows: [], delimiter: d };
    const width = Math.max(...clean.map((r) => r.length));
    const pad = (r) => { const x = r.map((c) => c.trim()); while (x.length < width) x.push(""); return x; };
    const header = pad(clean[0]).map((h, i) => h || `#${i + 1}`);
    return { header, rows: clean.slice(1).map(pad), delimiter: d };
  }

  /** UTF-8 first; an older Excel CSV is read in the fallback encoding of the page's language. */
  function decodeBytes(buf, fallback) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder(fallback || "windows-1251").decode(buf); }
  }

  function toCSV(header, rows, d) {
    const esc = (v) => {
      v = v == null ? "" : String(v);
      return /["\n\r]/.test(v) || v.includes(d) ? '"' + v.replace(/"/g, '""') + '"' : v;
    };
    return [header, ...rows].map((r) => r.map(esc).join(d)).join("\r\n") + "\r\n";
  }

  // ---------- detection ----------

  const RX = {
    email: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    phone: /\+?\d[\d\s().-]{7,}\d/g,
    snils: /\b\d{3}-\d{3}-\d{3}[\s-]\d{2}\b/g,
  };

  // Header patterns, both languages. Order matters: the first match wins.
  const HEADER_RULES = [
    ["id", /(таб\.?\s*(№|номер|н)|табельн|^id$|\b(employee|emp|staff|personnel|payroll|worker|manager|supervisor)\s*(id|no|number|code)\b|(номер|код) (сотрудника|работника))/i],
    ["birth", /(рожд|birth|^dob$)/i],
    ["hire", /(при[её]м|hire|start date|дата начала|joining)/i],
    ["name", /(фио|ф\.и\.о|фамилия|^имя|отчество|сотрудник$|^сотрудник|^работник$|^руководитель$|^name$|^(employee|worker)s?$|name of (the )?employee|surname|forename|\b(full|first|last|middle|given|family|legal|preferred|employee|staff|worker|manager|supervisor)('s)?\s*name|^((line|direct|reporting)\s*)?(manager|supervisor)$)/i],
    ["email", /(e-?mail|почта)/i],
    ["phone", /(телефон|phone|mobile|^моб)/i],
    ["snils", /снилс/i],
    ["taxid", /(^инн$|инн\b|tax\s*id|\bssn\b|national\s*(insurance|id)|\bni\s*(no|number)\b|\bnin\b|паспорт|passport|\bdni\b|\bnie\b)/i],
    ["address", /(адрес|address|улица|street|postcode|индекс\s*почт)/i],
    ["gender", /^(пол|gender|sex)$/i],
    ["age", /^(возраст|age)$/i],
    ["text", /(коммент|примечан|comment|note|remark|описан)/i],
    // "Pay grade" and "Base location" describe a group of people, not an amount.
    ["quasi", /(\b(pay|salary|wage|compensation)\s*(grade|band|group|level|scale)$|^base\s*(location|city|office|country|site)$)/i],
    ["money", /(оклад|зарплат|^зп|премия|бонус|доход|ставк|фот|надбавк|доплат|salary|\bpay\b|bonus|\bbase\b|wage|compensation|income|allowance|\bctc\b)/i],
    ["quasi", /(подразд|отдел|департамент|дирекц|должност|позици|грейд|разряд|город|филиал|регион|юрлиц|юр\.\s*лиц|офис|department|division|\bunit\b|position|\bjob\b|title|grade|level|band|city|location|office|entity|country|site)/i],
  ];

  function isDate(v) {
    return /^\d{1,2}[./-]\d{1,2}[./-]\d{2,4}$/.test(v) || /^\d{4}-\d{1,2}-\d{1,2}$/.test(v);
  }

  function parseNumber(v) {
    if (v == null) return NaN;
    let s = String(v).replace(/[\s  ]/g, "").replace(/[^\d.,-]/g, "");
    if (!s) return NaN;
    if (s.includes(",") && s.includes(".")) {
      s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
    } else if (s.includes(",")) {
      const parts = s.split(",");
      s = parts.length === 2 && parts[1].length !== 3 ? parts.join(".") : parts.join("");
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function share(values, test) {
    const v = values.filter((x) => x !== "");
    if (!v.length) return 0;
    return v.filter(test).length / v.length;
  }

  /** System exports write headers as employee_id: read them as words. */
  function plainTitle(name) { return name.replace(/_+/g, " ").trim(); }

  function detectColumn(name, values) {
    const title = plainTitle(name);
    for (const [type, rx] of HEADER_RULES) if (rx.test(title)) return type;
    const one = (rx) => (x) => { rx.lastIndex = 0; const m = x.match(rx); return !!m && m[0].length >= x.length * 0.6; };
    if (share(values, one(RX.email)) > 0.5) return "email";
    if (share(values, one(RX.snils)) > 0.5) return "snils";
    if (share(values, one(RX.phone)) > 0.5) return "phone";
    if (share(values, isDate) > 0.7) return "date";
    if (share(values, (x) => !Number.isNaN(parseNumber(x)) && /\d/.test(x)) > 0.8) return "number";
    if (share(values, (x) => x.length > 40) > 0.3) return "text";
    return "other";
  }

  const DEFAULT_ACTION = {
    id: "pseudo", name: "pseudo", email: "drop", phone: "drop", snils: "drop", taxid: "drop",
    address: "drop", birth: "ageband", hire: "year", date: "year", gender: "keep", age: "ageband",
    text: "drop", money: "keep", quasi: "keep", number: "keep", other: "keep",
  };

  // Which actions make sense for a column type; the first is the default.
  const ACTIONS_FOR = {
    id: ["pseudo", "drop", "keep"],
    name: ["pseudo", "drop", "keep"],
    email: ["drop", "pseudo", "keep"],
    phone: ["drop", "keep"],
    snils: ["drop", "keep"],
    taxid: ["drop", "keep"],
    address: ["drop", "rare", "keep"],
    birth: ["ageband", "year", "drop", "keep"],
    hire: ["year", "drop", "keep"],
    date: ["year", "keep", "drop"],
    age: ["ageband", "keep", "drop"],
    gender: ["keep", "drop"],
    text: ["drop", "keep"],
    // Amounts stay exact or leave: the file is made for calculations.
    money: ["keep", "drop"],
    number: ["keep", "drop"],
    quasi: ["keep", "rare", "drop"],
    other: ["keep", "rare", "drop"],
  };

  // Columns that, with others, can point at one person even without a name.
  const QUASI_TYPES = new Set(["quasi", "gender", "birth", "hire", "date", "age", "address", "other"]);

  function analyse(table) {
    const cols = table.header.map((name, i) => {
      const values = table.rows.map((r) => r[i]);
      const type = detectColumn(name, values);
      const example = values.find((v) => v !== "") || "";
      return { index: i, name, type, action: DEFAULT_ACTION[type], actions: ACTIONS_FOR[type], example };
    });
    // One code per person reads better than two: with a name column present,
    // the employee ID is removed by default (it can still be switched to a code).
    if (cols.some((c) => c.type === "name")) cols.forEach((c) => { if (c.type === "id") c.action = "drop"; });
    return cols;
  }

  // ---------- transformations ----------

  function parseDate(v) {
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
    if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(v);
    if (m) {
      let y = +m[3];
      if (y < 100) y += y > 40 ? 1900 : 2000;
      return { y, m: +m[2], d: +m[1] };
    }
    return null;
  }

  function ageAt(dob, ref) {
    let a = ref.getFullYear() - dob.y;
    if (ref.getMonth() + 1 < dob.m || (ref.getMonth() + 1 === dob.m && ref.getDate() < dob.d)) a--;
    return a;
  }

  function band(age) {
    if (age < 25) return "<25";
    if (age < 35) return "25-34";
    if (age < 45) return "35-44";
    if (age < 55) return "45-54";
    return "55+";
  }

  function shuffled(arr, random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function escapeRx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /**
   * Which column names the employee and which one tells full namesakes apart. A
   * manager's name is never paired with the employee's number. A name split into
   * surname and first name columns is compared as a whole (parts).
   */
  function whoIsWho(columns) {
    const own = (c) => !/руковод|начальник|менеджер|manager|supervisor/i.test(c.name);
    const names = columns.filter((c) => c.type === "name" && own(c));
    const person = names[0] || null;
    const part = /^(фамилия|имя|отчество|surname|forename|(first|last|middle|given|family)\s*name)$/i;
    const isPart = (c) => part.test(plainTitle(c.name));
    const parts = !person ? [] : isPart(person) ? names.filter(isPart) : [person];
    return { person, parts, number: columns.find((c) => c.type === "id" && own(c)) || null };
  }

  /** Names met in several rows: told apart by the employee number, or not (unclear). */
  function sameNames(table, who) {
    const seen = new Map();
    table.rows.forEach((r) => {
      const name = who.parts.map((c) => r[c.index]).filter(Boolean).join(" ");
      if (!name) return;
      if (!seen.has(name)) seen.set(name, []);
      seen.get(name).push(who.number ? r[who.number.index] : "");
    });
    const told = [], unclear = [];
    seen.forEach((numbers, name) => {
      if (numbers.length < 2) return;
      if (numbers.includes("")) unclear.push(name);
      else if (new Set(numbers).size > 1) told.push(name);
    });
    return { told, unclear };
  }

  /**
   * Applies the chosen actions. opts: { k, labels, random, today, skip, codes }.
   * Returns the new table, the key (code, original, column and, for employees, their
   * number), the skipped rows in the same layout (removed) and a report.
   * An employee is a name plus the employee number, even when the number column is
   * removed: full namesakes, also in the same job, get different codes.
   * codes: an object kept by the caller for one loaded table. Codes drawn once stay
   * the same on every later run, so a file saved earlier never gets other people's
   * names back.
   */
  function transform(table, columns, opts) {
    const k = opts.k || 3;
    const random = opts.random || Math.random;
    const today = opts.today || new Date();
    const L = opts.labels;
    const out = table.rows.map(() => []);
    const header = [];
    const key = [];
    const report = [];

    const who = whoIsWho(columns);
    const paired = (c) => c === who.person && who.number;
    const idOf = (c, r) => (r[c.index] !== "" && paired(c) && r[who.number.index] ? `${r[c.index]}\u0001${r[who.number.index]}` : r[c.index]);

    const codeMaps = {};
    const cache = opts.codes || {};
    const used = new Set(Object.values(cache).map((x) => x.prefix));
    columns.forEach((c) => {
      if (c.action !== "pseudo") return;
      if (!cache[c.index]) cache[c.index] = drawCodes(c);
      const map = cache[c.index].map;
      codeMaps[c.index] = map;
      map.forEach((code, id) => {
        const [orig, number] = id.split("\u0001");
        key.push(who.number ? [code, orig, c.name, number || ""] : [code, orig, c.name]);
      });
    });
    function drawCodes(c) {
      const uniq = [...new Set(table.rows.map((r) => idOf(c, r)).filter((v) => v !== ""))];
      let prefix = c.type === "name" ? "EMP" : c.type === "id" ? "ID" : "X";
      for (let n = 2; used.has(prefix); n++) prefix = prefix.replace(/\d*$/, "") + n;
      used.add(prefix);
      // Numbers are drawn from a range a thousand times wider than the list. With
      // 1, 2, 3 every table would share its codes, and the key of another table
      // would quietly return other people's names.
      const low = 10 ** Math.min(6, Math.max(4, String(uniq.length * 1000).length - 1));
      const span = low * 9;
      const map = new Map(), taken = new Set();
      shuffled(uniq, random).forEach((v) => {
        let n = Math.floor(random() * span);
        while (taken.has(n)) n = (n + 1) % span;
        taken.add(n);
        map.set(v, `${prefix}-${low + n}`);
      });
      return { prefix, map };
    }

    let namesakes = { told: [], unclear: [] };

    columns.forEach((c) => {
      const vals = table.rows.map((r) => r[c.index]);
      if (c.action === "drop") { report.push([c.name, L.rDrop]); return; }
      header.push(c.name);
      let col;
      let note = L.rKeep;
      if (c.action === "pseudo") {
        col = table.rows.map((r) => (r[c.index] === "" ? "" : codeMaps[c.index].get(idOf(c, r))));
        note = L.rPseudo.replace("{n}", codeMaps[c.index].size);
        if (c === who.person) {
          namesakes = sameNames(table, who);
          if (namesakes.told.length) note += L.rTwins.replace("{n}", namesakes.told.length);
        }
      } else if (c.action === "year") {
        col = vals.map((v) => { const d = parseDate(v); return d ? String(d.y) : v ? "?" : ""; });
        note = L.rYear;
      } else if (c.action === "ageband") {
        col = vals.map((v) => {
          if (v === "") return "";
          const d = parseDate(v);
          if (d) return band(ageAt(d, today));
          const n = parseNumber(v);
          return Number.isNaN(n) ? "?" : band(n);
        });
        note = L.rAgeband;
      } else if (c.action === "rare") {
        const counts = new Map();
        vals.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
        let merged = 0;
        col = vals.map((v) => { if (v !== "" && counts.get(v) < k) { merged++; return L.other; } return v; });
        note = L.rRare.replace("{n}", merged).replace("{k}", k);
      } else {
        col = vals.slice();
      }
      col.forEach((v, i) => out[i].push(v));
      report.push([c.name, note]);
    });

    // Excluded rows leave last: codes and rare values are counted over
    // the whole table, so excluding someone changes nothing in the other rows.
    const source = table.rows.map((r, i) => i).filter((i) => !(opts.skip && opts.skip.has(i)));
    if (source.length < out.length) report.push([L.rCut, L.rCutNote.replace("{n}", out.length - source.length)]);
    const kept = new Set(source);
    return { header, rows: source.map((i) => out[i]), removed: out.filter((r, i) => !kept.has(i)), source, key, report, namesakes, idName: who.number ? who.number.name : "" };
  }

  // A sum, not a phone: up to 9 digits in a row or digits grouped by three, then
  // decimals and a currency sign. Ten and more digits in a row may be a phone.
  const AMOUNT = /^\s*-?(\d{1,9}|\d{1,3}([\s.,'’]\d{3}){1,3})([.,]\d+)?\s*(₽|руб\.?|р\.|[$€£]|[A-Z]{3})?\s*$/i;

  /** Leaks left in kept columns: contacts (their count), direct identifiers (-1), comments (-2). */
  function leaks(table, columns) {
    const found = [];
    columns.forEach((c) => {
      if (c.action !== "keep" && c.action !== "rare") return;
      let n = 0;
      table.rows.forEach((r) => {
        const v = r[c.index] || "";
        if (["money", "number"].includes(c.type) && AMOUNT.test(v)) return;
        [RX.email, RX.snils, RX.phone].forEach((rx) => { rx.lastIndex = 0; if (rx.test(v)) n++; });
      });
      if (n && !["email", "phone", "snils"].includes(c.type)) found.push([c.name, n]);
      if (["id", "name", "email", "phone", "snils", "taxid", "address"].includes(c.type)) found.push([c.name, -1]);
      if (c.type === "text") found.push([c.name, -2]);
    });
    return found;
  }

  /** Groups smaller than k over the kept quasi-identifying columns of the result.
   *  members: row numbers, in the original table, of everyone in those groups. */
  function smallGroups(result, columns, k) {
    const kept = columns.filter((c) => c.action !== "drop");
    const idx = [];
    kept.forEach((c, i) => {
      if (QUASI_TYPES.has(c.type) && ["keep", "rare", "year", "ageband"].includes(c.action)) idx.push(i);
    });
    if (!idx.length) return { columns: [], groups: [], rows: 0, members: [] };
    const counts = new Map();
    const keys = result.rows.map((r) => idx.map((i) => r[i]).join("\u0001"));
    keys.forEach((key) => counts.set(key, (counts.get(key) || 0) + 1));
    const members = result.source.filter((row, i) => counts.get(keys[i]) < k);
    const groups = [];
    let rows = 0;
    counts.forEach((n, key) => { if (n < k) { groups.push({ values: key.split("\u0001"), n }); rows += n; } });
    groups.sort((a, b) => a.n - b.n || a.values.join().localeCompare(b.values.join()));
    return { columns: idx.map((i) => result.header[i]), groups, rows, members };
  }

  /**
   * Greedy plan: drop or merge rare values, one at a time, the kept quasi column that removes the
   * most rows from small groups, until none are left or nothing helps.
   * Returns [{ index, name, action, rows }] where rows is what remains after the step.
   */
  function suggestions(table, columns, opts) {
    const fixed = Object.assign({}, opts, { random: () => 0.5 });
    const count = (cols) => smallGroups(transform(table, cols, fixed), cols, opts.k).rows;
    // Only the columns the check looks at: codes and comments don't affect groups.
    let cols = columns.filter((c) => QUASI_TYPES.has(c.type)).map((c) => Object.assign({}, c));
    let current = count(cols);
    const steps = [];
    while (current > 0 && steps.length < 6) {
      let best = null;
      cols.forEach((c, i) => {
        if (!QUASI_TYPES.has(c.type) || c.action === "drop") return;
        // "rare" keeps the column readable, so it wins a tie with "drop".
        const tries = (c.actions || []).includes("rare") && c.action !== "rare" ? ["rare", "drop"] : ["drop"];
        tries.forEach((action) => {
          const alt = cols.map((x, j) => (j === i ? Object.assign({}, x, { action }) : x));
          const rows = count(alt);
          if (rows < current && (!best || rows < best.rows)) best = { index: c.index, name: c.name, action, rows, cols: alt };
        });
      });
      if (!best) break;
      steps.push({ index: best.index, name: best.name, action: best.action, rows: best.rows });
      cols = best.cols;
      current = best.rows;
    }
    return steps;
  }

  /** Returns text => { text, replaced, unknown } that puts originals back. */
  function codeReader(key) {
    const map = new Map(key.map(([code, orig]) => [code, orig]));
    const prefixes = [...new Set(key.map(([code]) => code.replace(/-\d+$/, "")))];
    if (!prefixes.length) return (text) => ({ text, replaced: 0, unknown: 0 });
    const rx = new RegExp(`\\b(?:${prefixes.map(escapeRx).join("|")})-\\d+\\b`, "g");
    return (text) => {
      let replaced = 0, unknown = 0;
      text = text.replace(rx, (code) => {
        if (!map.has(code)) { unknown++; return code; }
        replaced++;
        return map.get(code);
      });
      return { text, replaced, unknown };
    };
  }

  const CODE = /^(?:EMP|ID|X)\d*-\d+$/;
  const same = (h) => h.toLowerCase().replace(/[\s\u00a0]+/g, " ").trim();

  /**
   * The table that came back from the AI tool, with names, plus the rows taken out
   * before sending. saved: { key, header, removed, idName }. Removed rows go last;
   * columns the AI tool added stay empty in them. The employee number goes next to
   * the name unless the file has it already: without it full namesakes look alike.
   * comma: write decimals with a comma, as Russian Excel expects.
   */
  function restoreTable(text, saved, opts) {
    const t = parseTable(text);
    const codesAt = (rows, j) => rows.filter((r) => CODE.test(r[j] || "")).length;
    let replaced = 0, unknown = 0;
    const count = (r) => { replaced += r.replaced; unknown += r.unknown; return r.text; };

    // The column of employee codes: names go there, numbers next to them. Anywhere
    // else a full namesake's number is written after the name.
    const numbers = new Map(saved.key.filter((k) => k[3]).map((k) => [k[0], k[3]]));
    const times = new Map();
    saved.key.forEach((k) => { if (numbers.has(k[0])) times.set(k[1], (times.get(k[1]) || 0) + 1); });
    const plain = codeReader(saved.key);
    const full = codeReader(saved.key.map((k) => [k[0], numbers.has(k[0]) && times.get(k[1]) > 1 ? `${k[1]} (${numbers.get(k[0])})` : k[1]]));
    const main = t.header.findIndex((h, j) => t.rows.some((r) => numbers.has(r[j])));
    const read = (v, j) => (j === main ? plain : full)(v);

    // Where each column of the removed rows goes in the returned file.
    const header = saved.header || [], removed = saved.removed || [];
    const names = t.header.map(same);
    const target = header.map((h) => names.indexOf(same(h)));
    // A code column renamed by the AI tool is still recognised by its codes.
    header.forEach((h, i) => {
      if (target[i] >= 0) return;
      const code = (removed.find((r) => CODE.test(r[i] || "")) || [])[i];
      if (!code) return;
      const prefix = code.replace(/\d+$/, "");
      target[i] = t.header.findIndex((x, j) => !target.includes(j) && t.rows.some((r) => CODE.test(r[j]) && r[j].startsWith(prefix)));
    });
    const missing = removed.length ? header.filter((h, i) => target[i] < 0) : [];

    // Someone already in the file is not added twice. A shared code is not enough:
    // without employee numbers two namesakes have one code, so the whole row has to match.
    // Amounts are compared as numbers: the AI tool may write 60000 as 60 000.00.
    const plainValue = (v) => { const n = /\p{L}/u.test(v) ? NaN : parseNumber(v); return Number.isNaN(n) ? v : String(n); };
    const codeCols = header.map((h, i) => i).filter((i) => target[i] >= 0 && codesAt(removed, i));
    const matched = header.map((h, i) => i).filter((i) => target[i] >= 0);
    const present = new Set(t.rows.map((r) => matched.map((i) => plainValue(r[target[i]])).join("\u0001")));
    const extra = codeCols.length ? removed.filter((r) => !present.has(matched.map((i) => plainValue(r[i] || "")).join("\u0001"))) : [];

    const rows = t.rows.map((r) => r.map((v, j) => count(read(v, j))));
    const added = extra.map((r) => {
      const row = t.header.map(() => "");
      target.forEach((j, i) => { if (j >= 0) row[j] = read(r[i] || "", j).text; });
      return row;
    });
    if (opts && opts.comma) t.header.forEach((h, j) => {
      const vals = rows.map((r) => r[j]).filter((v) => v !== "");
      if (vals.length && vals.every((v) => /^-?\d+(\.\d+)?$/.test(v)) && vals.some((v) => v.includes("."))) {
        rows.forEach((r) => { r[j] = r[j].replace(".", ","); });
      }
    });
    const all = rows.concat(added);
    let head = t.header;
    const idCodes = new Set(saved.key.filter((k) => k[2] === saved.idName).map((k) => k[0]));
    const hasNumber = names.includes(same(saved.idName || "")) || t.rows.some((r) => r.some((v) => idCodes.has(v)));
    if (main >= 0 && saved.idName && !hasNumber) {
      const from = target.indexOf(main);
      const codes = [...t.rows.map((r) => r[main]), ...extra.map((r) => (from < 0 ? "" : r[from]))];
      all.forEach((r, i) => r.splice(main + 1, 0, numbers.get(codes[i]) || ""));
      head = [...t.header.slice(0, main + 1), saved.idName, ...t.header.slice(main + 1)];
    }
    return { header: head, rows: all, replaced, unknown, added: added.length, lost: removed.length && !codeCols.length ? removed.length : 0, missing };
  }

  /** The key file: codes, then (after a marker line) the rows taken out of the table. */
  function keyRows(saved, marker) {
    if (!saved.removed.length) return saved.key;
    return [...saved.key, [marker], saved.header, ...saved.removed];
  }

  function parseKey(text, marker) {
    const t = parseTable(text);
    const cut = t.rows.findIndex((r) => r[0] === marker && r.slice(1).every((v) => !v));
    const codes = cut < 0 ? t.rows : t.rows.slice(0, cut);
    const key = codes.filter((r) => CODE.test(r[0]) && r[1]).map((r) => [r[0], r[1], r[2] || "", r[3] || ""]);
    const idName = key.some((k) => k[3]) ? t.header[3] : "";
    const rest = cut < 0 ? [] : t.rows.slice(cut + 1);
    let width = rest.length ? rest[0].length : 0;
    while (width && !rest[0][width - 1]) width--;
    return { key, idName, header: rest.length ? rest[0].slice(0, width) : [], removed: rest.slice(1).map((r) => r.slice(0, width)) };
  }

  const api = { parseTable, detectDelimiter, decodeBytes, toCSV, analyse, transform, leaks, smallGroups, suggestions, restoreTable, keyRows, parseKey, parseNumber, parseDate, band };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CBLAnon = api;
})(typeof window !== "undefined" ? window : globalThis);

# Anonymise pay data for AI tools

**[Open the tool](https://olgadimitrovagit.github.io/comp-budget-lab/salary-anonymizer/)**

Removing names from a pay table is not enough before you give it to an AI tool.
A company has one CFO, so anyone can see whose salary that is. This tool
replaces names with codes and finds the people who can still be recognised by
job title, department and location. When the AI tool returns its file, the page
puts the names back.

## Nothing to install

Open the link and load your CSV. Your browser processes the file on your
computer. The page makes no network requests, so nothing is sent or stored.

| | |
|---|---|
| **[sample-payroll-export.csv](sample-payroll-export.csv)** | an example export with 37 simulated employees |
| **[method.html](method.html)** | how the tool works, step by step |

## Method

1. The tool suggests what to do with each column: replace it with a code, make
   it less detailed, remove it or keep it. Pay amounts do not change.
2. Each code stands for a name plus an employee ID, so two people with the same
   name get different codes. Code numbers are random and new for every table.
3. If fewer than three rows share the same job title, department, location and
   similar details, those people can be recognised. The tool suggests which
   columns to simplify and lets you exclude anyone who still stands out.
4. You download two files: the anonymised table for the AI tool, and a key that
   stays with you.
5. Load the file from the AI tool together with the key. Names and employee IDs
   replace the codes, and the excluded rows are added at the end.

## Input format

A CSV with headers in the first row and one employee per row. The page detects
the separator (comma, semicolon or tab) and the encoding. Columns can be in any
order. It recognises English and Russian column headers, which is why the source
code contains some Russian words. Remove totals and subtotals first, because
every row is counted as an employee.

## Build and check

Run these commands in this folder:

```
node build/build.cjs                       # writes index.html, method.html and the sample CSV
npm install --no-save playwright-core      # only for the check
node build/check.cjs                       # fails on any request, leaked name or changed amount
```

The build needs only Node.js. The check opens the page in Chrome and goes
through every step, including a run on 4,000 simulated rows. If it cannot find
Chrome, set the path in the `CHROME_PATH` variable.

## Limits

- The page does not read XLSX. Save the sheet as CSV first.
- Without an employee ID, people with the same full name get the same code. The
  tool warns you about this.
- It does not look for names inside text, so it is safer to remove the comments
  column.
- Anonymised here means names are replaced with codes. The file is still
  personal data, and your company's rules decide where you can send it.

The example data is simulated.

## Licence

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Reuse and adapt it,
including commercially, with attribution.

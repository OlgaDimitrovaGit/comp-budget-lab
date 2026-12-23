# Comp Budget Lab

Open, reproducible compensation budgeting workflows. Data, formulas, code and
results, published in full.

Built by [Olga Dimitrova](https://www.linkedin.com/in/olga-dimitrova-04311742a/),
a compensation practitioner with 16 years of comp budgeting and reporting in
organizations of 1,200 to 17,000 people.

Every artefact here runs entirely in your browser and makes no network requests:
nothing is uploaded, stored or transmitted. Load your own CSV and the numbers are
computed in the tab.

## Artefacts

### [Pay Gap Remediation Cost Calculator](pay-gap-calculator/)

**[Open the calculator](https://olgadimitrovagit.github.io/comp-budget-lab/pay-gap-calculator/)**

What it costs to close the unexplained gender pay gap, and how that cost lands on
a budget. Minimum compliance against full equalisation, under EU Directive
2023/970. On the demo data the two options cost €148,426 and €396,245 a year.

Method, input format, the Excel model and how to reproduce the numbers:
[pay-gap-calculator/README.md](pay-gap-calculator/README.md).

### [Payroll Budget: Plan vs Actual](budget-plan-fact/)

**[Open the dashboard](https://olgadimitrovagit.github.io/comp-budget-lab/budget-plan-fact/)**

A signalling dashboard, not an analytical one. An HR director opens a link on a
phone and sees one of two outcomes within seconds: execution is on track, or
there is a problem and a call is due. It answers where the budget diverges from
plan and by how much, not why.

It takes the calculator's output as its input: from September a salary
equalisation of €396,245 a year takes effect against a plan approved before that
decision.

Details, input format, the Excel model and how to reproduce the numbers:
[budget-plan-fact/README.md](budget-plan-fact/README.md).

### [Salary review: budget and outcome](merit-matrix-calculator/)

**[Open the calculator](https://olgadimitrovagit.github.io/comp-budget-lab/merit-matrix-calculator/)**

A merit matrix and salary review cost calculator. Pay equity first, then merit
person by person: who gets how much, what the review costs this year and in next
year's budget, and whether it opens the gender pay gap again. On the demo data
the review costs €1,119,187 a year with bonus and employer contributions,
€839,390 of it in 2027.

Method, input format, the Excel model and how to reproduce the numbers:
[merit-matrix-calculator/README.md](merit-matrix-calculator/README.md).

### [Vacancy calendar](vacancy-calendar/)

**[Open the tool](https://olgadimitrovagit.github.io/comp-budget-lab/vacancy-calendar/)**

What open roles really cost in 2027 once each one gets a realistic start date
from the company's own hiring history, which start dates to defer to meet the
payroll target, and what carries over into 2028. On the demo data "everyone from
the requested month" costs €146.78M against a €137.3M target; realistic timelines bring it
to €139.67M, and deferring 121 start dates by 3 months closes the rest. It reads
the hiring history produced by the merge script below.

Method, input format, the Excel model and how to reproduce the numbers:
[vacancy-calendar/README.md](vacancy-calendar/README.md).

### [Hiring exports merge](hiring-exports-merge/)

A short Python script, not a page. It joins three hiring exports that rarely
agree (the manager request log, the applicant tracking system and the HR
system) into one table of time to start per requisition, with medians by grade.
Plain Python 3, nothing to install:
[hiring-exports-merge/README.md](hiring-exports-merge/README.md).

### [Anonymise pay data for AI tools](salary-anonymizer/)

**[Open the tool](https://olgadimitrovagit.github.io/comp-budget-lab/salary-anonymizer/)**

Replaces names in a pay table with codes before you give the table to an AI
tool, and shows who can still be recognised by job title, department and
location. When the AI tool returns its file, the page puts the names back. Pay
amounts do not change.

Method, input format and how to build and check the page:
[salary-anonymizer/README.md](salary-anonymizer/README.md).

## Layout

Each artefact is a folder of its own, with the same shape. **Nothing needs to be
downloaded to use them:** open a link and the page runs in your browser. The
three files beside it are there for anyone who wants a copy or prefers a
spreadsheet.

```
<artefact>/index.html    the page, self-contained, no dependencies
<artefact>/*.xlsx        the same model in Excel, live formulas
<artefact>/sample.csv    the input format, filled in
<artefact>/README.md     what it is, how to reproduce the numbers
<artefact>/build/        sources, demo data and checks - not needed to use the tool
```

The salary review calculator takes two input files, so it has two samples,
`sample-employees.csv` and `sample-salary-ranges.csv`, and keeps its page
sources in `page/`. So does the vacancy calendar: `sample-positions.csv` and
`sample-hiring-history.csv`.

The anonymiser has no Excel model. Its example file is
`sample-payroll-export.csv`, and `method.html` explains how it works.

`index.html` in each folder is generated from its sources; the build command is
in that artefact's README. The `index.html` at the repository
root is a redirect: the calculator was published there before it moved into a
folder, and the link is already in circulation.

Every check exits non-zero on a mismatch rather than printing a report and
passing, so a broken number fails the run instead of being reported in passing.

## Limits

The demo figures in every artefact come from seeded generators, not from any real
organisation. They illustrate methods: they are not legal, actuarial or financial
advice.

Contribution rates, ceilings and thresholds are specific to one country and one
year, and are labelled with both wherever they appear.

## Licence

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Reuse and adapt it,
including commercially, with attribution.

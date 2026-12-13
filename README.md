# Employee's Assistance

**Fair, consistent performance evaluations: the same rules, scale and evidence standard for every employee.**

When different supervisors judge staff by different standards, performance ratings and outcomes become inconsistent. Employee's Assistance fixes this by:

- reading your **employee list**, **evaluation criteria** and **employee handbook / SOP** from PDF files;
- rating every employee on the **same criteria, weights and 1–5 scale**;
- requiring **written evidence** for every score, linked to an SOP rule for scores of 1, 2 or 5;
- **flagging inconsistent ratings** before results are final: evaluator leniency or strictness, outliers within a job position, identical scores for every criterion and vague evidence;
- producing a **downloadable PDF** of the results, with a summary, a consistency check and one page per employee.

It runs entirely in the browser. No server, login or internet connection is needed, and files never leave your computer.

## Try it

- **Online:** https://jiaxuanc08.github.io/employees-assistance/ (click **Try with demo data**).
- **Install (recommended):** open the link in Edge or Chrome and click **⬇ Install app**. It gets its own desktop icon and window, works offline, and updates itself automatically.
- **Single file:** download `Employees-Assistance.html` and double-click it. It works offline but does not update itself.

## Input files (PDF, text-based, not scanned)

| File | Required columns / content |
|---|---|
| Employee list | Employee ID, Name, Job Position (optional: Department, Supervisor) |
| Evaluation criteria | Criterion, Weight %, Applies To (`All` or job positions). Optional: Code, Description |
| Handbook / SOP | Numbered rules, e.g. `2.1 All customer enquiries must be acknowledged within 24 hours.` |

Practice files are in [`demo-data/`](demo-data). A sample output is in [`sample-output/`](sample-output). All demo names and the company are **fictional**.

## Documentation

- [GUIDE.md](GUIDE.md): plain-English user guide
- [TEST-RUN.md](TEST-RUN.md): test run showing that the app works

## For developers

| File | Purpose |
|---|---|
| `index.html`, `app.css`, `app.js`, `demo.js` | Source code (plain HTML/CSS/JavaScript, no build step) |
| `lib/` | Bundled third-party libraries |
| `manifest.webmanifest`, `sw.js`, `icons/` | Make the website installable (PWA). `sw.js` serves the newest version when online and the cached copy when offline. |
| `build-single-file.js` | `node build-single-file.js` rebuilds `Employees-Assistance.html` |

Data is stored in the browser's `localStorage` only. The app supports, but does not replace, the judgement of managers and HR.

## Third-party libraries

- [PDF.js](https://github.com/mozilla/pdf.js) 3.11.174: Apache License 2.0
- [jsPDF](https://github.com/parallax/jsPDF) 2.5.1: MIT License
- [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable) 3.8.2: MIT License

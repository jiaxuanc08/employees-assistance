# Employee's Assistance — How to Use It

**The problem it solves:** different supervisors judge staff by different standards, so ratings and outcomes are inconsistent.
**How it fixes it:** every employee is rated on the same criteria, weights and 1–5 scale taken from your own handbook/SOP. Every score needs written evidence, and before the results are final the app flags ratings that look inconsistent.

---

## What you need (3 PDF files)

| File | What it must contain | Example |
|---|---|---|
| **1. Employee list** | A table with columns **Employee ID**, **Name**, **Job Position** (optional: Department, Supervisor) | `demo-data/1-Employee-List.pdf` |
| **2. Evaluation criteria** | A table with columns **Criterion**, **Weight %**, **Applies To** (write `All` or job positions, separated by commas). Optional: Code, Description | `demo-data/2-Evaluation-Criteria.pdf` |
| **3. Handbook / SOP** | Numbered rules, e.g. `2.1 All customer enquiries must be acknowledged within 24 hours.` | `demo-data/3-Handbook-and-SOP.pdf` |

- Export them from Word or Excel using **Save as PDF**. Scanned photos can't be read. The app will tell you if a file is scanned.
- The weights for each job position must add up to **100%**.
- You don't need any logins, accounts or internet connection.

---

## Install it on your computer (recommended)

1. Open **https://jiaxuanc08.github.io/employees-assistance/** in **Microsoft Edge** or **Google Chrome**.
2. Click **⬇ Install app** at the top right of the app. Or use the install icon at the right of the address bar.
3. Click **Install** to confirm.

Employee's Assistance now has its own icon on your desktop and in the Start menu, and it opens in its own window.
- **Works offline:** after the first install, it opens without internet.
- **Updates itself:** whenever it's opened with internet, it loads the newest version. Nothing needs to be downloaded again.
- **To uninstall:** open the app, click the **⋯** menu at the top right, and choose **Uninstall**. Or remove it in Windows **Settings → Apps**.

### On a phone or tablet
- **Android (Chrome):** open the link, tap **⬇ Install app**, or use the **⋮** menu → **Install app** / **Add to Home screen**.
- **iPhone / iPad (Safari):** open the link, tap the **Share** button (square with an arrow), then **Add to Home Screen** → **Add**. The app shows this tip at the top the first time.

On a phone, the rating buttons show numbers only, with a key underneath. PDFs can be picked from the phone's Files app, email attachments or Google Drive.

> The downloaded single file (`Employees-Assistance.html`) also works offline, but it does **not** update itself. The installed app is the better choice for staff.

## How to use it (5 steps)

1. **Open** `Employees-Assistance.html` by double-clicking it (Chrome or Edge recommended).
   *Just looking?* Click **Try with demo data** to see a finished example.
2. **Step 1: Load files.** Click each box, choose your 3 PDFs, then click **Read files**.
3. **Step 2: Check data.** The app lists anything missing or messy, such as duplicate IDs, missing positions or weights that don't add up to 100%.
   - ⛔ Red items block you until they are fixed. ⚠️ Amber items are warnings.
   - Click any cell to correct it. The app **never guesses** missing information.
   - Enter the company name and evaluation period, then click **Confirm data**.
4. **Step 3: Evaluate.** Choose an employee on the left. For each criterion:
   - Click a score from **1 to 5**.
   - Write the **evidence**: facts, numbers and dates (e.g. "Achieved 118% of target").
   - Tick the related **SOP rule**. This is required for scores of 1, 2 or 5.
   - Click **Draft from scores** to pre-fill the comments, then edit them.
   - Click **Mark complete**. If anything is missing, the app shows it in red.
5. **Step 4: Consistency check.** See the rating spread, each evaluator's average and a list of **review flags**. Click **Open evaluation** to revisit any flagged result.
6. **Step 5: Download PDF.** Click **Generate PDF**, confirm, and the file goes to your **Downloads** folder.

### What the review flags mean

| Flag | Why it matters |
|---|---|
| Evaluator rates ≥0.75 points higher/lower than other evaluators | Possible leniency or strictness (the main cause of inconsistent outcomes) |
| Score ≥0.75 away from others in the same position (needs 2+ peers) | The result may be out of line with how similar staff were rated |
| Same score for every criterion | The criteria may not have been judged separately |
| Vague evidence (short, with no facts or numbers) | The rating can't be justified or checked |

Flags are **prompts for review**, not automatic changes. The final decision stays with the manager and HR.

### Safety built in
- The app asks you to confirm before it replaces data, deletes a row or evaluation, clears everything, or creates the PDF.
- Data is saved automatically in your browser on this computer only. Nothing is uploaded.
- **Clear all data** (top right) wipes everything the app has stored. Your original PDFs are not touched.

---

## Files in this folder

| File | Purpose |
|---|---|
| `Employees-Assistance.html` | **The app. Open this one.** A single file that works offline. |
| `demo-data/` | 3 fictional input PDFs for practice |
| `sample-output/Evaluation-Results_SAMPLE.pdf` | Example of the final downloadable result |
| `TEST-RUN.md` | Proof that the app works and solves the pain point |
| `index.html`, `app.js`, `app.css`, `demo.js`, `lib/` | Source files. If you edit them, run `node build-single-file.js` to rebuild the single file. |
| `manifest.webmanifest`, `sw.js`, `icons/` | Make the website installable and usable offline |

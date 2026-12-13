# Test Run — 12 December 2026

**Data used:** a fictional company, *Teratai Home Living Sdn Bhd*, with 8 employees, 6 criteria and 18 handbook/SOP rules (`demo-data/`). Two fictional supervisors, **Encik Rahman** and **Ms Lim**, evaluated their staff.
**Output:** `sample-output/Evaluation-Results_SAMPLE.pdf` (8 pages)

## 1. Reading the PDFs (real upload path)
| File | Result |
|---|---|
| Employee list | 9 rows read |
| Evaluation criteria | 6 criteria read, with correct weights and "Applies To" values, even where the description text wrapped onto several lines |
| Handbook / SOP | 18 numbered rules read, each linked to its section |

## 2. Messy data handled safely (no guessing)
| Planted problem | What the app did |
|---|---|
| E005 Wong Mei Ling listed twice | ⛔ Blocked confirmation until the duplicate was deleted (after a confirmation box) |
| E007 Siti Hajar has no job position | ⚠️ Marked "Fix data first". She could not be evaluated, and the PDF lists her as "Not evaluated – Missing job position" |
| E008 evaluation left as a draft | Excluded from the results and listed as "Evaluation still in draft" |

## 3. Evidence rules enforced
I tried to mark E008 complete with a score of **5** and the evidence "Works hard.". The app **refused** and showed:
- *Write at least 30 characters of evidence (facts, numbers, dates) — required for a score of 5.*
- *A score of 5 must be linked to at least one handbook/SOP rule.*
- *Choose a score.* (for the criteria that had not been scored)

## 4. Calculations checked by hand
Overall score = Σ(score × weight) ÷ Σ(weights)

| Employee | App | Manual check |
|---|---|---|
| E001 Nur Aisyah | 4.50 | (5×25+4×20+5×25+4×15+4×15)/100 = 4.50 ✓ |
| E003 Priya | 3.40 | (3×25+3×20+4×25+3×15+4×15)/100 = 3.40 ✓ |
| E006 Arjun | 4.75 | (5×25+5×20+4×25+5×15+5×15)/100 = 4.75 ✓ |

## 5. The pain point: inconsistency caught before results were final
- **Nur Aisyah** (128% of sales target) received **4.50 Outstanding** from Encik Rahman.
- **Priya** (118% of sales target) received **3.40 Meets Expectations** from Ms Lim.

Their real results were close, but their ratings were more than a full band apart. The app flagged this in three ways:
1. **Evaluator gap:** Encik Rahman averages **4.42** and Ms Lim averages **3.12**, a gap of **1.30 points**. All 6 completed results were marked *"possible leniency/strictness — calibrate before finalising"*.
2. **Position outliers:** Aisyah is 0.80 above, and Priya 0.85 below, the average of other Sales Executives.
3. **Weak evaluations:** Tan Wei Ming received a 4 on every criterion, with vague evidence. Arjun's "Very hardworking and reliable." was flagged as having no facts.

All 6 flagged results appear as **"Review recommended"** in the PDF, so HR can hold a calibration discussion before ratings affect pay or promotion.
Without the app, these two supervisors' scores would have gone straight into the records unnoticed.

**Result: pass.** Same criteria, scale and formula were used for everyone. Missing or messy data was stopped, not guessed. Unsupported ratings were blocked, and inconsistent ratings were surfaced.

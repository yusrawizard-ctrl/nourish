# Nourish: Every meal matters

A planning tool for food pantries and meal-packing events. It counts food and volunteer capacity, suggests a fair way to share the meals, and waits for a person to approve. It is a portfolio project. **All data is fictional**, and it is not for real distribution decisions.

It is one HTML file with no build step. Open `index.html` in a browser.

## What it does

| Screen | Purpose |
|---|---|
| Overview | One sentence on what can be packed, four key figures (requested, packable, short, limiting resource), bars against requests, and what is still open. |
| Food | Editable inventory. Servings per category, compared with what was requested. |
| Requests | Meals requested per site, a needed-by date, and a minimum every site gets first. Totals only, no personal data. |
| Volunteers | Headcounts and hours. Packing capacity = people x hours x meals per person-hour. |
| Plan | Key figures (available, planned, flagged, status), a suggested distribution the reviewer can edit, a review checklist, an approval record and a history. |
| Report | A CSV report: approval, resources, inventory, shortages, volunteers, distribution, history. |
| About | What it leaves out on purpose, known limits, and ten built-in calculation checks. |

## The rules, in plain words

1. **Complete meals.** One meal is one serving each of grain, protein and vegetable. The scarcest category sets the limit.
2. **Meals that can be produced** = the smaller of what the food allows and what the packers can pack. The smaller one is named as the limit.
3. **Distribution.**
   1. Every site gets its minimum first (or its whole request, if smaller).
   2. If there isn't enough for every minimum, the meals are shared in proportion to the minimums, and the sites are flagged.
   3. What is left goes to the earliest needed-by date, up to what was asked for.
   4. Sites with the same date share what is left in proportion to what they still need.
4. **Flags.** A site is flagged for review if it gets less than its minimum, or less than half its request.
5. **Approval.** Needs three ticked checks, a chosen reviewer, and a note if the reviewer changed an amount or any site is flagged. Changing any food, request, staffing or setting withdraws the approval and logs it.

### Worked example (the demo data)

- Food allows 600 meals. Packers allow 8 x 3 hours x 20 = 480. **Available: 480** (volunteers are the limit).
- Minimums: 50 + 50 + 50 = 150. Left over: 480 - 150 = **330**.
- Cedar Hall and Riverside Pantry are both needed first, and still need 250 and 200 (450 in total).
  Not enough for both, so share 330 in proportion: 330 x 250 / 450 = 183.33 and 330 x 200 / 450 = 146.67.
- Round down to 183 and 146. One meal is left over. Riverside has the larger remainder (0.67 against 0.33), so it gets it: **183 and 147**.
- Final: Cedar 50 + 183 = **233**, Riverside 50 + 147 = **197**, Maple 50 + 0 = **50** (25% of its request, so it is flagged).
- 233 + 197 + 50 = 480.

Check any step with a calculator or spreadsheet. That is the point.

### Why can your plan differ from 233, 197, 50?

The fixed example on the About screen has two sites needed on the same day and a third a week later. Your own plan follows **your own needed-by dates** (Requests screen). If all three sites are needed on the same day, they are equally urgent and share what is left in proportion:

- Minimums: 50 + 50 + 50 = 150. Left over: 330. Still needed: 250, 200 and 150 (600 in total).
- Shares: 330 x 250 / 600 = 137.5, 330 x 200 / 600 = 110, 330 x 150 / 600 = 82.5.
- Round down to 137, 110 and 82. One meal is left over. Cedar Hall and Maple tie on remainders, and ties go to the first in the list, so Cedar gets it: 138, 110, 82.
- Add the minimums: **188, 160, 132**. The total is still 480.

Both results are correct for their dates. Browsers that saved data from an earlier version get one shared default date for every site when it is upgraded, which produces 188, 160, 132. **Restore demo data** (in the footer) brings back the staggered dates, and 233, 197, 50. Visitors opening the page for the first time always start from the staggered demo.

## How the code is organised

Everything is in `nourish.html`, in seven labelled sections:

1. **Data.** `demo()` holds the fictional starting data. Edit it to change the demo.
2. **Calculations.** Pure functions (`supply`, `completeMeals`, `capacity`, `allocate`, `distribute`, `classify`). They touch no screen code, so they are easy to test.
3. **Saving and loading.** Browser storage on this device only. `migrate()` upgrades older saved data, `valid()` rejects damaged data.
4. **Plan, review and approval.** `changed()`, `planProblems()`, `approve()`, `returnToDraft()`.
5. **CSV report.** `buildReport()` and `csvCell()`, which also blocks spreadsheet formula injection.
6. **Screens.** One function per tab returns HTML. Cells marked `data-calc` are recomputed after each valid edit.
7. **Events.** Fields save when you finish editing, never half-typed.

## Customising it

- **Demo data:** `demo()` in section 1.
- **Reviewers:** the `REVIEWERS` list. Keep them fictional.
- **When a site counts as underserved:** `UNDERSERVED_SHARE` (0.5 = under half of its request).
- **Colours:** the variables at the top of the CSS (`--ivory`, `--forest`, `--charcoal`, `--rust`). The rust colour is used only for things a person should look at.
- **A different distribution rule:** change `distribute()` and the four-step list on the Plan screen, and update the tests. The list on screen and the code must say the same thing.

## Testing

```
npm i playwright
npx playwright install chromium
node nourish.test.js index.html
```

50 tests run in a real browser. They cover:

- Regression tests for nine bugs found along the way (listed below).
- Packing capacity and limiting-resource edge cases.
- Distribution: minimums, earliest date first, equal-date sharing, shortage of minimums, and 500 random cases checking that no site exceeds its request, the total never exceeds what is available, and minimums and date order are respected.
- Approval: every kind of change withdraws it, the reviewer and notes are required, and history is kept.
- CSV: figures in every section, quoting, formula neutralising, and the download paths.
- The key figures on Overview and Plan, and that they stay current as you edit.
- Layout: no sideways scrolling at phone and desktop widths, a wide content area, 17px text, and short line lengths.
- Link-preview tags, accessible names on every control, and no console errors.

To check that the tests can actually fail, six deliberate breakages were made (for example: removing the request cap, never withdrawing approval, reversing the date order, ignoring packing capacity). Every one was caught.

An accessibility scan (axe-core, WCAG 2.1 AA) found no violations on any screen at phone or desktop width.

### Try it by hand

| Do this | Expect |
|---|---|
| Open Overview | 480 of 750; volunteers are the limit |
| Volunteers: set meal-packing signed up to 12 | 600 of 750; now food is the limit |
| Requests: set the minimum to 200 | Every site gets 160; all three flagged as below minimum |
| Requests: make Maple's date earlier than the others | Maple is served first: 150, 130, 200 |
| Food: type 2.5 in a package count, then Tab | Field highlighted, value not saved |
| Plan: approve, then change any number elsewhere | Status returns to Draft and the history shows why |

## Bugs found and fixed

1. Half-typed or invalid numbers were saved (2.5 saved as 2).
2. The warning disappeared while a field was still invalid.
3. A plan giving every site zero meals could be approved.
4. A staffing change didn't withdraw approval.
5. Review ticks stayed after an amount changed.
6. Remove and Restore acted instantly with no confirmation.
7. Blank site names were accepted.
8. A damaged saved copy could crash the Plan screen.
9. Totals on screen (such as packing capacity) didn't refresh after an edit.

## Design decisions

- **Plain tables, not cards.** Planning is mostly comparing rows of numbers, so the working surface is tables with thin rules. On phones the rows stack, with a label on each value.
- **One colour carries meaning.** Forest green is for actions. A single rust colour marks "a person should look at this" and nothing else, so it stays meaningful.
- **Neutral off-white.** The first version used a warm cream. It was changed to a cooler off-white to feel cleaner. The palette is a handful of CSS variables.
- **Width and readability.** The page is up to 1160px wide so the tables breathe, but paragraphs stop at about 72 characters so sentences stay easy to read. Body text is 17px, and the grey text is dark enough to pass WCAG AA.
- **Key figures.** The four numbers a coordinator needs first are set large in the heading serif, separated by thin rules. They are not boxed, and only one colour is used for the figure that signals a problem (meals short).
- **Type.** Literata (a serif designed for reading) for headings and the opening sentence, Public Sans (a plain civic typeface) for everything else. System fonts are the fallback.
- **The opening sentence is the dashboard.** "We can pack 480 of the 750 meals requested" comes first, then what is limiting it, then bars drawn against what was requested. The limiting bar is the one that is coloured.
- **Language.** Short, direct sentences. Buttons say what they do. Warnings say what to fix.
- **Rules, not a model.** The suggestion uses fixed arithmetic anyone can check. There is no AI inside the app, because a distribution rule needs to be explainable to the people affected by it. AI is better used around it, for example to draft a plain-language summary that a person checks.
- **Dignity by omission.** No names, households or eligibility. Sites and totals only. Reviewers are fictional, chosen from a list, so no one types personal details.

## Author

Created by Yusra Nisar. Nourish was inspired by nonprofit volunteering and meal-packing experience, and developed with Claude's assistance.

## Limitations

- Data is saved in the browser only. There are no accounts, no syncing and no real sign-in, so the approval log is a demonstration of the idea, not a secure audit trail.
- A "meal" is a simplification. Real menus, allergens (the demo flags peanut butter), expiry dates, storage and travel are not modelled.
- Requests are trusted as given. Sites can under-ask, and people who can't reach a site are invisible to any tool like this.
- Sharing in proportion or by earliest date are value choices. Other organisations will reasonably choose differently, and should be involved in choosing.
- "Approved" means planned. Delivery isn't tracked.
- Duplicate site names are allowed, which makes the CSV harder to read.

## Publishing

**GitHub Pages (a permanent address, and the Download button works):**

1. Create a public repository, for example `nourish`.
2. Upload the four files in this folder: `index.html`, `README.md`, `LICENSE` and `nourish.test.js`.
3. Settings, then Pages, then Deploy from a branch, `main` and `/ (root)`. The site appears at `https://YOUR-USERNAME.github.io/nourish/` after a minute or two.
4. Open it on your phone and in a private window before sharing.

The page includes a description and Open Graph tags, so a pasted link shows a title and summary. It has no preview image. Add one with an `og:image` tag pointing to a full web address if you want a picture in the preview.

The license is MIT, in the name of Yusra Nisar.

## Hosting note

Saving a file works differently depending on where the page is hosted. On an ordinary website (for example GitHub Pages) the Download button works. Inside claude.ai it works only where the host grants the downloads capability, which people opening a shared link don't get. There the Report screen shows only the Copy button, and the report can be pasted into a spreadsheet.

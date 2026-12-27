# Ledger implementation record

Work proceeded in four phases. The local build is usable. The full specification still has unfinished items, listed below.

## 1 · Notebook and marks

Implemented the preview layout, inline font faces, credit stack, pigment mixing, local preset importer, blank start, Dexie history, course drafts, archive, mark entry, example plans and GPA calculations. Reviewed the original in Chromium at 390 and 1024. The original main layout at 1024 measured x 40.234, y 102, width 943.531 and height 527.172. The final synthetic build matched those four measurements. The header adds navigation and search. The forecast and daily links follow the reference area.

Verified the strict cumulative boundary, exclusion threshold, displayed GPA regressions, zero vs pending, best-of example, minima, grade locks, invalid totals, exact decimal targets, scoring steps and the 43 banked / 74 needed regression. The real private seed loaded 9 subjects and 38 calendar entries. No real marks were recorded.

## 2 · Daily use

Implemented local Tesseract and PDF.js extraction, crops, rotation, contrast, ruled-grid detection with merged horizontal periods, editable review rows, effective term expansion, date exceptions, event editing, daily check-in, moves, extra sessions, OD evidence, attendance scenarios and open-app notifications.

Tested synthetic text and image parsing. The ruled fixture produced a Monday 09:00–11:00 EX106 lab from two merged periods. Tuesday UNKNOWN required correction or removal before approval. Browser checks exercised approval, bulk present, undo, redo and persisted attendance. Unit checks include calendar exclusions, substitutes, alternating weeks, idempotent expansion, future revision, moved originals, partial credit, OD reversal and recovery. Reminder checks cover the 18:00 boundary and overnight quiet hours.

## 3 · Planning

Implemented point-based dynamic programming, floor, ceiling, effort and lock controls, named scenarios, best-of NPTEL examples, relative z-score estimates, forecast history and seven-day study suggestions. A failing test exposed an unconfigured-course ceiling of F. The engine now leaves S attainable when no assessments exist. Tested discrete targets, locked target failure, scenario isolation and free time around a lab.

## 4 · Integration

Implemented the command inbox, local document storage, syllabus tracking, snapshots, semester closing, reports, private backup, Excel export, print, service worker, manifest, optional authenticated Supabase row sync and a loopback-only production launcher. The first offline browser run timed out. Updated the cache lookup and waited for worker control before disconnecting. The integrated rerun passed.

### Verification

* npm run lint passed with ESLint. npm run typecheck passed for the strict TypeScript calculation module and its tests. UI and remaining domain files use JavaScript.
* npm test passed 9 Vitest tests across 4 files. npm run build generated the production PWA. npm run browser passed in headless Linux Chromium. The flow exercised the goal selector, score draft and save, nine destinations, ruled timetable review, check-in, undo/redo, JSON download, import into an isolated blank profile and offline reload. Checks on restored state cover selected fields, not byte equality of all entities.
* Synthetic Overview screenshots cover 320, 390, 768, 1024 and 1440. No horizontal document overflow was detected at these widths. All three self-hosted fonts loaded. See docs/overview-*.png, docs/dashboard.svg and docs/references.md.
* The distribution was checked for the preset name and calendar IDs. Private inputs remain outside the app folder. No remote deployment, outbound notifications or real account operations were performed.

## Remaining engineering

* The UI uses a Vite client and native controls. Complete screen-reader, focus, contrast, reduced motion and touch audits of all inner forms are pending. The opening drawing is brief. Navigation opens as a floating rail. Calendar month and week views use a chronological list.
* At present the optimiser searches grade sets bounded by floors and ceilings. Coarse score increments can leave unreachable intermediate grades. The required-score solver verifies one common-pace allocation. Complex independent certification conditions, optional groups beyond bonus and best-of, and full recovery explanations remain partial. Example cutoffs are assumptions. Relative projections require an explicit model. Repeats require manual transcript adjustments. Substitution notes and degree-credit entry are manual.
* The table reader expects clean ruled grids or one interval per line. It cannot guarantee irregular, skewed or handwritten tables. Verify codes, room, alias, lecturer, units and batch manually. Calendar imports and revised notices have limited parsing and conflict handling. Recurring changes use the weekly editor. Recheck future occurrences after changing calendar dates or term bounds. Attendance safety for unequal periods uses unit counts, not indivisible-session advice. OD review and evidence are per session.
* Inbox proposals are transient. Natural language covers narrow patterns, with manual fields for ambiguous messages. There is no peer-statistics engine, server vision, direct message access or unattended import. PDF, XLSX, vault preview, changed maxima, large backups and complex calendar revisions need more end-to-end coverage. File validation is basic. Use trusted backups.
* Study ranking, exam mode, Sunday reporting and historical analysis are partial. Reports show snapshots and edit labels, without full causal attribution. The syllabus is grouped by unit fields. No automated weekly report scheduling.
* In-app reminders and optional desktop notifications run while open. No background push scheduler, retry service or closed-app delivery. Device notification delivery, Windows and Apple installation still need physical checks.
* Supabase requires a project and users. Manual full-snapshot sync, outbox metadata, conditional writes and owner RLS are implemented. Separate Storage objects, automatic background reconciliation, cloud deletion UI and per-record merge are outstanding. Two-device conflicts and server isolation have not been verified with credentials. Local browser profiles were isolated in testing. Only one user per profile is supported. Full snapshots can consume quota. Export backups regularly.

## Revision 2 · Reproduction
Preserved the previous distribution and synthetic captures before running tests. No Git worktree or AGENTS.md present. Node 24.22.3, npm ci using the untouched lock installed 369 packages. Starting baseline verification on localhost:4173 with isolated Chromium.

### Baseline findings and geometry
The original nine unit tests and original Chromium flow passed. They missed an unreachable locked grade, duplicated replacements, attendance counted too early and attachment amplification. Created AUDIT.md before changes. Replaced the body frame and detached page geometry. GSAP 3.15.1 and @gsap/react 2.1.2 installed from npm. Read the upstream GSAP, React integration and Flip guides. Actual grid column interpolation avoids scaling live text.

### Resumed verification
Drawer keyboard containment corrected. All nine routes passed the initial automated WCAG scan. Print height failed at 1920 and was corrected before repeating the matrix. The v1 upgrade preserved synthetic records, history and stale-tab isolation.

### Full checks
34 tests passed, including coarse grade steps, nonlinear academic rules, OD, PostgreSQL policies, sync replay, quiet hours, proposal handling and backup migration. The academic UI flow passed. The calendar test found that January generated a malformed first day and rendered zero date buttons. Corrected the missing separator. Added a final geometry deadline for animation interruption after rapid toggle testing.

### Updated distribution
The original centered 1190 px surface started at x=365 on a 1920 px display. The new sheet starts at zero collapsed and 240 expanded. Native drawer navigation, motion controls and local GSAP are included. The optimiser now verifies scoring-step witnesses. Course and attendance tests cover the 4/26 change, coarse grade locks, maximum conversions, double moves and OD reversal. The isolated SQLite push service was tested using a delivery stub only. Supabase RLS was exercised in PostgreSQL via PGlite with synthetic auth and Storage tables. No live service was modified.

Calendar and academic browser flows passed after repairing the month date key and selector issues. The initial rapid-change check found a lost target while an earlier save was pending. The revised save path retains the latest pending target. Reproduction logs before the fixes remain in evidence. The last full layout check is evidence/final/matrix.log. The release launcher test is evidence/final/packaged.log.

### Continuation
Use the current AUDIT.md register for the remaining work. Prioritise persisted inbox conflict cases with revised deadlines and replacement weights, peer-row minimisation on irregular files, PDF and workbook browser fixtures, and large vault preview on mobile. Check calendar exception coverage on real timetable formats only with permission. Finish the motion details for progress and notices. Verify native zoom, assistive technology and installed PWA behaviour on Windows and Apple hardware. Check service subscription refresh and removal on an authorised test provider and test the optional vision endpoint with synthetic material. Validate the remote job queue, live RLS, file access and automatic reconciliation with disposable accounts before entering private data. Remaining partial and unverified checks have not been promoted on the strength of a successful build.

### Release verification
The extracted production bundle launched using Node 24 on Linux. Under concurrent load the first package run exceeded the short browser timeout. Repeating the suites sequentially with explicit waits for final accessible and visible values passed. All layout assertions and the full offline, OCR and JSON round trip passed against the extracted application. See matrix.log and packaged.log. Supersedes the intermediate layout failures. Windows, native zoom, mobile installation, external vision, hosted Supabase and real notification delivery remain unverified.

### Revision 3
Reopened 17 partial and four unverified checks. Preserved the earlier audit in evidence/revision3. Testing synthetic documents, scheduled delivery, revisions, motion and reconciliation.

- Compared all 38 event records and administrative days with the supplied reference locally. No personal fixture was copied into the release.
- Revised the motion observer, plan history and replacement review, exam countdown and topic revision. Updated the roster guard and spreadsheet parsing. Added a local paginated PDF preview, safe text display and Web Push refresh after edits or reconnect. Started production regression tests on a separate loopback port.

- The first new tests exposed a missing proposals array on fresh records and an incomplete import history snapshot. Added a legacy fallback and shared the complete editor snapshot. Corrected test navigation after reload, the editor selector and separate PDF generation context. The calendar evidence, offline PDF, spreadsheet, exam, academic and mocked service flows passed. Five focused tests passed including the SQLite scheduler with injected delivery.
- The native extension test could not start its worker. Switched to Chromium zoom preferences in a disposable profile. At 200% the 1920 window yielded a 960 CSS pixel viewport, with keyboard focus and width checks passing. GSAP observer tests verified standard motion, cleanup and reduced motion for all four elements. Restarted the local launcher after the rebuild to index the new asset names.
- Clean Vite production build and offline cache generation passed. ESLint, strict TypeScript checks and all 39 tests across 10 suites passed, including disposable PostgreSQL policies. New packaged browser checks and remaining external test steps are documented in README.md.
- Verified saved Inbox drafts across reload, archived prior components, preserved a zero score and undid a revised deadline. Updated the Inbox test to handle the pending count in the navigation label. The previous service worker upgraded successfully and the stale tab could not overwrite the latest revision. A trial extraction of the release launched on Node 24.22.3 and all 16 distribution files matched their archived bytes.

- Final verification passed on Linux with Node 24.22.3 and Chromium 156. The recurring browser test now selects the scope by its option text and confirms a Tuesday-to-Wednesday move for two consecutive weeks with earlier attendance intact. The complete production browser suite passed, including nine default views with no axe violations under the selected checks.
- Current result is 96 Complete, 0 Partial and 2 Unverified out of 98. This closes the 17 partial checks and verifies the calendar and consent-gated vision client locally. P6 still requires authorised physical-device delivery. SD22 needs a hosted disposable Supabase project and accounts. No hosted writes or actual pushes were made. Windows and Apple devices were not exercised. The release is Ledger-Release.zip. Earlier archives remain separate.

### Engineering Notebook dialogs

Replaced native application alerts, confirmations and text prompts. Course revision review now compares saved fields and draft fields, preserves assessment identity, prevents unchanged or repeated saves and retains the draft on cancellation or write failure. The file picker and permission requests still use the browser.

All 43 tests passed, along with lint, type checking and all 14 browser runs listed in evidence/dialogs/suite.log. The isolated catalog covers 65 call sites at five viewport widths. Production integration tests use disposable IndexedDB records. The catalog parser now uses the installed JSX parser, the browser regression runs with an advancing clock for GSAP, and the restore assertion compares the serialized backup. The final build matched tested assets except for the generated worker cache key. See evidence/dialogs/README.md for screenshots and test boundaries. Previous external verification limits remain unchanged.

### Semester 4 syllabi

Integrated the supplied curriculum in the course editor. Matching uses normalized course codes. Syllabus imports append missing rows to the draft and the revision dialog shows counts and topic changes. The existing tracker retains manual entries, notes, questions, dates, document links and revision counts. The January 2027 NPTEL proposal is limited to the matching preset and requires review before committing.

All 47 unit tests passed. Chromium saved all eight ICE outlines using synthetic data, including the 12 and 8 lab experiments. Further production checks are recorded under evidence/syllabus.

Final verification passed for all 47 tests, lint, type checking, the production build and all 14 existing browser runs. The 200% zoom focus check initially failed under concurrent load and passed unchanged in isolation. The additional syllabus flow passed on the final build, including all 159 items, keyboard use, 320 px, duplicate prevention, discard, undo/redo, backup restore and offline reload. The isolated NPTEL preview retained the original course identity and marks, with four events and no attendance sessions. The supplied JSON was verified byte for byte. The final build matches the tested distribution apart from the generated service worker cache key. Release archive is Ledger-Release-Syllabus.zip.

### Course syllabus coverage

Added course-specific headings, a responsive sticky coverage panel, stage controls, segment keyboard navigation and linked insight lists. Existing Done records count as self-studied without modifying old records on load. Class coverage and revision remain independent. Named manual topics join the curriculum totals. The grade and attendance engines and database schema are unchanged.

The first integrated checks passed all 50 unit tests, including the three new coverage cases. Chromium verified the course header, sidebar states, legacy records, empty and full courses, laboratory and weekly data, draft saves and reload. The main readout now overrides the global strong-text size within this panel only.

The 320 px dark-mode check found an unfilled segment after a unit rename. Each fill now animates on its own mount and value changes. A browser assertion verifies the rendered segment width after renaming. All 50 tests, lint, type checking, the existing browser suite and the additional coverage flow passed. Rebuilt production files matched the tested coverage build except for the generated offline worker cache key. See evidence/coverage for synthetic screenshots and logs.

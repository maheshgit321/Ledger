# Ledger.

A private, local-first academic notebook. React, Vite, a strict TypeScript marks engine, JavaScript UI, Dexie IndexedDB and a production service worker. Node 24 is recommended. No service account is needed for the local app.

## Windows PowerShell

For the included production build, install Node.js 24, open PowerShell inside the extracted Ledger folder and run `node .\start.mjs`. Visit http://localhost:4173. Leave this terminal running. Stop with Ctrl+C. No npm install is needed to run this build.

### Rebuild from source

Extract the project archive. Open PowerShell inside the Ledger folder, next to package.json. Install Node.js 24 first. The initial npm install needs internet.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd run preview -- --host localhost --port 4173 --strictPort
```

The equivalent shortcut is `powershell.exe -ExecutionPolicy Bypass -File .\setup.ps1`. Visit http://localhost:4173 in Edge or Chrome. Start blank or choose **Import private preset or backup** and select the separately supplied Ledger-private.json. Use the same browser profile, host and port on later visits. The app keeps one local record per origin. Different people should use separate browser profiles. Anyone with access to the profile can read the local record.

Use **Navigation** next to the wordmark. Settings contains the profile, term dates, transcript, NPTEL posting semester, degree planning, grade values, assumed A, policies, appearance, reminders and backup controls. Courses → Edit course plan contains raw scores, example plans, thresholds, files and syllabus. Confirm every example weight and cutoff against your actual course. Review changes before saving. The current CGPA field is reported independently from estimated prior points. For repeats, specify the replaced credits and points in the plan. Avoid deducting a prior result twice. The initial semester credit series and graduation baseline are editable. No marks or enrolments are pre-entered.

Calendar → Import or revise weekly timetable accepts local files or a manual line such as `Mon 09:00-11:00 EX106 Lab`. A ruled grid works best with weekdays in column one and full time intervals across row one. Verify every line and period count. Blank or uncertain entries require manual review. Effective dates protect prior attendance. Update the weekly template after calendar changes. Today and Attendance use Indian Standard Time. Event windows are distinct from classes. Ctrl+K or the search icon opens Inbox. The command interpreter is local and rule-based.

## Tests

Leave the preview running. In a second PowerShell in the same directory run

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npx.cmd playwright install chromium
npm.cmd run browser
node .\offline-test.mjs
node .\academic-flow.mjs
node .\calendar-flow.mjs
npm.cmd run layout
```

The browser test uses isolated contexts and a synthetic record. It writes screenshots to docs. The test schedule is dated January 2027. The browser suite sets a synthetic date for reproducibility. To check an external preset separately, run `node browser.mjs ..\Ledger-private.json` with its correct local path. Use `npm.cmd run dev` for source changes. The development server has no service worker. Rebuild and close old tabs to test an updated offline release.

## Backups and cloud

Settings → Export JSON includes private records and attachments. Keep backups outside the source tree. Restore validates data and replaces the current record. Local revision history and undo stacks are separate from the exported current state. Large embedded files consume storage with every snapshot. Browser eviction and clearing site data can destroy offline records. Deleting the local workspace does not remove separately exported files or the cloud row.

For optional private sync, run migration.sql once in a personal Supabase project. Create an email/password user there. Copy .env.example to .env.local and supply the project URL and public publishable or anon key. Never put a service-role key in Vite. Rebuild. In Settings sign in, then review and sync. Documents use private Storage. Review and sync manually or explicitly opt into automatic reconciliation for this signed-in session. The current local snapshot and outbox revision survive reload. The next sync compares the remote revision with the last acknowledged revision. Review entity conflicts before applying changes. Export both copies first. On a second device start blank and choose the cloud copy. Do not sign into a shared browser profile. Cloud sync and size limits require verification against your project.

For a private Vercel deployment, import only the Ledger project directory, select Vite, Node 24, npm ci, npm run build and output dist. Enable Deployment Protection for production and previews before granting access. Confirm that protection is available on your plan before proceeding. Keep all seeds, originals, backups and credentials outside the project. Use HTTPS. Do not cache authenticated endpoints using a reverse proxy. Test RLS with two users before entering private data.

Install using the browser install menu on Windows or Safari → Share → Add to Home Screen on iPhone/iPad. Wait for initial online caching. Notifications are optional and evaluated while the app is open. Browsers may suspend tabs. There is no guaranteed closed-app delivery.

See AUDIT.md and the latest entries of PROGRESS.md for current limits. The measured dashboard sheet and attribution notes are under docs.

## Revision 2

Navigation stays open at desktop widths until you close it. The mobile drawer closes after selection. Settings contains Reduce motion. A new browser profile can restore an exported JSON file on first launch. On an existing profile select Settings → Export JSON first, then Settings → Restore backup and confirm replacement. History attachments use a deduplicated store. Legacy history is preserved. The database upgrade creates a checkpoint before migration. See docs/storage-audit.md for local and hosted test boundaries.

For a previous production bundle set $env:LEDGER_PREVIOUS_DIST to its extracted dist folder and run node .\upgrade.mjs. The test creates synthetic data in a disposable browser profile.

### Optional services

Copy .env.example to .env.local before rebuilding. Leave service settings blank for local-only use. Never put private keys into VITE_ variables. VITE_VISION_URL accepts a consented image POST and should return JSON containing a text string. Configure a trusted authenticated endpoint and do not send peer records.

For private scheduled push, install dependencies and generate a VAPID pair using npx.cmd web-push generate-vapid-keys. Set VAPID_PUBLIC and VITE_VAPID_PUBLIC to the public key, VAPID_PRIVATE to the private key, VAPID_CONTACT to a mailto URI, PUSH_SECRET to a unique long random server token, LEDGER_ORIGIN to the exact app origin and VITE_JOBS_URL to the job service URL. Run node --env-file=.env.local push-server.mjs on a protected machine. The service listens on loopback port 4181. For remote devices place it behind authenticated HTTPS. Restrict access to the SQLite database one directory above the project. Keep the scheduler running. The bundled local launcher does not require this service.

In Settings → Scheduled Web Push enter your job token and subscribe. The service stores the subscription, time windows and page targets. It schedules 30 days of class, check-in and deadline prompts, refreshed on edits in an authorised session. Refresh on reopening. Unsubscribe before clearing a browser profile. Delivery requires a supported push provider, network, device permissions and a running server. Verify with a disposable profile and your own device before relying on it. Other warnings still appear in the open app.

## Revision 3

Stop the old launcher before rebuilding. Restart it after each build so that it serves the new asset names. To keep a prior installation, export JSON first and store it outside the project. A different port or browser profile uses a different local database.

In Inbox, review suggested assessment weights carefully. For a patch use `CA1=20=30` to set the percentage and maximum. For a complete replacement use `!CA1=40=60, Viva=60=20`. The leading exclamation mark archives components omitted from the new list. Matching names retain their IDs. Choose how to treat existing scores when maxima change. Review the diff before approval. Previous plans are available in the course editor. For mark sheets set the roll number first and verify column alignment before accepting. Roster detection is heuristic. Never submit peer data to the optional image service.

Set individual paper dates and IST start times in the course plan. Today → Exam mode shows reserved study time, targets and revision actions. Save course attachments before going offline. PDF previews use the bundled worker. Document text and images stay on the local device unless you enable a service or export the record.

For the additional browser checks, run the production launcher and open a second PowerShell window in the same folder. Use Node 24, the installed dependencies and Playwright Chromium.

```powershell
node .\academic-flow.mjs
node .\calendar-flow.mjs
node .\inbox-flow.mjs
node .\release-flow.mjs
node .\zoom.mjs
node .\motion-flow.mjs
node .\services-flow.mjs
```

The zoom check expects a desktop display scale of 100% before applying Chromium's 200% page zoom. The service test starts an isolated Vite server on localhost port 4322. Browser requests to the synthetic services are intercepted. The scheduler test uses in-memory SQLite and a fake sender.

### External verification still needed

- **P6**. On an authorised test device, install Ledger, grant notifications and subscribe using the private scheduler. With synthetic records, verify delivery while locked, generic copy, opening the intended section, quiet hours and removal. Check the device's PWA and battery settings if delivery is delayed.
- **SD22**. In a disposable authorised Supabase project apply migration.sql, configure the public client settings and use two separate browser profiles with test accounts. Verify owner isolation for both rows and files, offline replay, conflict resolution and sign-out. Use synthetic files and confirm recovery from the exported local backup before testing cloud deletion.

To test a weekly move separately in PowerShell, run the following with the production app still running.

```powershell
$env:LEDGER_RECURRING_TEST = "1"
node .\calendar-flow.mjs
Remove-Item Env:LEDGER_RECURRING_TEST
```

## Semester 4 syllabus and study tracker

Open Courses, choose **Edit course plan**, then **Syllabus**. The outline is available offline after the first full load. Expand a group to see its reading or experiments. **Add … to study tracker** adds only missing items to your draft. Expand a tracker group to update status or mark a revision. Open **Notes and details** for questions, confidence, dates and linked documents. Choose **Review and save** to commit the draft. Discarding it leaves the saved record intact. Removing a topic keeps it out of the tracker until you explicitly add missing items again.

The eight ICE courses match by course code, including differences in spacing, case and hyphenation. A match never changes credits. Study groups are organizational aids. Curriculum pages are listed in the outline. Unmatched courses retain manual entry and the Inbox import route.

For the original January 2027 ICE Semester 4 preset, opening the generic four-credit NPTEL elective proposes Education for Sustainable Development on the same course record. Review the four dates and clear the calendar checkbox to omit them. Registration starts as unknown. The April 16 exam may overlap the compensation window. Verify the schedule before making plans. For other profiles the outline requires the specific offering ID noc27-hs52. The adapted prompts are attributed to Prof. Atasi Mohanty, IIT Kharagpur, NPTEL, under CC BY-NC-SA. See the course link in the outline.

## Course coverage

Open a course and expand a syllabus group. Tick **Covered in class**, **Self-studied** or **Revised** independently. The first tick on a curriculum topic adds that topic to the tracker draft. Use **Review and save** to persist your changes. **Log revision** updates the revision date and count, while the Revised checkbox lets you correct the stage without changing history.

Coverage counts all supplied syllabus topics and named additional tracker topics once. Removing a custom topic removes it from that total. Removing the tracker record for a supplied topic leaves the original curriculum item visible and unmarked. The tracker itself shows the subset added for study. Old Done entries count as self-studied. No other stage is inferred from a previous status or count.

Select a unit or week to open it. Hover over or focus a segment for its topic and stages, or activate it to jump to the topic. Expand a study insight for links to matching topics or groups. On narrow screens the analytics section can be folded below the outline.

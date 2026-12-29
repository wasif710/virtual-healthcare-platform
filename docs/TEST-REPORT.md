# VHP verification report

## Submission verification

The release candidate was verified from clean lockfile installs on Windows with Node.js 24.18.0 and PostgreSQL 17. The PostgreSQL integration suite and startup checks used disposable databases. Zoom and Safepay responses in the integration suite were simulated.

| Check | Before submission fixes | After submission fixes |
| --- | --- | --- |
| Backend regression suite | 120 passed | 120 passed, zero failed or skipped |
| PostgreSQL HTTP integration | 38 passed | 38 passed, zero failed or skipped |
| Fresh database | Migrations applied successfully in integration, with `016` listed separately in the setup guide | All 13 fresh-install migrations verified in order, including the Wellness edition date column |
| Frontend lint and production build | Both passed | Both passed from clean installs |
| Production routing | Startup and direct routes worked from the normal path. The SPA fallback returned HTTP 500 from a dot-prefixed parent directory. | Production startup, health checks, home page, direct appointment route, static assets and unknown API handling passed from both a path with spaces and a path under a dot-prefixed parent directory. |
| npm dependency advisories | Five production findings. The full frontend audit also flagged Vite. | Full frontend and backend audits each reported zero vulnerabilities after compatible lockfile updates. |
| Git whitespace | Two issues | `git diff --check` passed |
| Fictional committee seed | Dry-run rolled back | Dry-run passed on the fresh schema, and the database still had zero accounts before heatmap verification. |
| Synthetic heatmap seed | No fresh seed-and-cleanup check in the initial audit | Created 1,200 fictional patient accounts, 12 fictional doctor accounts and 1,200 labelled synthetic reports. Cleanup removed the fixtures and left zero accounts in the disposable database. |

The integration suite also verified that retired insurance routes are unavailable. Live Zoom video, provider-delivered Safepay webhooks and public deployment were outside this verification run. Earlier provider and browser evidence remains below.

## Committee verification on 10 December 2026

| Check | Observed result |
| --- | --- |
| Server regression and PostgreSQL integration | 114 server checks and 36 HTTP integration checks passed. The integration suite started the application with an unreachable MongoDB URI and wrote only to a disposable PostgreSQL database. |
| Patient history | The Pakistan-time date boundary, inclusive end date, status filtering, empty history, invalid dates, pagination totals and consultation ownership passed. Chrome confirmed the mobile flow and that a consultation deep link survived refresh. |
| Doctor reports | The repeat filter included the six-consultation patient and excluded the five-consultation patient. Chrome verified history detail links and keyboard access to the chart data table. |
| Administrator reports | PostgreSQL totals included zero-result periods, separated service types and respected Karachi calendar boundaries. Chrome matched weekly and monthly chart totals to the API and checked the mobile layout and reload. |
| Running local application | The backend PostgreSQL health and frontend proxy returned HTTP 200. Fictional patient and doctor sign-in passed. The live patient history filter, prescription, laboratory, payment history and home-visit fee endpoints responded. The live doctor report returned 12 weekly and 12 monthly periods. Emergency Help was reachable without a session. |
| Client lint and build | Both passed. |

Live provider follow-ups remain listed under External acceptance. External pharmacy and laboratory integration, automatic appointment reminders, and public deployment remain pending.

## Earlier Phase 6 verification

The local Phase 6 release was verified on 5 December 2026 using Node.js 24.18.0 and PostgreSQL 17. Fixture writes targeted `vph_committee_demo` or independent temporary PostgreSQL test databases.

| Check | Observed result |
| --- | --- |
| Clean dependency setup | Lockfile installs of client and server passed in fresh directories. npm reported the Argon2 install hook was blocked, and the fresh Windows install passed a native Argon2 hash-and-verify smoke check. |
| Fresh PostgreSQL schema and repeatable seed | Applied the five active migrations. Repeated the seed and retained 50 fictional patients, 10 approved fictional doctors, one administrator, 20 bookings and 18 completed consultations. |
| Client lint and production build | Both passed. The build serves through the same-origin application. |
| Server regression tests | 113 passed, 0 failed. Trusted HTTPS proxy and secure-cookie behavior were exercised by the test suite. |
| PostgreSQL HTTP integration tests | 29 reported checks passed, 0 failed. Includes concurrent booking, expiry, training-provider simulations, RBAC, suspension, document release, reporter matching, audit, and aggregate privacy. |
| Chrome desktop and narrow-screen walkthroughs | Eight groups passed, with zero uncaught page errors. Role sign-in, main workspaces and deep links, two doctors seen, the 6/5 repeat boundary, weekly/monthly charts, clinical documents, synthetic heatmap, access denial, an empty history and keyboard focus were exercised. |
| PostgreSQL-only operation | The app started with an unreachable MongoDB URI. The demo and integration suite used live PostgreSQL. |
| Legacy MongoDB recovery rehearsal | The archive of `virtual_healthcare` restored into an authenticated temporary MongoDB instance. Matched 20 collections, 66 documents and 52 indexes. The source matched the same snapshot before and after comparison. The restore instance and temporary files were removed. |

## External acceptance

| Integration | Evidence and remaining work |
| --- | --- |
| Safepay Sandbox | Phase 5 provider-backed PKR 500 success persisted across refresh. Cancellation returned to VHP with an unconfirmed provider status. Retry used the same tracker. The authenticated provider-delivered failure event still requires the approved HTTPS test endpoint. Local signature, failure, and replay cases passed using simulated delivery. |
| Zoom | Phase 2 verified test-account authorization, disposable provider meeting creation, returned guest-link data and provider deletion. Phase 6 verified application lifecycle with simulated Zoom transport. A live audio/video call from the committee demo is a separate manual check if required. |
| Heatmap tiles and maps | Phase 5 verified public sample endpoints. Phase 6 exercised the aggregate page, synthetic provenance and privacy thresholds. |
| Emergency | The HTTP suite exercised dispatch simulation status changes and permissions. |

## Legacy database retirement

On 5 December 2026, explicit approval was given to remove the local MongoDB database `virtual_healthcare` after a PostgreSQL-only restart passed. The verified archive was restored again and matched the current source before deletion. Its checksum matched the existing verification record.

Fresh VHP processes on isolated localhost ports passed seven HTTP smoke checks and all 29 PostgreSQL integration checks both before and after deletion, with MongoDB unavailable to the application. The MongoDB server remained reachable, and its other databases were still listed. The verified backup, `vph_dev`, `vph_committee_demo`, and `vph_dev.vph_previous` were preserved. No public deployment occurred.

On 9 December 2026, the PostgreSQL committee demo moved to `vph_dev`. A private backup of the separate committee database matched 23 tables after a test restore. Only `vph_committee_demo` was then dropped. The backend and frontend proxy both returned HTTP 200 afterward. The retired launcher and its package commands were removed in the following repository cleanup.

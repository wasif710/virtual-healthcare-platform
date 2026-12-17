# PostgreSQL committee demonstration

The local committee walkthrough uses `vph_dev`, with the existing administrator and fictional records imported from the doctor and patient roster CSVs.

## Prepare and launch

For a fresh submission walkthrough, follow the [disposable PostgreSQL seed setup](../INSTALL-FINAL.md#disposable-committee-data). The roster below describes the original local committee setup.

Use Node.js 24 and local PostgreSQL. The server's private `.env` points to `vph_dev`. Install dependencies once in both directories. Then use `npm run dev` in either directory as needed. The server command starts Express directly when needed. The client command makes sure the backend is ready, then starts Vite. Both reuse healthy VHP services, report readiness, and return the terminal prompt while the processes keep running in the background. The root `Start-VHP.ps1` runs the same checks as the client command. For backend file watching in the terminal, run `npm run dev:watch` in `server` while port 5000 is vacant.

```powershell
Set-Location D:\FYP\server
npm ci
npm run dev
```

```powershell
Set-Location D:\FYP\client
npm ci
npm run dev
```

Open [the local committee app](http://localhost:5173). Keep the configured hostname for login and checkout returns. Use the private `VPH_Demo_Doctors.csv` and `VPH_Demo_Patients.csv` rosters for demo account credentials. The row positions below refer to data rows after the headers.

| Account | Purpose |
| --- | --- |
| Patient row 1 | Two doctors seen, appointments, health case, clinical documents, follow-up, home visit, emergency and insurance |
| Patient row 2 | Five completed consultations with Doctor 01, plus a no-show |
| Patient row 49 | Empty patient history |
| Patient row 50 | Clean account for the doctor-application rehearsal |
| Doctor row 1 | Repeat consultation reports and clinical workflows |
| Doctor row 2 | Second doctor in Patient 01's history |
| Existing `vph_dev` administrator | Approvals, oversight, reports, audit, insurance and emergency simulation |

The imported baseline contains 50 fictional patients, 15 approved fictional doctors, one administrator, 20 appointments and 18 completed consultations. It includes 30 initially available slots and one booked billing appointment. Publish fresh availability from the doctor workspace when the original dates pass.

The seeded appointments are in-person. For a Zoom test-account walkthrough or a Safepay Sandbox checkout, use the provider settings in [Deployment](DEPLOYMENT.md). Provider webhook delivery still needs an approved HTTPS endpoint.

## Committee checklist

| Module and role | Walkthrough | Expected result and evidence |
| --- | --- | --- |
| Accounts, roles and patients | Sign in as Patient 01, Doctor 01 and Administrator. Open My Health as the patient. Sign in as Patient 49 for an empty history. | Each role gets its own workspace. Private routes reject other roles. Chrome and PostgreSQL HTTP suite. |
| Doctor approval | Submit a fictional application as Patient 50. In a separate browser context, review it as Administrator. Check Find Doctor. | A pending applicant is hidden. Approval enables discovery and doctor access. HTTP workflow suite. |
| Availability and appointments | Doctor 01 opens My Availability. Patient 01 chooses an available slot and explicitly consents to any case sharing. Open My Appointments. | The appointment links the patient, doctor and slot. An overlapping or simultaneous request is refused. Chrome screens and HTTP workflow suite. |
| Consultation and telemedicine | Open a historical consultation, then demonstrate Start and Complete with a fresh eligible slot. For a real call, use the separate Zoom test-account setup. | Authorized doctor controls lifecycle. An unstarted appointment expires after the grace period. A started call stays available. Modeled HTTP lifecycle plus Phase 2 provider meeting creation and deletion. |
| Home visits | Open the seeded request as Doctor 01, propose a time, then switch to Patient 01 to accept. For the live rehearsal, use a future time free for both. | Only the assigned participants confirm the time. Admin sees oversight. Chrome screens and HTTP workflow suite. |
| Prescriptions and pharmacy | Doctor 01 issues a fictional prescription from a completed consultation. The patient requests fulfillment from My Prescriptions. The Administrator opens Pharmacy Requests, marks it preparing, then completes the simulation. The patient checks the status after refreshing. | Only the patient and treating doctor can read the prescription. Administrators see the simulation reference, timestamps and status. Revoking an issued prescription cancels open fulfillment. |
| Laboratory | As the patient, request a sample collection time on an unreleased lab order. As the ordering doctor, confirm the time, save a draft result, attach a fictional PDF, and release it. Go to My Health → Lab orders and reports as the patient and download the PDF. | Only the ordering doctor can record, attach and release. The patient sees the collection status and receives the report after release. |
| Payment and insurance | Use Safepay Sandbox for PKR appointment checkout. Open Payment History to review attempts. If a fictional completed home visit has a quoted fee, open Home Visit Payment from its record. As Administrator, review an appointment insurance submission, then revisit as the patient. | The reporter controls paid status. Cancellation can leave payment pending. Retry reuses the tracker. The patient's history shows both service types. Insurance displays VHP review. Provider webhook delivery remains open. |
| Emergency dispatch | Open `/emergency-help` signed out and inspect the Rescue link and nearby-hospital search. Do not place a demo call. Sign in as a patient to submit a fictional simulation, then as Administrator to choose a free demo unit, record arrival and complete it. | A busy unit cannot be assigned twice. The patient can review their own simulated response timeline. |
| Disease heatmap | Filter Abbottabad and influenza by the seeded month and the previous month. Try a combination with no published data. | Three distinct fictional patients in each month and synthetic provenance. Small groups and identities stay private. Chrome and HTTP privacy checks. |
| Symptom checker, wellness and follow-up | Open the guided symptom form, a published wellness article and Patient 01's follow-up. Refresh the article link. | Scope and urgency are visible. A follow-up is a reminder. Draft wellness content stays private. Published links keep the selected article after refresh. |
| Analytics and audit | Doctor 01 opens Care Reports and toggles weekly/monthly and Repeat patients only. Patient 01 opens Doctors Seen. Administrator opens Reports, switches the trend period and checks pending payment reviews. | Only the six-visit patient qualifies as a repeat patient. Patient 01 sees two doctors. Admin trends show online, in-person and home visits in separate counts including zero periods. The current period is marked to date. Payment review counts are operational exceptions. |

Walkthrough writes change the demo records in `vph_dev`. Use the independent regression suite for disposable write tests and permission failures.

## Phase 8 — Final UI, history and committee walkthrough

This is the final implementation phase. The proposal's Module 8 remains Lab Tests.

| Area | Phase 8 acceptance |
| --- | --- |
| Patient history | Make appointments, consultations and doctors seen easy to find. Show the date, clinician, status and linked details. Verify date and status filters with records and with an empty history. |
| Doctor reports | Show appointment and consultation history, unique patients treated, and repeat patients. The existing five-visit and six-visit fixtures must show that only the six-visit patient qualifies for the repeat filter. |
| Admin reports | Make platform totals and historical trends easy to read. Explain each metric and its date range, and preserve the existing access boundaries for individual records. |
| Weekly and monthly charts | Use clear axes, units, labels and totals. Use Monday-start weeks and calendar months in Pakistan time. Show zero-result periods and provide a readable data table. Cross-check displayed totals against PostgreSQL. |
| Visual polish | Keep the existing design. Standardize status badges, spacing, report filters and navigation. Test mobile layouts, keyboard navigation, and loading, empty and error states. |
| Final verification | Rehearse the patient, doctor and admin walkthroughs with fictional data. Verify history and chart totals after refresh, and record the observed results and any outstanding live provider checks. |

For the final walkthrough, start with patient appointment history and open a completed consultation from its card. Then open the doctor's Care Reports and select **Repeat patients only**. Finish in the administrator's System Reports by switching Weekly to Monthly and opening **View data table**. The latest results are in the [final committee acceptance report](TEST-REPORT.md#final-committee-acceptance-on-10-december-2026).

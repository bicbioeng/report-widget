# Changelog

## 1.17.0

Additive. The payload contract is unchanged, and without the new setting live captions work as before.

- **`config.liveCaptions`** (default `true`). With `false`, the voice part never starts the browser's speech recognition, which in Chrome sends the audio to Google: only `transport.transcribeAudio` turns the recording into text. While recording it shows the timer, the level and "Recording…".
- With `liveCaptions: false`, a recording that gave no words stays attached, says why, and offers "Try again" (sends the same recording), "Record again" and "Download recording". When the server has no transcription, the form says so before anyone records.
- A recording belongs to the open form. Closing it stops the microphone and the screen recording, cancels the upload, and nothing from it lands in the next report. A permission granted after closing starts nothing.
- "Record again" replaces the earlier recording only once the new one is finished; a late answer for the earlier one is dropped.
- A recorder that fails keeps what it already recorded and says that it stopped early.
- Send, My reports and "Problem with this form?" wait while something is being recorded.
- `useMediaRecorder` has `cancel()`, and `start()` does nothing until the last recording is finished.
- `transport.transcribeAudio` gets an optional `signal`. The KIDS transport sends a recording once; it no longer repeats the upload by itself after a network failure.

## 1.16.0

Additive. Payload contract 1.3; the transport interface is unchanged.

- **Point and comment** replaces "Pick an element". The reporter clicks anywhere on the page and types a note at each spot, as many as they like; numbered pins are drawn on the screenshot and listed in the dialog, where each can be removed. Notes go into `summary` as a "Pinned notes" list and into `context.pins`; `context.element` is the first pin's element. Send works with pinned notes alone. See PAYLOAD.md.
- `startElementPick` takes optional `hint` and `cancelText`, and resolves `point` (the click, viewport px).
- New module `src/pins.js` (`pinSession`, `askNote`, `drawPins`, `pinMarks`, `pinsText`, `pinSummary`, `pinPayload`).

## Unreleased

Additive; the six required transport functions are unchanged.

- **My reports filters.** Status, Assignee (with 'Unassigned') and, when there is more than one kind, Kind filter the fetched list on the client. 'No reports match' with 'Clear filters' when nothing passes.
- **Assignee on every row**: the report's `assignee`, else `ticket.assignee`, else 'Unassigned'.
- **Optional staff editing.** With `config.myReports = { canEdit, members }` (or `canEdit` / `members` props on `MyReports`), rows show Status and Assignee dropdowns that call the new optional transport methods `updateFeedbackState(id, state)` and `updateTicketAssignee(ticketKey, assigneeId | null)`. Edits are optimistic and revert when the call rejects.
- The KIDS adapter implements both (`PATCH /feedback/:id/state`, `PATCH /agile/tickets/:key`); they toast the server error and reject.
- `STATE_LABELS` and `KIND_LABELS` now live in `src/reportFilters.js`; the package exports are unchanged.

## 1.7.1

- `STATE_LABELS` / `STATE_COLORS` include `testing` ("Testing", cyan). KIDS reports cards in the Testing column as their own state instead of "In progress".

## 1.1.1

- Subpath imports now resolve in tools that ignore `package.json` `"exports"` (Create React App's Jest 26/27, older webpack, TypeScript `moduleResolution: node`). `adapters/kids/` and `adapters/reads-graphql/` hold stub `package.json` files that point into `dist/`, and `styles.css` is also copied to the package root. `"exports"` is unchanged. `test/legacy-resolve.test.mjs` checks every exported subpath this way.

## 1.1.0

Additive. Payload contract 1.1; the transport interface is unchanged.

- **Report a problem with the Report form itself.** A "Problem with this form?" link sits in the form footer, in the error shown when Send fails, and under upload warnings. It opens a one-field form that attaches diagnostics: widget version, form state, the last error and its stack, what the reporter had filled in (free text clipped), failed attachments, browser and viewport. The report goes through the same `transport.submitFeedback` (then `finalizeFeedback`) with `kind: 'report-tool'`, a `"Report tool: "` summary prefix and `context.diagnostics`. If that fails as well, the reporter can copy the whole report. See PAYLOAD.md.
- **Report works over open antd Modals and masked Drawers.** The floating button is now portaled to `<body>` at z-index 1150. That is above antd overlays (1000, nested 1100) and below the report modal (1160) and annotator (1170). Clicking it no longer lands on a host overlay's mask, so `maskClosable` overlays stay open. When the button would cover an open Drawer or Modal panel (a right-side drawer's footer, for example), it moves onto the mask beside the panel. Alt+Shift+F is unchanged.
- New exports: `WIDGET_VERSION`, `REPORT_TOOL_KIND`, `REPORT_TOOL_PREFIX`, `buildDiagnostics`, `buildReportToolPayload`, `clipText`, `errorRecord`.
- `fixtures/vite/overlays.html`: an antd Modal and a masked right-side Drawer with footer buttons, and a stub transport.

## 1.0.0

- The KIDS Report widget packaged as `@bicbioeng/report-widget`, with the `kids` and `reads-graphql` transports.

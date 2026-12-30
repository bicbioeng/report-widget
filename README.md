# @bicbioeng/report-widget

This is the KIDS in-app **Report** button, packaged for any React app: Vite, CRA (react-scripts 5) or the Next.js App Router. It lets someone report a bug, idea or question and attach any of these:

- a screenshot, taken automatically or with exact pixels, which they can annotate
- a voice note with a transcript
- a screen recording
- files

It also captures context without the reporter doing anything: browser, viewport, recent errors and failed requests, and route history. The reporter can see all of it before sending.

Version 1.0 behaves exactly like the KIDS widget; later changes are in [CHANGELOG.md](./CHANGELOG.md). The payload contract is in [PAYLOAD.md](./PAYLOAD.md).

## Install

No registry and no token. Install from a release tag:

```
npm install github:bicbioeng/report-widget#v1.0.0
```

The tag holds the built `dist/`, so nothing is compiled at install time, and plain `npm ci` works in CI and Docker builds. To upgrade, change the tag. Peer dependencies are `react`/`react-dom` >=18, `antd` ^5.13 and `@ant-design/icons`. CRA apps with peer conflicts need to add `--legacy-peer-deps`, as they already do.

The widget ships in every consumer's public bundle anyway, so a public repo gives nothing away. GitHub Packages was rejected because its npm registry asks for a token even for public packages, and that token is needed in every READSTech repo, every Docker build and every agent QA worktree.

## Use

```jsx
import { ReportProvider, FeedbackWidget, RouteRecorder, installContextBuffer } from '@bicbioeng/report-widget';
import { createKidsTransport } from '@bicbioeng/report-widget/adapters/kids';
import '@bicbioeng/report-widget/styles.css';   // global, once

installContextBuffer(); // optional: call at app start to catch errors from before first render

const transport = createKidsTransport({ baseUrl: import.meta.env.VITE_REST_API_URL, getAuthHeaders });

<ReportProvider config={{ transport, buildSha: import.meta.env.VITE_BUILD_SHA, appName: 'KIDS', getImpersonation }}>
  <RouteRecorder pathname={useLocation().pathname} />   {/* or omit pathname: history patch */}
  <FeedbackWidget onOpenTicket={(key) => navigate(`/browse/${key}`)} />
</ReportProvider>
```

- **No environment reads inside the package.** Pass the build SHA, app name and impersonation through `config`. The package never reads `import.meta.env` or `process.env`.
- **Safe at import and on the server.** Nothing touches `window`, `document` or `navigator` at import time. The provider installs the context buffer in an effect; the call is idempotent.
- **Next.js App Router.** The transport holds functions, so create it and the provider inside a `'use client'` file. Pass `usePathname()` to `RouteRecorder`. Import `styles.css` from `app/layout`. See `fixtures/next`.
- **Crash screens.** An error boundary's crash screen may render outside the provider. Use `<FeedbackWidget hideButton config={config} />` there, and call `openFeedback({ kind: 'bug', summary, noAutoShot: true })`.
- **Voice without the browser's speech recognition.** `config.liveCaptions: false` keeps recorded audio with your own transcription service: the browser's speech recognition (in Chrome, a Google service) is never started. Use it when the transport can transcribe. Default `true`.

### Transports

- **`@bicbioeng/report-widget/adapters/kids`**:
  - Signature: `createKidsTransport({ baseUrl, getAuthHeaders, onError? })`.
  - Talks to the KIDS REST API and returns `ticketKey`.
  - Errors on calls that aren't silent go to `onError`. The default is antd `message.error`, deduplicated for 5 s. Pass KIDS' `toastError` to share its dedupe map.
- **`@bicbioeng/report-widget/adapters/reads-graphql`**:
  - Signature: `createReadsGraphqlTransport({ app: 'gedb' | 'bnfr', client, gql, getEmail?, folder?, projectName? })`, or pass `url` and `getHeaders` in place of `client` and `gql` for plain fetch.
  - Built for backends that only have the single-shot `submitFeedback` mutation plus `getUploadUrl`.
  - The title gets an app prefix, e.g. `[GEDB] …`. Nothing is sent until `finalizeFeedback`. `ticketKey` is `null`.
- **Your own transport.** Implement the six functions in PAYLOAD.md. `updateFeedbackState` and `updateTicketAssignee` are optional (see My reports below).

### My reports: filters and staff editing

- **Filters.** Above the list sit Status, Project (with 'No project' when a report has none), Assignee (always with 'Unassigned') and, when the reports hold more than one kind, Kind. They run on the client over what `fetchMyFeedback` returned and combine with AND. When nothing passes, the tab shows 'No reports match' with a 'Clear filters' link.
- **Project.** Each row's grey line shows the report's `project`, else `ticket.project`, else the prefix of its `ticketKey` (`GERMANIUM` from `GERMANIUM-170`). Either may be a string or `{ key }`, `{ prefix }` or `{ name }`. A row with none of them shows no project and falls under 'No project'.
- **Assignee.** Each row ends its grey line with the report's `assignee`, else `ticket.assignee`, else 'Unassigned'. Either may be `{ id, name }`, `{ displayName }`, `{ email }` or a plain string. A backend that does not send one shows every row as 'Unassigned'.
- **Staff editing.** Pass `config.myReports = { canEdit: true, members: [{ id, name }] }` on `ReportProvider`, or `canEdit` / `members` props on `MyReports`. Rows then get a Status dropdown (needs `transport.updateFeedbackState(id, state)`) and, on rows with a ticket, an Assignee dropdown (needs `members` and `transport.updateTicketAssignee(ticketKey, assigneeId | null)`; `null` unassigns). Without `canEdit` or the method, the control is simply absent.
- **Edits are optimistic.** The row changes at once; if the transport rejects, it goes back. The widget shows no toast of its own, so the transport must surface the error (the KIDS adapter toasts the server's error text, deduplicated). A transport that rejects silently leaves only the revert.
- The KIDS adapter implements both: `PATCH /feedback/:id/state` with `{ state }` and `PATCH /agile/tickets/:key` with `{ assigneeId }`.

## Develop

```
npm install
npm run build          # tsup → dist/ (ESM .js + CJS .cjs + .d.ts/.d.cts + styles.css)
npm test               # node:test against dist: SSR render + both adapters
npm run pack:fixtures  # fixtures/report-widget.tgz
cd fixtures/vite && npm install && npm run build
cd fixtures/next && npm install && npm run build
```

Release: bump `version`, run `npm run build`, commit (dist/ included — CI fails if it's stale), tag `vX.Y.Z`, push the tag. Consumers install `github:bicbioeng/report-widget#vX.Y.Z`.

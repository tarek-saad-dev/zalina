# Issue 78: isolated verification handoff

This is a partial prerequisite. Workflow integration, hosted approval resolution, a lockfile, and P0 browser measurements remain outstanding. A successful orchestration is not an acceptance pass. Attach individual reports and logs to the PR for independent review, with the run URL and environment. Do not mark READY_FOR_TAREK from this tooling alone.

## Owner actions and trust boundary

The owner must open Actions runs 47698080445 and 47722918258, inspect any approval prompt and repository Actions settings, and record the precise reason and authorized UI action on the PR. The `action_required` conclusion and zero jobs do not establish the reason. Approve only a verified trusted run; preserve fork protections. Run 47735431208 rejected workflow changes because the publishing app lacks workflows permission. An owner must review and make any workflow edit through an authorized workflow-capable path; do not grant workflow write access to the self-hosted agent.

For integration, the owner should require explicitly authorized full candidate and base SHAs from this repository, verify provenance before execution, and run each in separate disposable hosted environments without secrets, persisted credentials, production access, or self-hosted execution. Use the reviewed harness from a trusted checkout, not the candidate's copy. Deny outbound network at the OS/container boundary; browser interception cannot confine server code. Pin actions and browser tooling, retain sanitized artifacts 1–3 days, bound storage, and clean up even on failure. Require matching SHA/tree, successful individual checks, complete browser reports and comparison, and independent review. Preserve main-only trusted control and human merge approval. This document does not authorize arbitrary code execution.

## Dependencies and exact-head checks

`package-lock.json` is ignored and not tracked. The control script falls back to `npm install --package-lock=false`; it is not reproducible. In a network-enabled trusted checkout, generate a real lockfile, review resolution, integrity, Node/npm compatibility and install scripts, then validate `npm ci`, tests, typecheck and build. Align runner/deploy installation only after compatibility validation and explicit production approval. Do not fabricate a lockfile or add duplicate caches.

For each clean checkout, record the install command, exit code, Node/npm versions, platform and install log separately. Then run:

```sh
node scripts/performance-qa/verify-head.cjs "$AUTHORIZED_SHA" /tmp/zalina-verification
```

The full SHA must equal HEAD. Output must be outside the checkout. The script records the tree, individual exit codes, bounded logs, test counts and clean-tree result, and fails closed on missing test counts or failures. Each command has a 15-minute timeout and a 5 MiB output limit; exceeding either fails the check. Identify whether evidence came from a sandbox or trusted workflow. Run again for the exact final head; earlier results do not prove it.

## Browser lab procedure

**Blocked:** The trusted launcher and independently checked source/build/server provenance are not implemented. The comparison command fails closed; do not treat browser reports as exact-head evidence. Implement and independently review that binding before running the procedure below.

Use a disposable, network-isolated environment, no production secrets, and mock payment configuration. Install a reviewed pinned Playwright and matching Chromium in the trusted harness environment. In each candidate/base checkout, start `node "$TRUSTED_HARNESS/scripts/event-acceptance-mock.cjs"`, build with `NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:4187`, `NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000`, `NEXT_PUBLIC_PAYMENT_GATEWAY=mock`, then start the production server on loopback port 3000. Use the trusted harness path for both runs:

```sh
node "$TRUSTED_HARNESS/scripts/performance-qa/browser.cjs" /tmp/base-browser.json
# Stop and clean up base server and fixture; repeat with the authorized candidate.
node "$TRUSTED_HARNESS/scripts/performance-qa/browser.cjs" /tmp/candidate-browser.json
node "$TRUSTED_HARNESS/scripts/performance-qa/compare.cjs" /tmp/base-browser.json /tmp/candidate-browser.json /tmp/comparison.json
```

Capture build/server logs, exact SHAs, tree IDs, browser and environment versions alongside reports. Stop both processes and remove disposable files on exit, including failure. Use identical resource limits and tooling. The fixture accepts `delayMs` and exposes request/response counts; the runner requires the hero booking CTA before the delayed response, then tests event links and booking navigation without mutation. It checks AR/EN, card/banner, desktop default and mobile 400 kbps/400 ms with 4x or 6x CPU, blocked media/reduced motion, and no-JS query preservation. A failed assertion is recorded and fails the report. The main-based implementation may fail these acceptance checks; investigate rather than suppress them.

FCP, LCP and largest-window CLS and encoded bytes are sampled from navigation through load plus three seconds. They are lab values, not field INP; bytes cover finished responses in that window. Interception disables HTTP caching, so these are cold/intercepted samples, not warm results. CDP cache event counts are recorded; a genuine warm-cache measurement remains outstanding and requires an isolated network boundary without interception and suitable cache instrumentation. Comparison requires the same browser, window, cache description, all 12 scenarios and all metrics; it reports absolute deltas without invented budgets. The no-JS checks must also pass for the report to pass. No measurements are claimed here.

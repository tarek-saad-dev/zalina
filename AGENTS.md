# Zalina — Agent Rules

GitHub issues are the source of truth for task scope. Pull requests are the source of truth for implementation, verification, review findings, and release readiness.

Read `docs/agent-control-plane/CONTROL-PLANE.md` before changing code.

## Project

- Repository: `tarek-saad-dev/zalina`
- Base branch: `main`
- Stack: Next.js 14, React 18, TypeScript, Tailwind CSS
- Package manager: npm
- Install: `npm ci`
- Tests: `npm test`
- Typecheck: `npm run typecheck`
- Build: `npm run build`
- Local runtime: `npm run dev`
- Production: `https://zalinaarabianvillage.com/`

## Execution guardrails

- One builder branch per issue: `codex/issue-<number>`.
- Implement only the originating issue scope.
- Never commit secrets or credentials.
- Authorized agents may merge and deploy routine scoped changes after technical verification; no separate human approval is required.
- Push/merge of runtime changes to `main` triggers `.github/workflows/deploy.yml` and production deployment. Explicit policy/test-only paths in that workflow do not trigger a rebuild. The command envelope on `codex-control` remains unaffected.
- `READY_FOR_TAREK` is a legacy workflow status meaning technically ready for agent merge and deployment, not awaiting human approval.
- Prefer targeted tests while developing. The control workflow also runs the repository verification gate.
- Separate pre-existing failures from regressions.

## Production safety

Agent verification must not create or mutate real production bookings, payment transactions, customer data, service execution state, or other business records.

- Prefer local tests, mocks, fixtures, and non-production flows.
- `.env.example` uses the mock payment gateway for local work.
- Do not use production secrets.
- Do not treat a successful page load as proof that mutation flows are safe.

## Lifecycle

`PLANNED -> BUILDING -> REVIEW -> FIXING -> REVIEW -> READY_FOR_TAREK -> MERGED`

`READY_FOR_TAREK` requires:
- issue scope complete
- current head verified
- tests/typecheck/build green, or clearly named pre-existing failures
- independent Codex review with no unresolved material findings
- PR open against `main`
- safe to deploy immediately after technical verification

## Control commands

ChatGPT is the normal operator. It translates Tarek's natural-language request into a validated command envelope on the dedicated `codex-control` branch.

Supported actions are:

- `EXECUTE`
- `REVIEW`
- `FIX_FINDINGS`

Exact owner comments `DEV_ACTION: EXECUTE|REVIEW|FIX_FINDINGS` remain a manual fallback.

A push to `codex-control` must never deploy production. Routine status checks are handled by ChatGPT from GitHub without spending a Codex run.

The isolated builder retains its credential boundary. The authorized GitHub-connected delivery agent may merge and deploy verified routine changes without separate human approval.

## DRVO central infrastructure reference

- Authorized operators consult the private `tarek-saad-dev/drvo-infrastructure` repository, its `AGENTS.md`, `DATABASE_ACCESS.md` and `projects/registry.json` for verified project mapping and approved operations. Stop if access or mapping is missing.
- Owner policy: routine task-scoped review, merge and deployment are authorized without separate human approval when technical gates pass. Follow the current central `AGENTS.md`; older human-only routine merge/deploy rules are superseded. Preserve migration, data safety, review, rollback and credential boundaries. Never give untrusted jobs production credentials.
- Do not copy passwords, connection strings, host credentials, private registry contents or production data into this repository, issues or logs. Use approved private operations and bounded project-scoped diagnostics; prefer read-only database grants. Require explicit approval and verified recovery for destructive data actions and schema migrations.

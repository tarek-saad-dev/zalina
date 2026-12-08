# Read-only deployment health preparation

This is preparatory tooling, not evidence of a production optimization. Actual VPS state, deployed SHA, backend connectivity, resource use, release/rollback layout and recoverability are **unverified**. No production probe was run by the builder. Do not infer them from HTTP success. Obtain owner approval and inspect the actual deployment contract before server changes, cleanup, rollback tests, or any production load test.

## Probe

Run deliberately by an operator with Node.js. The default origin is the official public HTTPS site; invoking the command makes real sequential GET requests (including the booking page, which may cause server-side reads), so run it only when appropriate:

```sh
node scripts/health-probe.cjs
```

For an explicitly trusted isolated environment, specify both the origin and its allowlist entry, without credentials, paths, query strings or fragments:

```sh
node scripts/health-probe.cjs --origin http://127.0.0.1:8080 --allow-origin http://127.0.0.1:8080 --timeout-ms 5000
node --test scripts/__tests__/health-probe.test.cjs
```

The probe makes four sequential requests: EN and AR home pages, EN booking entry, and the public PNG logo. It accepts up to three redirects only within the configured origin and the same route (a trailing slash is allowed). Each route has a total deadline (default 5 seconds, maximum 30 seconds), a connection deadline capped at 3 seconds, and a 2 MiB response limit. It requests identity encoding; content encoding is reported if supplied, but compressed HTML cannot pass the semantic check. Evidence is sanitized JSON, with status, byte count, selected constrained headers and timing in milliseconds. Null means unavailable, including DNS for literal IPs and TLS for HTTP. Timings are elapsed from the start of each route, including redirects; they are not independent phase durations. No HTML, redirect locations, cookies, arbitrary headers or URLs are printed. Failures exit nonzero. A 200 with a matching HTML language and body is a sanity check, not proof of correct content or functionality. Dynamic HTML and static asset cache headers have different expected policies; the script reports them without enforcing a universal policy. No cold/warm or concurrency benchmark is performed.

## Operator inventory (read-only)

First establish the actual Zalina unit with the owner. Do not use a unit or directory belonging to another tenant. The following commands show candidates and aggregate system data; review output privately for sensitive names before sharing. They do not print environment variables, process arguments, private configuration, or credential contents. Commands requiring elevated access should be run only with existing operator authorization.

```sh
systemctl list-units --type=service --all --no-pager --plain | grep -i zalina
systemctl list-unit-files --type=service --no-pager | grep -i zalina
# Replace only after verifying the exact unit belongs to Zalina:
unit='VERIFIED_ZALINA.service'
systemctl show "$unit" -p User -p Group -p ActiveState -p SubState -p WorkingDirectory -p FragmentPath
# ExecStart can contain secrets or arguments: inspect privately, redact before recording.
systemctl show "$unit" -p ExecStart
systemctl list-timers --all --no-pager
ss -ltn
 df -h
 df -i
free -h
uptime
```

Identify the actual reverse proxy, unit owner, process and active release from the verified unit and operator knowledge. Inspect proxy configuration privately without printing it into logs; record only relevant HTTP version, keep-alive and compression settings after redaction. With verified Zalina-owned paths, record `readlink -f -- "$path"`, `stat -- "$path"`, and `du -sh -- "$path"` for the working directory, release links and cache/image directories. Check filesystem ownership and references before considering retention. Review service logs privately with a bounded `journalctl -u "$unit" -n 50 --no-pager`, redacting customer data and secrets; never paste raw logs. Enumerate deployment scripts, dependencies, scheduled jobs and backup/rollback procedures with the owner without opening credential files or changing state. Do not assume paths, service names, or that missing repository configuration means missing VPS configuration.

## Future deployment integration

The existing workflow's root URL check does not establish exact deployed SHA, build/test provenance, service health, backend read-only connectivity, resources, or rollback. A future trusted-main-only deployment workflow can invoke this probe with bounded retry and a timeout, alongside independently verified deployment SHA/build evidence, service and backend checks, before/after disk and RAM observations, and a documented recoverable rollback test. Audit manual dispatch authorization without dispatching it as a test. Workflow changes are blocked in this slice by the observed GitHub App permissions; no workflow is changed here. Retention and performance changes require actual inventory, measured baselines and explicit owner approval, including offsite recovery verification before deleting backups. Never delete uploads, business records, logs, credentials, sessions, other services or referenced releases based on this probe.

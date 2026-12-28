# WIN security review

Date: 2026-11-09. Recommendation: CONDITIONAL — suitable for demonstration; production onboarding requires configured Supabase and a successful static scan.

## Baseline and scope

The workspace was empty and was not a Git repository when work began. No application baseline, prior commits, removed security code, or meaningful git blame exists. Under the differential-review skill's greenfield exception, this is a standard risk-focused review, not a claimed historical differential audit. The supplied Sites/Vinext scaffold was retained.

Reviewed authored surfaces: app/page.tsx, app/layout.tsx, app/win.tsx, app/components.tsx, app/globals.css, lib/domain.ts, supabase/migrations/001_win.sql, tests/domain.test.mjs, tests/auth-stub.sql, tests/rls.sql, public/favicon.svg, environment example, package changes and README. Review depth: full authored auth/data/state-transition logic; surface review of presentation files. Bundled UI primitives, platform runtime internals and third-party dependencies were not comprehensively audited.

## Findings and risk

| Severity | Confirmed unresolved vulnerabilities |
| --- | --- |
| Critical | 0 identified in reviewed scope |
| High | 0 identified in reviewed scope |
| Medium | 0 identified in reviewed scope |
| Low | 0 identified in reviewed scope |

These counts are not proof of absence. Assurance remains limited by the failed Semgrep engine run, no configured live Supabase project, and no comprehensive dependency audit.

## Trust boundaries and evidence

- Auth: app/win.tsx uses Supabase Auth SDK methods; no passwords are written to the demo store. app/page.tsx forwards only the public Supabase URL/key. Service-role credentials are not present.
- Tenant ownership: 001_win.sql lines 28–32 permit authenticated marketplace reads and only own, initially available inserts. Direct client updates/deletes are not granted.
- Private exchanges: lines 53–58 restrict reads to buyer, seller or assigned staff. Staff assignment is read-only for ordinary accounts (lines 4–11).
- Requests: request_exchange (line 77) authenticates, locks the listing, rejects unavailable/self-owned material, and derives seller, material and quantity from the database. Partial unique indexes prevent duplicate active buyer requests and multiple accepted exchanges.
- Workflow: transition_exchange (line 93) locks listing then request consistently, checks current state, restricts acceptance/completion to the supplier, and requires an independent staff reviewer for inspection. Completion requires a passed inspection. Competing pending requests are rejected atomically.
- Both SECURITY DEFINER RPCs use an empty search_path, schema-qualified objects, explicit auth.uid checks, and revoked PUBLIC/anon execution. Their narrow authenticated entry points intentionally permit the authorized workflow.
- Audit events: clients have SELECT only; RPCs insert action history. RLS follows visibility of the parent exchange.
- Browser safety: material/company text is rendered as React text, without authored dangerouslySetInnerHTML/eval sinks. Report downloads are generated from local JSON and revoke their object URL.
- Demo separation: only demo data is persisted to localStorage. Sign-out resets live state in the auth callback. A user-ID guard discards late data refresh results after account changes.

## Adversarial cases checked

1. Regular user supplies another owner's UUID in a direct listing insert: database RLS denies it.
2. Regular user inserts an already-exchanged listing or directly updates status: denied, preventing forged completed impact.
3. Business user inserts their own admin role: table privileges deny it.
4. Buyer accepts their own request or supplier passes their own inspection: RPC rejects it.
5. Unrelated user selects exchanges/audit events: zero private rows returned.
6. Two buyers request the same listing: one supplier acceptance rejects the competing request; only one accepted/completed exchange is permitted.
7. Supplier completes before inspection: rejected. Independent reviewer passes inspection, then supplier completion succeeds and records an audit trail.
8. Anonymous caller selects listings or invokes request RPC: denied.

## Blast radius

- authenticate: one form-submit entry point; affects session and connected workspace.
- saveListing: one form-submit entry point; writes one listing and opens its analysis.
- requestExchange: one material-detail action; calls one authenticated SQL RPC.
- transition: five action branches (accept, reject, pass, fail, complete); calls one SQL RPC spanning listings, exchanges and audit events.
- refreshData: three direct application call sites (auth callback, request, transition); reads listings and exchanges. Late responses are guarded against account changes.
- No removed access-control code or historical regression could be assessed because there was no baseline.

## Validation

- TypeScript no-emit check passed.
- Three Node test groups passed: numeric/category bounds, logistics calculations, and completed-only impact aggregation.
- Migration applied successfully to an isolated PostgreSQL 18 instance with a minimal auth.uid/auth.users test stub.
- tests/rls.sql passed tenant isolation, role escalation, anonymous access, duplicate request, competing request, inspection/completion and audit-history checks.
- Browser checks verified material submission/analysis, exchange request → acceptance → inspection → completion, logistics recalculation, and a 390px mobile landing layout without horizontal overflow. A later mobile-dashboard inspection timed out in browser tooling; that specific visual check remains incomplete.
- Production build passed before final documentation/package work; final build is recorded by packaging.

## Static scan failure

The approved full Semgrep scan attempted all 10 ruleset jobs through the skill's unmodified run-scans.sh with --metrics=off. Every job failed in the Windows semgrep-core RPC subprocess. There is no usable static scan result and no SARIF merge. See ../static_analysis_semgrep_1/REPORT.md and scans.json. No clean-scan claim is made.

## Production limits and follow-up

Use a real Supabase project to verify confirmation-email delivery, authenticated browser sessions, rate limits, and deployed environment values. Tests use a local auth stub rather than Supabase's entire Auth service. Concurrency protections were reviewed and sequential competing requests tested; multi-connection stress tests were not run. No payment, issued-credit, AI-provider, live-route or real-fleet integration is present. The UI labels these boundaries. Before production operations, rerun the approved scan in a working engine, perform dependency review, and test deployed cross-account workflows.

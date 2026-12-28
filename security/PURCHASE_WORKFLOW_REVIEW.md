# Purchase workflow security review — 2026-11-14

## Scope and baseline
High risk: account provisioning/deletion, RLS, inventory locking, private uploads, and order transitions. Reviewed migrations 003/004, the order-reviewer function, app/orders.tsx, app/win.tsx, lib/domain.ts, lib/quality-reports.ts, components, setup and deployment configuration. No Git repository exists in this workspace, so no commit comparison or blame is available. Baseline was the original 001/002 schema and the pre-change UI read during this task. Historical Semgrep runs failed in the Windows engine; this report is not a clean Semgrep result.

## Findings and controls
- Old global mediator inspection privileges were removed. The inspection RPC requires the order-specific reviewer assignment and a nonexpired account. Browser-visible roles do not grant authority.
- Auth app metadata is assigned only by the privileged server. A transaction-scoped Auth insert trigger verifies the accepted order and buyer and creates the unique assignment. Duplicate creation rolls back Auth insertion. A failed HTTP response after a successful creation can be recovered by refreshing the order; the chosen password is not logged or returned.
- Dedicated generated login IDs avoid modifying existing business/personal accounts. Each temporary reviewer is restricted by RLS to its own order, listing and report, and is denied listing publication and purchase requests.
- Stock is locked by listing then order on acceptance. The selected quantity and listed price are snapshotted; only accepted quantities are reserved. Completion does not decrement stock again.
- Private Storage policies restrict upload prefixes, PDF content type, size and ownership. Attached files have no update permission or ordinary delete permission. Browser signature validation is useful UX, not trusted malware detection. Downloaded PDFs remain untrusted supplier documents.
- The function validates buyer tokens using Auth getUser. Cron uses a random Vault-held token; only service_role may call the expiry RPC. Cleanup cannot accept arbitrary user IDs; it rechecks reviewer Auth metadata before deletion. RLS denies expired access even if deletion is delayed. Audit actor references become NULL instead of deleting inspection events.
- Service credentials remain inside the Edge runtime, not in Vercel client assets. Unauthorized endpoint requests returned 401; invalid cleanup token returned 403.

## Blast radius
Four application RPC entry points (publish_listing, attach_quality_report, request_purchase, transition_exchange); one Auth insert trigger; one Auth-reference deletion trigger; one account-management Edge endpoint; one scheduled cleanup job. Three business tables plus reviewer assignments and Storage policies are affected. Existing listings/orders are preserved. Existing listings require a PDF before new purchases; the internal exchange table and route names remain for compatibility.

## Verification
- TypeScript type check: passed.
- Production Vite build: passed (existing >500 KB bundle warning).
- Five Node test groups: passed, covering previous domain rules plus fractional quantities and PDF signature/type/size validation.
- Disposable PostgreSQL 18 tests: passed, covering buyer/seller authority, oversized and over-precision requests, multiple partial acceptances, stock balance, no double deduction, pre-accept reviewer denial, unique reviewer assignment, removal of legacy mediator privilege, reviewer row isolation, PDF visibility, exact seven-day expiry, expired read denial and audit preservation after account deletion.
- Browser demo: requested 2.5 t from 24 t, verified INR total 1,050, accepted order and verified 21.5 t remain and Create reviewer account appears.

## Limits
Local tests use minimal Auth/Storage stubs; they do not constitute a full production Auth end-to-end test. The production account-management endpoint was checked for unauthorized rejection. A real buyer-created reviewer and a real seven-day lifecycle were not exercised with customer accounts. Failed inspection blocks completion; cancellation/reinspection is outside this update. The existing 500-row loading limit is unchanged. No payment collection or payment status functionality was added.

- Additional verification: two concurrent 80-tonne acceptances against 100 tonnes yielded exactly one success and 20 tonnes remaining. Hosted scheduled cleanup returned HTTP 200 with zero eligible accounts on successive runs.

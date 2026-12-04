# OKB v458 Phase 1 — Deployment and rollback

## Release boundary

The production reference is `43faa1bf5deca6a17a8db76e9d03b6250c4c02f9` on `Test`, with `OKB_v457_Final_Release_Verified.zip` and the already-applied v457 treasury migration. Phase 1 delivers a permission version and keeps v457 available while it is evaluated. This is a test package. Production deployment requires separate approval after hosted acceptance.

## Local preflight

- Check the v457 ZIP SHA-256 `71AFDF05753CC1973526233DD1E1205894236D3C41EC84D6E22111B3C2472A7E`. Serve the baseline and candidate as separate origins or isolated browser contexts using synthetic actors.
- On a disposable PostgreSQL or local Supabase instance, load the v457 schema and treasury Apply SQL. Verify the treasury revision fixture, the exact grant names and a single normalized permission row per role.
- Apply only `supabase/030_v458_permission_version.sql` inside its transaction. The rollback file is under `supabase/rollback/` and is intentionally outside the forward scripts.
- Verify self-scoped RPC access under the existing JWT contract. The test must observe exactly one private permission channel per account through 20 committed role changes, and a hosted role-edit notification on that same channel after each change. Verify that treasury and Sticky Notes subscriptions still use their existing paths. A hosted sandbox requires approval of the cost and the independent cleanup plan.
- The account-channel variant supersedes the previous test-only v458 schema and frontend. Start on a fresh data-less branch with v457 as the baseline. For any retained v458-only test database, first remove the previous v458 SQL with the rollback file before applying this variant.
- Compare Permissions, Users, ordinary order entry/edit, COD collection, Signed, treasury locking, offline recovery and Egress. Re-run after removal of the RPC to verify fallback. Preserve the financial regression criteria in the v457 acceptance record.

## Sequence for a future approved production deployment

1. Verify the intended test and production refs, current backup and immutable v457 ZIP. Record the current active account and role catalog count without exporting credentials.
2. Apply the additive Permission Version SQL. This step adds a new read RPC, private revisions, revision triggers and scoped Realtime policies. Keep current v457 on the live site during the first checks and verify v457 legacy reads, permission writes and current treasury operations remain compatible.
3. After verifying the additive SQL, publish the approved frontend candidate. Verify the cache-busted `main.v308.js` asset and a restored prior session. Check actual private Broadcast delivery for role and user revisions on the unchanged account topic. Compare browser requests for steady polling and when opening the administrative matrix.
4. If validation succeeds, record a new measurement start with unchanged product billing. Measure the exact REST bodies separately from Supabase Usage. Track reconnect count, denied scopes, trigger warnings and account administration latency. Never infer billing egress directly from compressed browser transfer sizes.

## Return to v457

1. Restore the v457 frontend. The additive SQL is compatible with v457 and can remain during propagation. Verify the browser has loaded the v457 asset and logged-in sessions can refresh normally.
2. After v458 sessions have drained, apply `supabase/rollback/030_v458_permission_version_rollback.sql` if removal is needed. This transaction drops only the new policies, functions, triggers and private revision state. It preserves account grants, role rows, cashier assignments, locks, activity and financial data.
3. Verify the old RLS behavior, each v457 role and the treasury authorization checks. If an old v458 tab remains, its expected missing-RPC response activates the compatible v457 read path. Close and reopen the tab on the restored asset.
4. If the SQL apply fails before commit, keep v457 active and inspect the failure. If hosted Broadcast delivery is unavailable while SQL applies, the permission revision still commits and the client has the v457-interval fallback. Treat that condition as a hosted release blocker until resolved.

## Local verification

Run `node --test tests/permission-version-sql.test.cjs` with `OKB_PGLITE_MODULE` pointing to PGlite 0.3.14 and `OKB_V457_TREASURY_APPLY` to the original v457 Apply SQL. The fixture uses synthetic account IDs and a local transactional stand-in for the Realtime message sender. It checks topic authorization, but managed Supabase deliverability must be verified separately. `node --check js/main.v308.js` checks the candidate asset syntax.

## Independent hosted-branch cleanup approval

- Proposed external runner: an AWS Step Functions Standard workflow independent of the browser, workstation and Codex session. Reserve a unique branch name and a UTC hard deadline in the durable workflow before any create request. Only the approved OKB CRM parent and non-default, non-persistent, data-less branches with that exact run name are eligible. Require matching branch UUID/ref once captured. The exact-name rule covers a crash between creation and saving the response.
- Use a project-scoped Supabase credential for listing development branches and `branching_development_delete` only. Store the credential in the external runner's managed connection, outside source control and test artifacts. A separate creator credential can create, but the cleanup credential cannot merge branches or affect Production.
- The test runner saves evidence incrementally and requests deletion as its last step, including after failures. The independent workflow starts cleanup 30 minutes before the approved deadline even if no completion signal arrives. It retries transient API errors and verifies the exact branch is absent from the parent's list. A retry budget or API outage must raise a failure notification before the hard deadline. A provider outage can still prevent an on-time deletion.
- Before creating any real branch, demonstrate the workflow against a mock API with a stopped test runner, a missing create response, a transient delete failure, and an attempt to select `main`. Check the independent execution is armed in the external provider before a real run. Disarm after confirmed absence and remove temporary credentials/connections when no longer needed.
- Proposed maximum for the next run is three hours. Begin cleanup by 2h30m. Supabase Micro Compute at $0.01344/h gives about $0.04032 for three billed hours, before any usage charges. External runner, connection, logging and secret fees need approval alongside the Supabase cost. This runbook has not provisioned an external runner or created a paid branch.


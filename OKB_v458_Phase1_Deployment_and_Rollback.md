# OKB v458 Phase 1 — Deployment and rollback

## Release boundary

The production reference is `43faa1bf5deca6a17a8db76e9d03b6250c4c02f9` on `Test`, with `OKB_v457_Final_Release_Verified.zip` and the already-applied v457 treasury migration. Phase 1 delivers a permission version and keeps v457 available while it is evaluated. This is a test package. Production deployment requires separate approval after hosted acceptance.

## Local preflight

- Check the v457 ZIP SHA-256 `71AFDF05753CC1973526233DD1E1205894236D3C41EC84D6E22111B3C2472A7E`. Serve the baseline and candidate as separate origins or isolated browser contexts using synthetic actors.
- On a disposable PostgreSQL or local Supabase instance, load the v457 schema and treasury Apply SQL. Verify the treasury revision fixture, the exact grant names and a single normalized permission row per role.
- Apply only `supabase/030_v458_permission_version.sql` inside its transaction. The rollback file is under `supabase/rollback/` and is intentionally outside the forward scripts.
- Verify self-scoped RPC access under the existing JWT contract and role permissions from the authoritative row. Verify the change notification can be received on legitimate private topics and that the existing treasury and sticky subscriptions remain healthy. A hosted sandbox requires separate authorization when it costs money.
- Compare Permissions, Users, ordinary order entry/edit, COD collection, Signed, treasury locking, offline recovery and Egress. Re-run after removal of the RPC to verify fallback. Preserve the financial regression criteria in the v457 acceptance record.

## Sequence for a future approved production deployment

1. Verify the intended test and production refs, current backup and immutable v457 ZIP. Record the current active account and role catalog count without exporting credentials.
2. Apply the additive Permission Version SQL. This step adds a new read RPC, private revisions, revision triggers and scoped Realtime policies. Keep current v457 on the live site during the first checks and verify v457 legacy reads, permission writes and current treasury operations remain compatible.
3. After verifying the additive SQL, publish the approved frontend candidate. Verify the cache-busted `main.v308.js` asset and a restored prior session. Check actual private Broadcast delivery for role and user revisions, plus browser request shape on ordinary polling and the administrative matrix.
4. If validation succeeds, record a new measurement start with unchanged product billing. Measure the exact REST bodies separately from Supabase Usage. Track reconnect count, denied scopes, trigger warnings and account administration latency. Never infer billing egress directly from compressed browser transfer sizes.

## Return to v457

1. Restore the v457 frontend. The additive SQL is compatible with v457 and can remain during propagation. Verify the browser has loaded the v457 asset and logged-in sessions can refresh normally.
2. After v458 sessions have drained, apply `supabase/rollback/030_v458_permission_version_rollback.sql` if removal is needed. This transaction drops only the new policies, functions, triggers and private revision state. It preserves account grants, role rows, cashier assignments, locks, activity and financial data.
3. Verify the old RLS behavior, each v457 role and the treasury authorization checks. If an old v458 tab remains, its expected missing-RPC response activates the compatible v457 read path. Close and reopen the tab on the restored asset.
4. If the SQL apply fails before commit, keep v457 active and inspect the failure. If hosted Broadcast delivery is unavailable while SQL applies, the permission revision still commits and the client has the v457-interval fallback. Treat that condition as a hosted release blocker until resolved.

## Local verification

Run `node --test tests/permission-version-sql.test.cjs` with `OKB_PGLITE_MODULE` pointing to PGlite 0.3.14 and `OKB_V457_TREASURY_APPLY` to the original v457 Apply SQL. The fixture uses synthetic account IDs and a local transactional stand-in for the Realtime message sender. It checks topic authorization, but managed Supabase deliverability must be verified separately. `node --check js/main.v308.js` checks the candidate asset syntax.


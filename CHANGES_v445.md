# OKB v445 — egress / request reduction (read this first)

Files changed vs OKB_v444_Search:
- js/main.v288.js  (copy of main.v287.js + the patch below; v287 is untouched so you can roll back)
- index.html       (points to main.v288.js)
- supabase/029_last_seen_throttle.sql (NEW, run on a test Branch/copy first)

## Changes in main.v288.js
1. ROOT CAUSE FIX — applyLiveUserPayload: a last_seen_at heartbeat UPDATE on public."user" is
   broadcast by Realtime. Before, every heartbeat (a) reset all ranking caches and reloaded
   role permissions for that user and (b) made every Admin/Executive Assistant re-fetch the whole
   user list. Now a heartbeat-only update just refreshes Last Seen in memory. Real changes
   (role, active, branches, permissions, insert, delete) still take the original slow path.
2. Heartbeat: 60s -> 5 min, skipped while the tab is hidden, never more than 1 call/min per tab.
3. Branch sticky note: network fetch every 60s -> every 5 min and only for a visible tab.
   The local minute-by-minute re-render (start/end times) is unchanged.
4. okb_filter_statuses: skip the re-fetch while Realtime is connected and data is < 10 min old.
   Realtime events, saves, reconnect resync always fetch.

## NOT changed (on purpose)
- loadOrders / loadBranchOrders still use select('*'): every one of the 25 non-empty columns is
  read somewhere in the UI, so trimming columns without UI changes would break screens.
  Phase 2 idea: list columns + load notes/payment_image on demand (needs UI work + testing).

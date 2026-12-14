-- 029 — v460 Order status permission (Returned / Cancel)
-- Scope: ONLY the permission condition inside private.okb_guard_order_collection().
--   * Before: any status change on a Signed / Returned / Cancel / collected order = Admin only.
--   * After : Returned / Cancel orders WITHOUT any collection receipt can change status
--             for Admin OR anyone granted btn_order_status_change (role or user).
--             Signed orders and any order with a collection receipt stay Admin-only.
--   * Unchanged: "Use collection to set Signed", branch separation, Daily treasury lock,
--             the whole collection engine, amounts, accounting dates, logs.
-- Safety: aborts if the live function differs from the reviewed version (md5 check),
--         and replaces exactly one text block (asserted).

do $migration$
declare
  fn regprocedure := 'private.okb_guard_order_collection()'::regprocedure;
  src text;
  old_block text := E'      if private.okb_canonical_role(private.okb_current_user_role()) is distinct from \'admin\'\r\n'
                 || E'        then raise exception using errcode=\'42501\',message=\'Admin required to change a closed order\'; end if;';
  new_block text := E'      if private.okb_canonical_role(private.okb_current_user_role()) is distinct from \'admin\'\r\n'
                 || E'        and not (status_changed and old_status in (\'returned\',\'cancel\')\r\n'
                 || E'          and jsonb_array_length(old_history)=0\r\n'
                 || E'          and (private.okb_role_has_feature(\'btn_order_status_change\')\r\n'
                 || E'            or private.okb_has_feature(\'btn_order_status_change\')))\r\n'
                 || E'        then raise exception using errcode=\'42501\',message=\'Admin required to change a closed order\'; end if;';
begin
  select prosrc into src from pg_proc where oid = fn;
  if md5(src) <> '8cecd86d2e0d9e92b96641aebb57dba1' then
    raise exception 'okb_guard_order_collection changed since review (md5 %). Abort.', md5(src);
  end if;
  if (length(src) - length(replace(src, old_block, ''))) / length(old_block) <> 1 then
    raise exception 'Expected exactly one permission block. Abort.';
  end if;
  src := replace(src, old_block, new_block);
  execute format(
    'create or replace function private.okb_guard_order_collection() returns trigger '
    'language plpgsql security definer set search_path to '''' as %L', src);
end
$migration$;

-- Rollback (restores the exact previous block):
-- do $rb$
-- declare fn regprocedure := 'private.okb_guard_order_collection()'::regprocedure; src text;
-- begin
--   select prosrc into src from pg_proc where oid = fn;
--   src := replace(src,
--     E'        and not (status_changed and old_status in (\'returned\',\'cancel\')\r\n'
--  || E'          and jsonb_array_length(old_history)=0\r\n'
--  || E'          and (private.okb_role_has_feature(\'btn_order_status_change\')\r\n'
--  || E'            or private.okb_has_feature(\'btn_order_status_change\')))\r\n', '');
--   if md5(src) <> '8cecd86d2e0d9e92b96641aebb57dba1' then raise exception 'Rollback mismatch'; end if;
--   execute format('create or replace function private.okb_guard_order_collection() returns trigger '
--     'language plpgsql security definer set search_path to '''' as %L', src);
-- end $rb$;

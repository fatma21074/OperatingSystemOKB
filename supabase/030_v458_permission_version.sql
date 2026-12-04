-- Requires the deployed v457 Treasury Apply migration.
begin;
set local lock_timeout = '5s';

create function private.okb_v458_role_key(p_role text) returns text
language sql immutable set search_path = '' as $$
  select private.okb_canonical_role(regexp_replace(btrim(coalesce(p_role,'')), '[[:space:]-]+', '_', 'g'));
$$;

do $$
begin
  if exists (select 1 from public.role_permissions
    group by private.okb_v458_role_key(role) having count(*) > 1) then
    raise exception 'Review duplicate canonical OKB roles before applying v458';
  end if;
end;
$$;

create table private.okb_v458_permission_revisions (
  kind text not null check (kind in ('user','role')),
  subject text not null,
  revision bigint not null default 1,
  primary key (kind,subject)
);
alter table private.okb_v458_permission_revisions enable row level security;
revoke all on private.okb_v458_permission_revisions from public, anon, authenticated;

create function private.okb_v458_bump(p_kind text, p_subject text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.okb_v458_permission_revisions as revisions (kind,subject)
  values (p_kind,p_subject)
  on conflict (kind,subject) do update set revision=revisions.revision+1;
  begin
    if p_kind = 'role' then
      perform realtime.send('{}'::jsonb,'permission_changed','okb:v458:user:'||u.id::text,true)
      from public."user" u
      where u.active is true and private.okb_v458_role_key(u.role)=p_subject;
    else
      perform realtime.send('{}'::jsonb,'permission_changed','okb:v458:user:'||p_subject,true);
    end if;
  exception when others then
    raise warning 'OKB v458 permission notification unavailable (%)', SQLSTATE;
  end;
end;
$$;

create function private.okb_v458_user_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize audience changes with role broadcasts. After the lock, fan-out
  -- sees the latest committed audience under the API's READ COMMITTED isolation.
  if tg_op in ('INSERT','DELETE') or (old.id,old.role,old.active) is distinct from (new.id,new.role,new.active) then
    perform pg_advisory_xact_lock(458,1);
  end if;
  if tg_op='DELETE' then
    perform private.okb_v458_bump('user',old.id::text);
  elsif tg_op='INSERT' then
    perform private.okb_v458_bump('user',new.id::text);
  elsif (old.id,old.role,old.active,old.managed_branches,old.system_permissions)
      is distinct from (new.id,new.role,new.active,new.managed_branches,new.system_permissions) then
    if old.id<>new.id then perform private.okb_v458_bump('user',old.id::text); end if;
    perform private.okb_v458_bump('user',new.id::text);
  end if;
  return null;
end;
$$;

create function private.okb_v458_role_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare before_key text; after_key text;
begin
  if tg_op<>'INSERT' then before_key:=private.okb_v458_role_key(old.role); end if;
  if tg_op<>'DELETE' then after_key:=private.okb_v458_role_key(new.role); end if;
  if tg_op='UPDATE' and before_key=after_key and old.permissions is not distinct from new.permissions then
    return null;
  end if;
  perform pg_advisory_xact_lock(458,1);
  if before_key is not null and before_key is distinct from after_key then
    perform private.okb_v458_bump('role',before_key);
  end if;
  if after_key is not null then perform private.okb_v458_bump('role',after_key); end if;
  return null;
end;
$$;

create function private.okb_v458_cashier_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='DELETE' then
    perform private.okb_v458_bump('user',old.user_id::text);
  elsif tg_op='INSERT' then
    perform private.okb_v458_bump('user',new.user_id::text);
  elsif (old.user_id,old.branch) is distinct from (new.user_id,new.branch) then
    if old.user_id<>new.user_id then perform private.okb_v458_bump('user',old.user_id::text); end if;
    perform private.okb_v458_bump('user',new.user_id::text);
  end if;
  return null;
end;
$$;

create trigger okb_v458_user_revision after insert or delete or update of
  id, role, active, managed_branches, system_permissions on public."user"
  for each row execute function private.okb_v458_user_revision();
create trigger okb_v458_role_revision after insert or delete or update of role,permissions
  on public.role_permissions for each row execute function private.okb_v458_role_revision();
create trigger okb_v458_cashier_revision after insert or update or delete
  on private.okb_treasury_v4_cashiers for each row execute function private.okb_v458_cashier_revision();

-- Keep the self topic available to deliver account deactivation. Notifications
-- contain no data, and the RPC enforces the current active status separately.
create function private.okb_v458_accept_topic(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_topic='okb:v458:user:'||auth.uid()::text;
$$;

create policy okb_v458_permission_broadcast_read on realtime.messages for select
  to authenticated using (extension='broadcast' and private.okb_v458_accept_topic(realtime.topic()));
create policy okb_v458_permission_broadcast_scope on realtime.messages as restrictive for select
  to authenticated using (
    (coalesce(realtime.topic(),'') not like 'okb:v458:%' and coalesce(topic,'') not like 'okb:v458:%')
    or (extension='broadcast' and private.okb_v458_accept_topic(topic)
        and coalesce(realtime.topic(),topic)=topic)
  );
create policy okb_v458_permission_broadcast_server_only on realtime.messages as restrictive for insert
  to authenticated with check (
    coalesce(realtime.topic(),'') not like 'okb:v458:%' and coalesce(topic,'') not like 'okb:v458:%'
  );

create function private.okb_v458_permission_snapshot(p_version text,p_profile_tag text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with subject as (
    select u.id,u.name,u.username,u.role,u.active,u.managed_branches,u.system_permissions,
      private.okb_v458_role_key(u.role) as role_key,
      md5(jsonb_build_array(u.name,u.username)::text) as profile_tag
    from public."user" u where u.id=auth.uid() and u.active is true
  ), scoped as (
    select s.*,
      format('%s-%s-%s',s.id,coalesce(ur.revision,0),coalesce(rr.revision,0)) as version
    from subject s
    left join private.okb_v458_permission_revisions ur on ur.kind='user' and ur.subject=s.id::text
    left join private.okb_v458_permission_revisions rr on rr.kind='role' and rr.subject=s.role_key
  )
  select coalesce((
    select jsonb_build_object('active',true,'version',s.version,'profile_tag',s.profile_tag)
      || case when s.version is distinct from p_version or s.profile_tag is distinct from p_profile_tag
        then jsonb_build_object(
          'profile', jsonb_build_object('id',s.id,'name',s.name,'username',s.username,'role',s.role,
            'active',s.active,'managed_branches',s.managed_branches,'system_permissions',s.system_permissions),
          'treasury_branch',(select c.branch from private.okb_treasury_v4_cashiers c where c.user_id=s.id),
          'role_permissions',coalesce((select r.permissions from public.role_permissions r
            where private.okb_v458_role_key(r.role)=s.role_key order by r.role limit 1),'{}'::jsonb)
        )
        else '{}'::jsonb end
    from scoped s
  ),'{"active":false}'::jsonb);
$$;

create function public.okb_permission_sync(p_version text default null,p_profile_tag text default null)
returns jsonb language sql stable security invoker set search_path = ''
begin atomic
  select private.okb_v458_permission_snapshot(p_version,p_profile_tag);
end;

create function public.okb_permission_role_catalog() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('role',role,'label',permissions->>'__role_label') order by role),'[]'::jsonb)
  from public.role_permissions where permissions->'__custom_role'='true'::jsonb;
$$;

revoke all on function private.okb_v458_role_key(text), private.okb_v458_bump(text,text),
  private.okb_v458_user_revision(),private.okb_v458_role_revision(),private.okb_v458_cashier_revision(),
  private.okb_v458_permission_snapshot(text,text),private.okb_v458_accept_topic(text),
  public.okb_permission_sync(text,text),public.okb_permission_role_catalog() from public,anon,authenticated;
grant execute on function private.okb_v458_permission_snapshot(text,text),private.okb_v458_accept_topic(text),
  public.okb_permission_sync(text,text),public.okb_permission_role_catalog() to authenticated;
notify pgrst, 'reload schema';
commit;

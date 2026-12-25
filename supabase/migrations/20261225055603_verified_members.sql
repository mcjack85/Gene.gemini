-- Only the database owner can designate the first administrator. Never use signup metadata.
create schema if not exists gene_private;
revoke all on schema gene_private from public, anon, authenticated;
grant usage on schema gene_private to authenticated;

create table gene_private.owner_email (
  singleton boolean primary key default true check (singleton),
  email text not null check (email = lower(trim(email)))
);
alter table gene_private.owner_email enable row level security;
revoke all on gene_private.owner_email from public, anon, authenticated;

create table public.gene_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending','approved','suspended')),
  is_admin boolean not null default false,
  registered_at timestamptz not null default now(),
  status_since timestamptz not null default now(),
  constraint active_owner check (not is_admin or status = 'approved')
);
create unique index gene_single_owner on public.gene_members (is_admin) where is_admin;
alter table public.gene_members enable row level security;
revoke all on public.gene_members from public, anon, authenticated;
grant select, update(status) on public.gene_members to authenticated;

-- Only the GoTrue trigger may create a profile, after verification. An address change
-- revokes the existing approval. An ordinary profile can never promote itself.
create function gene_private.sync_verified_member()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  owner boolean;
begin
  if new.email_confirmed_at is null or new.email is null or new.is_anonymous then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null and old.email = new.email then
    return new;
  end if;
  select exists(select 1 from gene_private.owner_email where email = lower(new.email)) into owner;
  insert into public.gene_members(user_id, email, is_admin, status)
  values (new.id, lower(new.email), owner, case when owner then 'approved' else 'pending' end)
  on conflict (user_id) do update
    set email=excluded.email, is_admin=false, status='pending', status_since=now();
  return new;
end;
$$;
revoke all on function gene_private.sync_verified_member() from public, anon, authenticated;
create trigger gene_member_confirmed after insert or update of email, email_confirmed_at on auth.users
  for each row execute function gene_private.sync_verified_member();

create function gene_private.stamp_member_status()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.status is distinct from old.status then new.status_since := now(); end if;
  return new;
end;
$$;
revoke all on function gene_private.stamp_member_status() from public, anon, authenticated;
create trigger gene_member_changed before update of status on public.gene_members
  for each row execute function gene_private.stamp_member_status();

-- Authenticated callers cannot read auth.sessions or auth.users. Evaluate only the
-- current signed JWT and its live session. This also prevents reuse after logout.
create function gene_private.access_level()
returns text language sql stable security definer set search_path = '' as $$
  select case when m.is_admin then 'admin' else m.status end
    from auth.users u
    join auth.sessions s on s.user_id = u.id
    join public.gene_members m on m.user_id = u.id
   where u.id = (select auth.uid())
     and s.id = ((select auth.jwt())->>'session_id')::uuid
     and ((select auth.jwt())->'amr') @> '[{"method":"password"}]'::jsonb
     and (s.not_after is null or s.not_after > now()) and s.created_at >= m.status_since
     and u.email_confirmed_at is not null and lower(u.email) = m.email
     and u.deleted_at is null and not u.is_anonymous
     and (u.banned_until is null or u.banned_until < now());
$$;
revoke all on function gene_private.access_level() from public, anon, authenticated;
grant execute on function gene_private.access_level() to authenticated;

create policy read_members on public.gene_members for select to authenticated
  using ((select gene_private.access_level()) = 'admin'
      or ((select auth.uid()) = user_id and (select gene_private.access_level()) is not null));
create policy manage_members on public.gene_members for update to authenticated
  using (not is_admin and (select gene_private.access_level()) = 'admin')
  with check (not is_admin and status in ('approved','suspended') and (select gene_private.access_level()) = 'admin');

create function public.gene_membership()
returns table(user_id uuid, email text, status text, is_admin boolean)
language sql stable security invoker set search_path = '' as $$
  select m.user_id, m.email, m.status, m.is_admin
  from public.gene_members m where m.user_id = (select auth.uid());
$$;
revoke all on function public.gene_membership() from public, anon, authenticated;
grant execute on function public.gene_membership() to authenticated;

create table if not exists public.consultations (
  id            uuid primary key default gen_random_uuid(),
  consultant_id uuid not null references auth.users(id) on delete cascade,
  client_alias  text not null default '고객',        -- 고객 가명 (실명 저장 지양)
  client_info   text default '',                      -- 성별/연령대 등
  client_note   text default '',                      -- 상담 메모
  gene_states   jsonb not null default '{}'::jsonb,   -- { "APOE": "HOMO", ... }
  mutation_count int not null default 0,              -- 변이 개수(목록 표시용)
  ai_report     text default '',                      -- AI 생성 리포트(마크다운)
  ai_model      text default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists consultations_consultant_created_idx
  on public.consultations (consultant_id, created_at desc);

alter table public.consultations enable row level security;
revoke all on public.consultations from public, anon, authenticated;
grant select, insert, delete on public.consultations to authenticated;
drop policy if exists "own_select" on public.consultations;
drop policy if exists "own_insert" on public.consultations;
drop policy if exists "own_update" on public.consultations;
drop policy if exists "own_delete" on public.consultations;
create policy consultations_member_only on public.consultations for all to authenticated
  using ((select auth.uid()) = consultant_id and (select gene_private.access_level()) in ('admin','approved'))
  with check ((select auth.uid()) = consultant_id and (select gene_private.access_level()) in ('admin','approved'));

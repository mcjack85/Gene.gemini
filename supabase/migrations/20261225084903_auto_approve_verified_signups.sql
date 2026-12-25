-- The existing auth.users trigger runs on signup and email confirmation.
-- Only the first verified address creates an automatically approved membership.
create or replace function gene_private.sync_verified_member()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  owner boolean;
begin
  if new.email_confirmed_at is null or nullif(trim(new.email), '') is null
     or new.is_anonymous is not false or new.deleted_at is not null
     or new.banned_until > now() then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null and old.email = new.email then
    return new;
  end if;

  select exists(select 1 from gene_private.owner_email where email = lower(new.email)) into owner;
  insert into public.gene_members as m (user_id, email, is_admin, status)
  values (new.id, lower(new.email), owner, 'approved')
  on conflict (user_id) do update
    set email = excluded.email,
        is_admin = false,
        status = case when m.status = 'suspended' then 'suspended' else 'pending' end,
        status_since = now()
    where m.email is distinct from excluded.email;
  return new;
end;
$$;
revoke all on function gene_private.sync_verified_member() from public, anon, authenticated;

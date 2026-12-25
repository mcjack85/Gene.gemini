-- Run in the SQL editor after the migrations. All fixtures roll back together.
begin;
do $$
declare
  uid uuid := gen_random_uuid();
  sid uuid := gen_random_uuid();
  address text := 'signup-' || uid || '@example.invalid';
  claims jsonb := jsonb_build_object('sub', uid, 'session_id', sid, 'role', 'authenticated');
begin
  insert into auth.users(id, email, is_anonymous, raw_user_meta_data)
  values (uid, address, false, '{"is_admin":true,"status":"approved"}');
  if exists (select 1 from public.gene_members where user_id = uid) then
    raise exception 'Unverified signup received membership';
  end if;

  update auth.users set email_confirmed_at = clock_timestamp() where id = uid;
  if not exists (select 1 from public.gene_members
                 where user_id = uid and email = address and status = 'approved' and not is_admin) then
    raise exception 'Verification should approve a regular member';
  end if;

  insert into auth.sessions(id, user_id, created_at) values (sid, uid, clock_timestamp());
  perform set_config('request.jwt.claims', (claims || '{"amr":[{"method":"otp"}]}'::jsonb)::text, true);
  if gene_private.access_level() is not null then
    raise exception 'Verification alone granted a login session';
  end if;
  perform set_config('request.jwt.claims', (claims || '{"amr":[{"method":"password"}]}'::jsonb)::text, true);
  if gene_private.access_level() is distinct from 'approved' then
    raise exception 'Verified member could not sign in with a password';
  end if;

  update auth.users set email = 'changed-' || address where id = uid;
  update auth.users set email_confirmed_at = null where id = uid;
  update auth.users set email_confirmed_at = clock_timestamp() where id = uid;
  if gene_private.access_level() is distinct from 'pending' then
    raise exception 'An address change bypassed review';
  end if;

  update public.gene_members set status = 'suspended' where user_id = uid;
  update auth.users set email_confirmed_at = null where id = uid;
  update auth.users set email_confirmed_at = clock_timestamp() where id = uid;
  if gene_private.access_level() is distinct from 'suspended' then
    raise exception 'Reconfirming an address cleared a suspension';
  end if;
  update auth.users set email = address where id = uid;
  if gene_private.access_level() is distinct from 'suspended' then
    raise exception 'An address change cleared a suspension';
  end if;
end;
$$;
select true as verified_signup_checks_passed;
rollback;

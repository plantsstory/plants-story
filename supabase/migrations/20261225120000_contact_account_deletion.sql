-- 12-25: the contact form gets the category 「アカウントの削除（退会）」 (account_deletion). Before, an unknown category was
-- stored as 'general'. The function is the one of 20261127110000_abuse_limits.sql with that one value added; its limits
-- are unchanged. Grants stay (create or replace keeps them).
begin;

create or replace function public.submit_contact_message(p_name text, p_email text, p_category text, p_message text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_recent int;
  v_id bigint;
  v_ip text;
begin
  if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 100 then
    return jsonb_build_object('success', false, 'error', 'Invalid name');
  end if;
  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 255 then
    return jsonb_build_object('success', false, 'error', 'Invalid email');
  end if;
  if p_message is null or length(trim(p_message)) = 0 or length(p_message) > 5000 then
    return jsonb_build_object('success', false, 'error', 'Invalid message');
  end if;
  if p_category is null or p_category not in ('general', 'copyright', 'deletion', 'account_deletion', 'bug', 'shop') then
    p_category := 'general';
  end if;

  -- the caller's address for abuse checks (cleared with the other IP columns after 180 days)
  begin
    v_ip := nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  exception when others then
    v_ip := null;
  end;

  -- Rate limits: 5 an hour per email address, 5 an hour per sender address, 30 an hour for the whole site
  select count(*) into v_recent
    from contact_messages
   where email = p_email and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    return jsonb_build_object('success', false, 'error', 'Rate limited');
  end if;
  if v_ip is not null then
    select count(*) into v_recent
      from contact_messages
     where created_ip = v_ip and created_at > now() - interval '1 hour';
    if v_recent >= 5 then
      return jsonb_build_object('success', false, 'error', 'Rate limited');
    end if;
  end if;
  select count(*) into v_recent
    from contact_messages
   where created_at > now() - interval '1 hour';
  if v_recent >= 30 then
    return jsonb_build_object('success', false, 'error', 'Rate limited');
  end if;

  insert into contact_messages (name, email, category, message, created_ip)
  values (trim(p_name), p_email, p_category, trim(p_message), v_ip)
  returning id into v_id;

  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

commit;
notify pgrst, 'reload schema';

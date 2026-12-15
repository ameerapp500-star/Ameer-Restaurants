do $migration$
declare
  v_definition text;
  v_updated text;
  v_signature text := 'public.submit_restaurant_order(p_restaurant_slug text, p_customer_name text, p_customer_phone text, p_delivery_address text, p_notes text, p_items jsonb, p_idempotency_key uuid, p_ip_hash text)';
  v_new_signature text := 'public.submit_restaurant_order(p_restaurant_slug text, p_customer_name text, p_customer_phone text, p_delivery_address text, p_notes text, p_items jsonb, p_idempotency_key uuid, p_ip_hash text, p_preview_owner_user_id uuid)';
  v_old_condition text := 'where slug = p_restaurant_slug and status = ''published''';
  v_new_condition text := 'where slug = p_restaurant_slug and (status = ''published'' or (status = ''draft'' and p_preview_owner_user_id is not null and owner_user_id = p_preview_owner_user_id))';
begin
  v_definition := pg_get_functiondef('public.submit_restaurant_order(text,text,text,text,text,jsonb,uuid,text)'::regprocedure);
  if position(v_signature in v_definition) = 0 then
    raise exception 'Could not locate the expected submit_restaurant_order signature; migration stopped.';
  end if;
  if position(v_old_condition in v_definition) = 0 then
    raise exception 'Could not locate the published-only restaurant check; migration stopped.';
  end if;
  v_updated := replace(v_definition, v_signature, v_new_signature);
  v_updated := replace(v_updated, v_old_condition, v_new_condition);
  execute v_updated;
end
$migration$;

revoke all on function public.submit_restaurant_order(text,text,text,text,text,jsonb,uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.submit_restaurant_order(text,text,text,text,text,jsonb,uuid,text,uuid) to service_role;

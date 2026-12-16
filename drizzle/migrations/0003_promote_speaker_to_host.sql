CREATE OR REPLACE FUNCTION public.promote_self_to_host(p_event_id uuid, p_session_token text, p_password text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions' AS $$
DECLARE v_participant_id uuid; v_hash text;
BEGIN
  v_participant_id := public.verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN RAISE EXCEPTION 'Invalid session'; END IF;
  SELECT host_password_hash INTO v_hash FROM public.events WHERE id = p_event_id AND is_active = true FOR UPDATE;
  IF v_hash IS NULL THEN RAISE EXCEPTION 'Event not found or inactive'; END IF;
  IF p_password IS NULL OR length(p_password) = 0 OR v_hash IS DISTINCT FROM extensions.crypt(p_password, v_hash) THEN
    RAISE EXCEPTION 'Invalid host password';
  END IF;
  UPDATE public.participants SET role = 'host' WHERE id = v_participant_id AND event_id = p_event_id;
  PERFORM realtime.send(jsonb_build_object('source', 'participants'), 'changed', 'event:' || p_event_id::text, true);
END; $$;
REVOKE ALL ON FUNCTION public.promote_self_to_host(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.promote_self_to_host(uuid,text,text) TO anon, authenticated, service_role;
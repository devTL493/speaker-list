CREATE OR REPLACE FUNCTION public.delete_archive_entry(p_event_id uuid, p_session_token text, p_entry_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_event_id uuid;
BEGIN
  SELECT id INTO v_event_id FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can delete archive entries';
  END IF;

  DELETE FROM speaker_archive WHERE id = p_entry_id AND event_id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Archive entry not found';
  END IF;

  -- Speech counts changed, so quota order may change too.
  PERFORM reorder_queue_internal(p_event_id);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.delete_archive_entry(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_archive_entry(uuid, text, uuid) TO anon, authenticated, service_role;
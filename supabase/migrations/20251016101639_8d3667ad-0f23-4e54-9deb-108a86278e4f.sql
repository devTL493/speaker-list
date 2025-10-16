-- Create secure event deletion function
CREATE OR REPLACE FUNCTION public.delete_event_secure(
  p_event_id uuid,
  p_session_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can delete events';
  END IF;
  
  -- Delete the event (cascade will handle all related records)
  DELETE FROM events WHERE id = p_event_id;
END;
$$;
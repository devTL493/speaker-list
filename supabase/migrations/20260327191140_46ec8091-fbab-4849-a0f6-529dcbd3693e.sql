
-- Enable full replica identity on speaking_requests for realtime DELETE payloads
ALTER TABLE public.speaking_requests REPLICA IDENTITY FULL;

-- Create remove_self_from_queue RPC
CREATE OR REPLACE FUNCTION public.remove_self_from_queue(
  p_event_id uuid,
  p_session_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_participant_id uuid;
BEGIN
  -- Verify session and get participant ID
  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  -- Delete only this participant's own queue entry
  DELETE FROM queue_entries
  WHERE event_id = p_event_id
    AND participant_id = v_participant_id;

  -- Renumber remaining positions sequentially
  WITH numbered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY position) AS new_pos
    FROM queue_entries
    WHERE event_id = p_event_id
  )
  UPDATE queue_entries qe
  SET position = numbered.new_pos
  FROM numbered
  WHERE qe.id = numbered.id;
END;
$function$;

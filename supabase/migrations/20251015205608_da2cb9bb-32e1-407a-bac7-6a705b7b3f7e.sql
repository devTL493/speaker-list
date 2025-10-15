-- Create secure function to delete participants from lobby
-- Only hosts can delete, and only participants not currently in the queue
CREATE OR REPLACE FUNCTION public.delete_participant(
  p_participant_id uuid,
  p_host_participant_id uuid,
  p_event_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host(p_host_participant_id, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can delete participants';
  END IF;
  
  -- Check if participant is in the queue
  IF EXISTS (
    SELECT 1 FROM queue_entries 
    WHERE participant_id = p_participant_id AND event_id = p_event_id
  ) THEN
    RAISE EXCEPTION 'Cannot delete participant currently in queue';
  END IF;
  
  -- Delete the participant (cascade will handle related records)
  DELETE FROM participants 
  WHERE id = p_participant_id AND event_id = p_event_id;
END;
$$;
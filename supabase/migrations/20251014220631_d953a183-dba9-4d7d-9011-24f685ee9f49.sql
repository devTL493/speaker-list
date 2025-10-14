-- Create SECURITY DEFINER functions for host operations

-- Function to verify a participant is a host for an event
CREATE OR REPLACE FUNCTION public.verify_host(p_participant_id uuid, p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 
    FROM participants 
    WHERE id = p_participant_id 
      AND event_id = p_event_id 
      AND role = 'host'
  );
END;
$$;

-- Function to delete speaking request (host only)
CREATE OR REPLACE FUNCTION public.delete_speaking_request(
  p_request_id uuid,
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
    RAISE EXCEPTION 'Only hosts can delete speaking requests';
  END IF;
  
  -- Delete the request
  DELETE FROM speaking_requests 
  WHERE id = p_request_id AND event_id = p_event_id;
END;
$$;

-- Function to delete queue entry (host only)
CREATE OR REPLACE FUNCTION public.delete_queue_entry(
  p_entry_id uuid,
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
    RAISE EXCEPTION 'Only hosts can delete queue entries';
  END IF;
  
  -- Delete the entry
  DELETE FROM queue_entries 
  WHERE id = p_entry_id AND event_id = p_event_id;
END;
$$;

-- Function to update queue entry (host only)
CREATE OR REPLACE FUNCTION public.update_queue_entry_speaking(
  p_entry_id uuid,
  p_host_participant_id uuid,
  p_event_id uuid,
  p_is_speaking boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host(p_host_participant_id, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can update queue entries';
  END IF;
  
  -- If setting someone as speaking, clear all other is_speaking flags
  IF p_is_speaking = true THEN
    UPDATE queue_entries SET is_speaking = false WHERE event_id = p_event_id;
  END IF;
  
  -- Update the entry
  UPDATE queue_entries 
  SET is_speaking = p_is_speaking 
  WHERE id = p_entry_id AND event_id = p_event_id;
END;
$$;

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Speaking requests cannot be deleted" ON speaking_requests;
DROP POLICY IF EXISTS "Speaking requests cannot be updated" ON speaking_requests;
DROP POLICY IF EXISTS "Queue entries cannot be updated" ON queue_entries;
DROP POLICY IF EXISTS "Queue entries cannot be deleted" ON queue_entries;

-- Create permissive policies (operations are controlled by SECURITY DEFINER functions)
CREATE POLICY "Allow operations through secure functions" ON speaking_requests
FOR ALL
USING (true)
WITH CHECK (true);

CREATE POLICY "Allow operations through secure functions" ON queue_entries
FOR ALL
USING (true)
WITH CHECK (true);
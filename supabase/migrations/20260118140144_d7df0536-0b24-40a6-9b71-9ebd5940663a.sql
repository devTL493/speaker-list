-- =====================================================
-- Fix 1: Add authorization to reorder_queue function
-- =====================================================

-- Drop existing function
DROP FUNCTION IF EXISTS public.reorder_queue(uuid);

-- Recreate with session token authorization
CREATE OR REPLACE FUNCTION public.reorder_queue(
  p_event_id uuid,
  p_session_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_speaking_mode text;
  v_flinta_count integer;
  v_male_count integer;
  v_total_in_queue integer;
  v_participant_id uuid;
BEGIN
  -- Verify the caller is a host for this event
  IF NOT verify_host_by_token(p_event_id, p_session_token) THEN
    RAISE EXCEPTION 'Only hosts can reorder the queue';
  END IF;

  -- Get the speaking mode for this event
  SELECT speaking_mode INTO v_speaking_mode FROM events WHERE id = p_event_id;
  
  IF v_speaking_mode IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;
  
  -- If not doppel mode, just renumber positions sequentially
  IF v_speaking_mode != 'doppel' THEN
    WITH numbered AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY position) as new_pos
      FROM queue_entries
      WHERE event_id = p_event_id
    )
    UPDATE queue_entries qe
    SET position = numbered.new_pos
    FROM numbered
    WHERE qe.id = numbered.id;
    RETURN;
  END IF;
  
  -- For doppel mode: implement alternating gender quota
  -- Count speakers by gender in archive (already spoke)
  SELECT COUNT(*) INTO v_flinta_count
  FROM speaker_archive sa
  JOIN participants p ON sa.participant_id = p.id
  WHERE sa.event_id = p_event_id AND p.gender = 'flinta';
  
  SELECT COUNT(*) INTO v_male_count
  FROM speaker_archive sa
  JOIN participants p ON sa.participant_id = p.id
  WHERE sa.event_id = p_event_id AND p.gender = 'male';
  
  -- Reorder queue with doppel mode algorithm
  -- Priority: alternate genders, FLINTA first if equal, then by original position
  WITH queue_with_gender AS (
    SELECT 
      qe.id,
      qe.position as original_position,
      p.gender,
      CASE WHEN p.gender = 'flinta' THEN 1 ELSE 2 END as gender_priority
    FROM queue_entries qe
    JOIN participants p ON qe.participant_id = p.id
    WHERE qe.event_id = p_event_id
  ),
  alternated AS (
    SELECT 
      id,
      ROW_NUMBER() OVER (
        ORDER BY 
          -- Alternate by counting how many of each gender are already ahead
          CASE 
            WHEN gender = 'flinta' THEN 
              (SELECT COUNT(*) FROM queue_with_gender q2 
               WHERE q2.gender = 'flinta' AND q2.original_position < queue_with_gender.original_position) * 2
            ELSE 
              (SELECT COUNT(*) FROM queue_with_gender q2 
               WHERE q2.gender = 'male' AND q2.original_position < queue_with_gender.original_position) * 2 + 1
          END,
          gender_priority,
          original_position
      ) as new_position
    FROM queue_with_gender
  )
  UPDATE queue_entries qe
  SET position = alternated.new_position
  FROM alternated
  WHERE qe.id = alternated.id;
END;
$$;

-- =====================================================
-- Fix 2: Secure participant notes with proper access control
-- =====================================================

-- Create function to get notes (requires session token)
CREATE OR REPLACE FUNCTION public.get_my_notes(
  p_event_id uuid,
  p_session_token text
)
RETURNS TABLE(id uuid, content text, updated_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant_id uuid;
BEGIN
  -- Verify session and get participant ID
  v_participant_id := verify_session_token(p_event_id, p_session_token);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;
  
  RETURN QUERY
  SELECT pn.id, pn.content, pn.updated_at
  FROM participant_notes pn
  WHERE pn.participant_id = v_participant_id
    AND pn.event_id = p_event_id;
END;
$$;

-- Create function to save notes (requires session token)
CREATE OR REPLACE FUNCTION public.save_my_notes(
  p_event_id uuid,
  p_session_token text,
  p_content text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant_id uuid;
BEGIN
  -- Verify session and get participant ID
  v_participant_id := verify_session_token(p_event_id, p_session_token);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;
  
  -- Upsert notes
  INSERT INTO participant_notes (participant_id, event_id, content, updated_at)
  VALUES (v_participant_id, p_event_id, p_content, now())
  ON CONFLICT (participant_id, event_id)
  DO UPDATE SET content = p_content, updated_at = now();
END;
$$;

-- Tighten RLS policy on participant_notes to block direct access
DROP POLICY IF EXISTS "Anyone can manage participant notes" ON participant_notes;
DROP POLICY IF EXISTS "Notes via functions only" ON participant_notes;

-- Block all direct access - notes can only be accessed via SECURITY DEFINER functions
CREATE POLICY "Notes via functions only" ON participant_notes
FOR ALL USING (false) WITH CHECK (false);
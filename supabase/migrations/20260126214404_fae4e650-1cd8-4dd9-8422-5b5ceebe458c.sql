-- =====================================================
-- Comprehensive Bug Fix Migration
-- Fixes: search_path for pgcrypto, parameter order, events_public view
-- =====================================================

-- =====================================================
-- Fix 1: Update events_public view to include all timer columns
-- =====================================================
DROP VIEW IF EXISTS public.events_public;
CREATE VIEW public.events_public AS
SELECT 
  id,
  title,
  description,
  speaking_mode,
  is_active,
  timer_enabled,
  total_debate_time_minutes,
  speaker_time_seconds,
  warning_threshold_seconds,
  debate_started_at,
  actual_debate_start_time,
  debate_paused,
  debate_pause_time,
  debate_accumulated_pause,
  created_at
FROM events;

-- =====================================================
-- Fix 2: Update search_path to include extensions for pgcrypto functions
-- =====================================================

-- Fix create_event_secure
CREATE OR REPLACE FUNCTION public.create_event_secure(
  p_title text, 
  p_description text, 
  p_host_password text, 
  p_speaking_mode speaking_mode DEFAULT 'normal'::speaking_mode
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_event_id uuid;
BEGIN
  -- Validate inputs
  IF p_title IS NULL OR trim(p_title) = '' THEN
    RAISE EXCEPTION 'Title is required';
  END IF;
  
  IF p_host_password IS NULL OR length(p_host_password) < 4 THEN
    RAISE EXCEPTION 'Password must be at least 4 characters';
  END IF;

  -- Create event with hashed password using cost factor 10
  INSERT INTO events (title, description, host_password_hash, speaking_mode)
  VALUES (
    trim(p_title),
    trim(p_description),
    crypt(p_host_password, gen_salt('bf', 10)),
    p_speaking_mode
  )
  RETURNING id INTO v_event_id;
  
  RETURN v_event_id;
END;
$function$;

-- Fix join_event_as_host
CREATE OR REPLACE FUNCTION public.join_event_as_host(
  p_event_id uuid, 
  p_name text, 
  p_gender gender_type, 
  p_password text, 
  p_passphrase text DEFAULT NULL::text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_event_exists boolean;
  v_password_valid boolean;
  v_participant_id uuid;
  v_session_token text;
  v_sanitized_name text;
BEGIN
  -- Check event exists
  SELECT EXISTS(SELECT 1 FROM events WHERE id = p_event_id AND is_active = true)
  INTO v_event_exists;
  
  IF NOT v_event_exists THEN
    RAISE EXCEPTION 'Event not found or inactive';
  END IF;
  
  -- Verify password
  SELECT host_password_hash = crypt(p_password, host_password_hash)
  INTO v_password_valid
  FROM events
  WHERE id = p_event_id;
  
  IF NOT v_password_valid THEN
    RAISE EXCEPTION 'Invalid password';
  END IF;
  
  -- Sanitize name (remove dangerous characters)
  v_sanitized_name := trim(regexp_replace(p_name, '[\<\>\"'';\\&]', '', 'g'));
  
  IF v_sanitized_name = '' THEN
    RAISE EXCEPTION 'Name is required';
  END IF;
  
  -- Create participant with optional passphrase hash using cost factor 10
  INSERT INTO participants (event_id, name, gender, role, passphrase_hash)
  VALUES (
    p_event_id,
    v_sanitized_name,
    p_gender,
    'host',
    CASE 
      WHEN p_passphrase IS NOT NULL AND length(trim(p_passphrase)) >= 4 
      THEN crypt(p_passphrase, gen_salt('bf', 10))
      ELSE NULL 
    END
  )
  RETURNING id INTO v_participant_id;
  
  -- Create session token
  INSERT INTO participant_sessions (event_id, participant_id)
  VALUES (p_event_id, v_participant_id)
  RETURNING token INTO v_session_token;
  
  RETURN json_build_object(
    'participant_id', v_participant_id,
    'session_token', v_session_token,
    'role', 'host'
  );
END;
$function$;

-- Fix join_event_as_speaker
CREATE OR REPLACE FUNCTION public.join_event_as_speaker(
  p_event_id uuid, 
  p_name text, 
  p_gender gender_type, 
  p_passphrase text DEFAULT NULL::text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_event_exists boolean;
  v_participant_id uuid;
  v_session_token text;
  v_sanitized_name text;
BEGIN
  -- Check event exists
  SELECT EXISTS(SELECT 1 FROM events WHERE id = p_event_id AND is_active = true)
  INTO v_event_exists;
  
  IF NOT v_event_exists THEN
    RAISE EXCEPTION 'Event not found or inactive';
  END IF;
  
  -- Sanitize name (remove dangerous characters)
  v_sanitized_name := trim(regexp_replace(p_name, '[\<\>\"'';\\&]', '', 'g'));
  
  IF v_sanitized_name = '' THEN
    RAISE EXCEPTION 'Name is required';
  END IF;
  
  -- Create participant with optional passphrase hash using cost factor 10
  INSERT INTO participants (event_id, name, gender, role, passphrase_hash)
  VALUES (
    p_event_id,
    v_sanitized_name,
    p_gender,
    'speaker',
    CASE 
      WHEN p_passphrase IS NOT NULL AND length(trim(p_passphrase)) >= 4 
      THEN crypt(p_passphrase, gen_salt('bf', 10))
      ELSE NULL 
    END
  )
  RETURNING id INTO v_participant_id;
  
  -- Create session token
  INSERT INTO participant_sessions (event_id, participant_id)
  VALUES (p_event_id, v_participant_id)
  RETURNING token INTO v_session_token;
  
  RETURN json_build_object(
    'participant_id', v_participant_id,
    'session_token', v_session_token,
    'role', 'speaker'
  );
END;
$function$;

-- Fix authenticate_participant
CREATE OR REPLACE FUNCTION public.authenticate_participant(
  p_event_id uuid, 
  p_name text, 
  p_passphrase text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_participant record;
  v_session_token text;
  v_sanitized_name text;
BEGIN
  -- Sanitize name
  v_sanitized_name := trim(regexp_replace(p_name, '[\<\>\"'';\\&]', '', 'g'));
  
  -- Find participant by name and verify passphrase
  SELECT id, role, passphrase_hash
  INTO v_participant
  FROM participants
  WHERE event_id = p_event_id
    AND lower(name) = lower(v_sanitized_name)
    AND passphrase_hash IS NOT NULL
    AND passphrase_hash = crypt(p_passphrase, passphrase_hash);
  
  IF v_participant.id IS NULL THEN
    RAISE EXCEPTION 'Invalid name or passphrase';
  END IF;
  
  -- Delete old sessions for this participant
  DELETE FROM participant_sessions
  WHERE participant_id = v_participant.id;
  
  -- Create new session token
  INSERT INTO participant_sessions (event_id, participant_id)
  VALUES (p_event_id, v_participant.id)
  RETURNING token INTO v_session_token;
  
  RETURN json_build_object(
    'participant_id', v_participant.id,
    'session_token', v_session_token,
    'role', v_participant.role
  );
END;
$function$;

-- =====================================================
-- Fix 3: Correct parameter order in get_my_notes
-- =====================================================
CREATE OR REPLACE FUNCTION public.get_my_notes(
  p_event_id uuid, 
  p_session_token text
)
RETURNS TABLE(id uuid, content text, updated_at timestamp with time zone)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_participant_id uuid;
BEGIN
  -- Verify session and get participant ID (correct parameter order: token, event_id)
  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;
  
  RETURN QUERY
  SELECT pn.id, pn.content, pn.updated_at
  FROM participant_notes pn
  WHERE pn.participant_id = v_participant_id
    AND pn.event_id = p_event_id;
END;
$function$;

-- =====================================================
-- Fix 4: Correct parameter order in save_my_notes
-- =====================================================
CREATE OR REPLACE FUNCTION public.save_my_notes(
  p_event_id uuid, 
  p_session_token text, 
  p_content text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_participant_id uuid;
BEGIN
  -- Verify session and get participant ID (correct parameter order: token, event_id)
  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;
  
  -- Upsert notes
  INSERT INTO participant_notes (participant_id, event_id, content, updated_at)
  VALUES (v_participant_id, p_event_id, p_content, now())
  ON CONFLICT (participant_id, event_id)
  DO UPDATE SET content = p_content, updated_at = now();
END;
$function$;

-- =====================================================
-- Fix 5: Correct parameter order in reorder_queue
-- =====================================================
CREATE OR REPLACE FUNCTION public.reorder_queue(
  p_event_id uuid, 
  p_session_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_speaking_mode text;
  v_flinta_count integer;
  v_male_count integer;
  v_total_in_queue integer;
  v_participant_id uuid;
BEGIN
  -- Verify the caller is a host for this event (correct parameter order: token, event_id)
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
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
$function$;

-- =====================================================
-- Fix 6: Create start_debate_timer RPC for secure atomic update
-- =====================================================
CREATE OR REPLACE FUNCTION public.start_debate_timer(
  p_event_id uuid,
  p_session_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can start the debate timer';
  END IF;
  
  -- Atomically set actual_debate_start_time only if it's NULL
  UPDATE events
  SET actual_debate_start_time = now()
  WHERE id = p_event_id
    AND actual_debate_start_time IS NULL;
END;
$function$;

-- Notify PostgREST to reload schema
NOTIFY pgrst, 'reload schema';
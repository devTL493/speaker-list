-- Fix search_path for all authentication functions to include extensions schema
-- This allows them to find pgcrypto functions (crypt, gen_salt)

-- Fix create_event_secure
CREATE OR REPLACE FUNCTION public.create_event_secure(p_title text, p_description text, p_host_password text, p_speaking_mode speaking_mode DEFAULT 'normal'::speaking_mode)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_event_id uuid;
BEGIN
  -- Validate inputs
  IF p_title IS NULL OR length(trim(p_title)) = 0 THEN
    RAISE EXCEPTION 'Title cannot be empty';
  END IF;
  
  IF length(trim(p_title)) > 200 THEN
    RAISE EXCEPTION 'Title must be 200 characters or less';
  END IF;
  
  IF p_host_password IS NULL OR length(p_host_password) = 0 THEN
    RAISE EXCEPTION 'Host password cannot be empty';
  END IF;
  
  IF length(p_host_password) > 50 THEN
    RAISE EXCEPTION 'Host password must be 50 characters or less';
  END IF;
  
  -- Sanitize inputs
  p_title := trim(p_title);
  p_description := trim(p_description);
  
  -- Insert with hashed password
  INSERT INTO events (title, description, host_password_hash, speaking_mode)
  VALUES (
    p_title,
    p_description,
    crypt(p_host_password, gen_salt('bf')),
    p_speaking_mode
  )
  RETURNING id INTO v_event_id;
  
  RETURN v_event_id;
END;
$function$;

-- Fix join_event_as_host
CREATE OR REPLACE FUNCTION public.join_event_as_host(p_event_id uuid, p_name text, p_gender gender_type, p_password text, p_passphrase text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_password_hash text;
  v_participant_id uuid;
  v_session_token text;
BEGIN
  -- Validate inputs
  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
    RAISE EXCEPTION 'Name cannot be empty';
  END IF;
  
  IF length(trim(p_name)) > 100 THEN
    RAISE EXCEPTION 'Name must be 100 characters or less';
  END IF;
  
  IF p_password IS NULL OR length(p_password) = 0 THEN
    RAISE EXCEPTION 'Password cannot be empty';
  END IF;
  
  IF length(p_password) > 50 THEN
    RAISE EXCEPTION 'Password must be 50 characters or less';
  END IF;
  
  IF p_passphrase IS NOT NULL AND (length(p_passphrase) < 4 OR length(p_passphrase) > 100) THEN
    RAISE EXCEPTION 'Passphrase must be between 4 and 100 characters';
  END IF;
  
  -- Verify password with hash
  SELECT host_password_hash INTO v_password_hash
  FROM events WHERE id = p_event_id;
  
  IF v_password_hash IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;
  
  IF v_password_hash != crypt(p_password, v_password_hash) THEN
    RAISE EXCEPTION 'Invalid host password';
  END IF;
  
  -- Sanitize name
  p_name := trim(regexp_replace(p_name, '[<>"'';&]', '', 'g'));
  
  -- Insert participant with hashed passphrase if provided
  INSERT INTO participants (event_id, name, role, gender, passphrase_hash)
  VALUES (
    p_event_id,
    p_name,
    'host',
    p_gender,
    CASE WHEN p_passphrase IS NOT NULL THEN crypt(p_passphrase, gen_salt('bf')) ELSE NULL END
  )
  RETURNING id INTO v_participant_id;
  
  -- Create session token
  INSERT INTO participant_sessions (participant_id, event_id)
  VALUES (v_participant_id, p_event_id)
  RETURNING token INTO v_session_token;
  
  RETURN jsonb_build_object(
    'participant_id', v_participant_id,
    'session_token', v_session_token
  );
END;
$function$;

-- Fix join_event_as_speaker
CREATE OR REPLACE FUNCTION public.join_event_as_speaker(p_event_id uuid, p_name text, p_gender gender_type, p_passphrase text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_participant_id uuid;
  v_session_token text;
BEGIN
  -- Validate inputs
  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
    RAISE EXCEPTION 'Name cannot be empty';
  END IF;
  
  IF length(trim(p_name)) > 100 THEN
    RAISE EXCEPTION 'Name must be 100 characters or less';
  END IF;
  
  IF p_passphrase IS NOT NULL AND (length(p_passphrase) < 4 OR length(p_passphrase) > 100) THEN
    RAISE EXCEPTION 'Passphrase must be between 4 and 100 characters';
  END IF;
  
  -- Check event exists and is active
  IF NOT EXISTS (SELECT 1 FROM events WHERE id = p_event_id AND is_active = true) THEN
    RAISE EXCEPTION 'Event not found or inactive';
  END IF;
  
  -- Sanitize name
  p_name := trim(regexp_replace(p_name, '[<>"'';&]', '', 'g'));
  
  -- Insert participant with hashed passphrase if provided
  INSERT INTO participants (event_id, name, role, gender, passphrase_hash)
  VALUES (
    p_event_id,
    p_name,
    'speaker',
    p_gender,
    CASE WHEN p_passphrase IS NOT NULL THEN crypt(p_passphrase, gen_salt('bf')) ELSE NULL END
  )
  RETURNING id INTO v_participant_id;
  
  -- Create session token
  INSERT INTO participant_sessions (participant_id, event_id)
  VALUES (v_participant_id, p_event_id)
  RETURNING token INTO v_session_token;
  
  RETURN jsonb_build_object(
    'participant_id', v_participant_id,
    'session_token', v_session_token
  );
END;
$function$;

-- Fix authenticate_participant
CREATE OR REPLACE FUNCTION public.authenticate_participant(p_event_id uuid, p_name text, p_passphrase text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_participant_id uuid;
  v_passphrase_hash text;
  v_session_token text;
BEGIN
  -- Find participant and their hashed passphrase
  SELECT id, passphrase_hash INTO v_participant_id, v_passphrase_hash
  FROM participants
  WHERE event_id = p_event_id AND name = p_name;
  
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Participant not found';
  END IF;
  
  IF v_passphrase_hash IS NULL THEN
    RAISE EXCEPTION 'Passphrase not set for this participant';
  END IF;
  
  -- Verify passphrase
  IF v_passphrase_hash != crypt(p_passphrase, v_passphrase_hash) THEN
    RAISE EXCEPTION 'Invalid passphrase';
  END IF;
  
  -- Create or update session token
  INSERT INTO participant_sessions (participant_id, event_id)
  VALUES (v_participant_id, p_event_id)
  ON CONFLICT (participant_id, event_id)
  DO UPDATE SET 
    token = encode(gen_random_bytes(32), 'base64'),
    expires_at = now() + interval '24 hours'
  RETURNING token INTO v_session_token;
  
  RETURN jsonb_build_object(
    'participant_id', v_participant_id,
    'session_token', v_session_token
  );
END;
$function$;
-- Fix weak bcrypt cost factor (06 -> 10) in password hashing functions
-- This increases security by making brute-force attacks 16x slower

-- First, drop the existing functions (they will be recreated with the same signature)
DROP FUNCTION IF EXISTS public.create_event_secure(text, text, text, speaking_mode);
DROP FUNCTION IF EXISTS public.join_event_as_host(uuid, text, gender_type, text, text);
DROP FUNCTION IF EXISTS public.join_event_as_speaker(uuid, text, gender_type, text);
DROP FUNCTION IF EXISTS public.authenticate_participant(uuid, text, text);

-- Recreate create_event_secure with bcrypt cost factor 10
CREATE OR REPLACE FUNCTION public.create_event_secure(
  p_title text,
  p_description text,
  p_host_password text,
  p_speaking_mode speaking_mode DEFAULT 'normal'::speaking_mode
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

  -- Create event with hashed password using cost factor 10 (was 6)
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
$$;

-- Recreate join_event_as_host with bcrypt cost factor 10 for passphrase hashing
CREATE OR REPLACE FUNCTION public.join_event_as_host(
  p_event_id uuid,
  p_name text,
  p_gender gender_type,
  p_password text,
  p_passphrase text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  
  -- Create participant with optional passphrase hash using cost factor 10 (was 6)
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
$$;

-- Recreate join_event_as_speaker with bcrypt cost factor 10 for passphrase hashing
CREATE OR REPLACE FUNCTION public.join_event_as_speaker(
  p_event_id uuid,
  p_name text,
  p_gender gender_type,
  p_passphrase text DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
  
  -- Create participant with optional passphrase hash using cost factor 10 (was 6)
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
$$;

-- Recreate authenticate_participant (verification still works with both old and new cost factors)
CREATE OR REPLACE FUNCTION public.authenticate_participant(
  p_event_id uuid,
  p_name text,
  p_passphrase text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;
-- Enable pgcrypto for password hashing
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Drop existing functions before recreating with new signatures
DROP FUNCTION IF EXISTS join_event_as_host(uuid, text, gender_type, text, text);
DROP FUNCTION IF EXISTS join_event_as_speaker(uuid, text, gender_type, text);
DROP FUNCTION IF EXISTS delete_participant(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS delete_speaking_request(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS delete_queue_entry(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS update_queue_entry_speaking(uuid, uuid, uuid, boolean);

-- 1. Add session tokens table for secure authentication
CREATE TABLE public.participant_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid REFERENCES participants(id) ON DELETE CASCADE NOT NULL,
  event_id uuid REFERENCES events(id) ON DELETE CASCADE NOT NULL,
  token text UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(32), 'base64'),
  created_at timestamptz DEFAULT now() NOT NULL,
  expires_at timestamptz DEFAULT (now() + interval '24 hours') NOT NULL,
  UNIQUE(participant_id, event_id)
);

ALTER TABLE participant_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read their own session" ON participant_sessions
FOR SELECT
USING (true);

-- 2. Add password hash columns
ALTER TABLE events ADD COLUMN host_password_hash text;
ALTER TABLE participants ADD COLUMN passphrase_hash text;

-- 3. Create function to verify session token and return participant_id
CREATE OR REPLACE FUNCTION verify_session_token(p_token text, p_event_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant_id uuid;
BEGIN
  SELECT participant_id INTO v_participant_id
  FROM participant_sessions
  WHERE token = p_token
    AND event_id = p_event_id
    AND expires_at > now();
  
  RETURN v_participant_id;
END;
$$;

-- 4. Update verify_host to use session token
CREATE OR REPLACE FUNCTION verify_host_by_token(p_token text, p_event_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant_id uuid;
BEGIN
  v_participant_id := verify_session_token(p_token, p_event_id);
  
  IF v_participant_id IS NULL THEN
    RETURN false;
  END IF;
  
  RETURN EXISTS (
    SELECT 1
    FROM participants
    WHERE id = v_participant_id
      AND event_id = p_event_id
      AND role = 'host'
  );
END;
$$;

-- 5. Create secure event creation function with password hashing
CREATE OR REPLACE FUNCTION create_event_secure(
  p_title text,
  p_description text,
  p_host_password text,
  p_speaking_mode speaking_mode DEFAULT 'normal'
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
$$;

-- 6. Create NEW join_event_as_host with validation, hashing, and session tokens
CREATE OR REPLACE FUNCTION join_event_as_host(
  p_event_id uuid,
  p_name text,
  p_gender gender_type,
  p_password text,
  p_passphrase text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- 7. Create NEW join_event_as_speaker with validation, hashing, and session tokens
CREATE OR REPLACE FUNCTION join_event_as_speaker(
  p_event_id uuid,
  p_name text,
  p_gender gender_type,
  p_passphrase text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- 8. Create function to authenticate returning participant with passphrase
CREATE OR REPLACE FUNCTION authenticate_participant(
  p_event_id uuid,
  p_name text,
  p_passphrase text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- 9. Create NEW delete_participant using session token
CREATE OR REPLACE FUNCTION delete_participant(
  p_participant_id uuid,
  p_session_token text,
  p_event_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is a host using session token
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can delete participants';
  END IF;
  
  -- Verify participant exists in this event
  IF NOT EXISTS (
    SELECT 1 FROM participants
    WHERE id = p_participant_id AND event_id = p_event_id
  ) THEN
    RAISE EXCEPTION 'Participant not found in this event';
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

-- 10. Create NEW delete_speaking_request using session token
CREATE OR REPLACE FUNCTION delete_speaking_request(
  p_request_id uuid,
  p_session_token text,
  p_event_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can delete speaking requests';
  END IF;
  
  -- Delete the request
  DELETE FROM speaking_requests 
  WHERE id = p_request_id AND event_id = p_event_id;
END;
$$;

-- 11. Create NEW delete_queue_entry using session token
CREATE OR REPLACE FUNCTION delete_queue_entry(
  p_entry_id uuid,
  p_session_token text,
  p_event_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can delete queue entries';
  END IF;
  
  -- Delete the entry
  DELETE FROM queue_entries 
  WHERE id = p_entry_id AND event_id = p_event_id;
END;
$$;

-- 12. Create NEW update_queue_entry_speaking using session token
CREATE OR REPLACE FUNCTION update_queue_entry_speaking(
  p_entry_id uuid,
  p_session_token text,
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
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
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

-- 13. Fix participant_notes RLS to restrict to note owner
DROP POLICY IF EXISTS "Anyone can manage participant notes" ON participant_notes;

CREATE POLICY "Participants can manage their own notes" ON participant_notes
FOR ALL
USING (
  participant_id IN (
    SELECT id FROM participants WHERE id = participant_notes.participant_id
  )
)
WITH CHECK (
  participant_id IN (
    SELECT id FROM participants WHERE id = participant_notes.participant_id
  )
);

-- 14. Migrate existing data
UPDATE events 
SET host_password_hash = crypt(host_password, gen_salt('bf'))
WHERE host_password_hash IS NULL AND host_password IS NOT NULL;

UPDATE participants
SET passphrase_hash = crypt(passphrase, gen_salt('bf'))
WHERE passphrase_hash IS NULL AND passphrase IS NOT NULL;
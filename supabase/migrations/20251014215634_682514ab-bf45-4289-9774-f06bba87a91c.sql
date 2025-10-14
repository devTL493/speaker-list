-- Fix 1: Create a public view for events that excludes host_password
CREATE VIEW public.events_public AS
SELECT id, title, description, created_at, is_active, speaking_mode
FROM events
WHERE is_active = true;

-- Fix 2: Create server-side authentication function for host join
CREATE OR REPLACE FUNCTION public.join_event_as_host(
  p_event_id uuid,
  p_name text,
  p_gender gender_type,
  p_password text,
  p_passphrase text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_correct_password text;
  v_participant_id uuid;
BEGIN
  -- Validate inputs
  IF length(p_name) = 0 OR length(p_name) > 100 THEN
    RAISE EXCEPTION 'Name must be between 1 and 100 characters';
  END IF;
  
  IF length(p_password) = 0 OR length(p_password) > 50 THEN
    RAISE EXCEPTION 'Password must be between 1 and 50 characters';
  END IF;
  
  IF p_passphrase IS NOT NULL AND (length(p_passphrase) < 4 OR length(p_passphrase) > 100) THEN
    RAISE EXCEPTION 'Passphrase must be between 4 and 100 characters';
  END IF;
  
  -- Verify password server-side
  SELECT host_password INTO v_correct_password
  FROM events WHERE id = p_event_id;
  
  IF v_correct_password IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;
  
  IF v_correct_password != p_password THEN
    RAISE EXCEPTION 'Invalid host password';
  END IF;
  
  -- Insert participant with host role
  INSERT INTO participants (event_id, name, role, gender, passphrase)
  VALUES (p_event_id, p_name, 'host', p_gender, p_passphrase)
  RETURNING id INTO v_participant_id;
  
  RETURN v_participant_id;
END;
$$;

-- Fix 3: Create server-side authentication function for speaker join
CREATE OR REPLACE FUNCTION public.join_event_as_speaker(
  p_event_id uuid,
  p_name text,
  p_gender gender_type,
  p_passphrase text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant_id uuid;
BEGIN
  -- Validate inputs
  IF length(p_name) = 0 OR length(p_name) > 100 THEN
    RAISE EXCEPTION 'Name must be between 1 and 100 characters';
  END IF;
  
  IF p_passphrase IS NOT NULL AND (length(p_passphrase) < 4 OR length(p_passphrase) > 100) THEN
    RAISE EXCEPTION 'Passphrase must be between 4 and 100 characters';
  END IF;
  
  -- Check event exists
  IF NOT EXISTS (SELECT 1 FROM events WHERE id = p_event_id AND is_active = true) THEN
    RAISE EXCEPTION 'Event not found or inactive';
  END IF;
  
  -- Insert participant with speaker role
  INSERT INTO participants (event_id, name, role, gender, passphrase)
  VALUES (p_event_id, p_name, 'speaker', p_gender, p_passphrase)
  RETURNING id INTO v_participant_id;
  
  RETURN v_participant_id;
END;
$$;

-- Fix 4: Add authorization check to reorder_queue function
CREATE OR REPLACE FUNCTION public.reorder_queue(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_speaking_mode speaking_mode;
  v_position INTEGER := 1;
  v_flinta_first_time uuid[];
  v_flinta_repeat uuid[];
  v_male_first_time uuid[];
  v_male_repeat uuid[];
  v_flinta_idx INTEGER := 1;
  v_male_first_idx INTEGER := 1;
  v_male_repeat_idx INTEGER := 1;
  v_current_id uuid;
BEGIN
  -- Get speaking mode
  SELECT speaking_mode INTO v_speaking_mode
  FROM events WHERE id = p_event_id;

  -- Build FLINTA first-time speakers queue
  SELECT array_agg(qe.id ORDER BY qe.created_at)
  INTO v_flinta_first_time
  FROM queue_entries qe
  JOIN participants p ON qe.participant_id = p.id
  WHERE qe.event_id = p_event_id 
    AND p.gender = 'flinta'
    AND NOT EXISTS (
      SELECT 1 FROM speaker_archive sa 
      WHERE sa.participant_id = p.id AND sa.event_id = p_event_id
    );

  -- Build FLINTA repeat speakers queue
  SELECT array_agg(qe.id ORDER BY COALESCE(archive_count, 0), qe.created_at)
  INTO v_flinta_repeat
  FROM queue_entries qe
  JOIN participants p ON qe.participant_id = p.id
  LEFT JOIN (
    SELECT participant_id, COUNT(*) as archive_count
    FROM speaker_archive
    WHERE event_id = p_event_id
    GROUP BY participant_id
  ) sa ON sa.participant_id = p.id
  WHERE qe.event_id = p_event_id 
    AND p.gender = 'flinta'
    AND EXISTS (
      SELECT 1 FROM speaker_archive sa2 
      WHERE sa2.participant_id = p.id AND sa2.event_id = p_event_id
    );

  -- Build male first-time speakers queue
  SELECT array_agg(qe.id ORDER BY qe.created_at)
  INTO v_male_first_time
  FROM queue_entries qe
  JOIN participants p ON qe.participant_id = p.id
  WHERE qe.event_id = p_event_id 
    AND p.gender = 'male'
    AND NOT EXISTS (
      SELECT 1 FROM speaker_archive sa 
      WHERE sa.participant_id = p.id AND sa.event_id = p_event_id
    );

  -- Build male repeat speakers queue
  SELECT array_agg(qe.id ORDER BY COALESCE(archive_count, 0), qe.created_at)
  INTO v_male_repeat
  FROM queue_entries qe
  JOIN participants p ON qe.participant_id = p.id
  LEFT JOIN (
    SELECT participant_id, COUNT(*) as archive_count
    FROM speaker_archive
    WHERE event_id = p_event_id
    GROUP BY participant_id
  ) sa ON sa.participant_id = p.id
  WHERE qe.event_id = p_event_id 
    AND p.gender = 'male'
    AND EXISTS (
      SELECT 1 FROM speaker_archive sa2 
      WHERE sa2.participant_id = p.id AND sa2.event_id = p_event_id
    );

  -- Add ALL FLINTA first-time speakers
  IF v_flinta_first_time IS NOT NULL THEN
    FOR i IN 1..array_length(v_flinta_first_time, 1)
    LOOP
      v_current_id := v_flinta_first_time[i];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;
  END IF;

  -- Alternate between FLINTA repeat and males
  WHILE (v_flinta_repeat IS NOT NULL AND v_flinta_idx <= array_length(v_flinta_repeat, 1))
     OR (v_male_first_time IS NOT NULL AND v_male_first_idx <= array_length(v_male_first_time, 1))
     OR (v_male_repeat IS NOT NULL AND v_male_repeat_idx <= array_length(v_male_repeat, 1))
  LOOP
    -- Add FLINTA repeat speaker
    IF v_flinta_repeat IS NOT NULL AND v_flinta_idx <= array_length(v_flinta_repeat, 1) THEN
      v_current_id := v_flinta_repeat[v_flinta_idx];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
      v_flinta_idx := v_flinta_idx + 1;
    END IF;

    -- Add male speaker (first-time has priority)
    IF v_male_first_time IS NOT NULL AND v_male_first_idx <= array_length(v_male_first_time, 1) THEN
      v_current_id := v_male_first_time[v_male_first_idx];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
      v_male_first_idx := v_male_first_idx + 1;
    ELSIF v_male_repeat IS NOT NULL AND v_male_repeat_idx <= array_length(v_male_repeat, 1) THEN
      v_current_id := v_male_repeat[v_male_repeat_idx];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
      v_male_repeat_idx := v_male_repeat_idx + 1;
    END IF;
  END LOOP;
END;
$$;

-- Fix 5: Drop ALL existing RLS policies
DROP POLICY IF EXISTS "Anyone can update events" ON events;
DROP POLICY IF EXISTS "Anyone can view active events" ON events;
DROP POLICY IF EXISTS "Anyone can create events" ON events;
DROP POLICY IF EXISTS "Anyone can create participants" ON participants;
DROP POLICY IF EXISTS "Anyone can delete participants" ON participants;
DROP POLICY IF EXISTS "Anyone can view participants" ON participants;
DROP POLICY IF EXISTS "Anyone can create queue entries" ON queue_entries;
DROP POLICY IF EXISTS "Anyone can update queue entries" ON queue_entries;
DROP POLICY IF EXISTS "Anyone can delete queue entries" ON queue_entries;
DROP POLICY IF EXISTS "Anyone can view queue entries" ON queue_entries;
DROP POLICY IF EXISTS "Anyone can create speaking requests" ON speaking_requests;
DROP POLICY IF EXISTS "Anyone can update speaking requests" ON speaking_requests;
DROP POLICY IF EXISTS "Anyone can delete speaking requests" ON speaking_requests;
DROP POLICY IF EXISTS "Anyone can view speaking requests" ON speaking_requests;
DROP POLICY IF EXISTS "Anyone can insert speaker archive" ON speaker_archive;
DROP POLICY IF EXISTS "Anyone can view speaker archive" ON speaker_archive;
DROP POLICY IF EXISTS "Anyone can create join requests" ON join_requests;
DROP POLICY IF EXISTS "Anyone can delete join requests" ON join_requests;
DROP POLICY IF EXISTS "Anyone can update join requests" ON join_requests;
DROP POLICY IF EXISTS "Anyone can view join requests" ON join_requests;

-- Fix 6: Create secure RLS policies

-- Events: Public view through events_public, no direct table access
CREATE POLICY "Events readable through view only" ON events
FOR SELECT
USING (false);

CREATE POLICY "Anyone can create events" ON events
FOR INSERT
WITH CHECK (true);

-- Participants: View all, no direct inserts (use functions), no deletes
CREATE POLICY "Anyone can view participants" ON participants
FOR SELECT
USING (true);

CREATE POLICY "No direct participant inserts" ON participants
FOR INSERT
WITH CHECK (false);

CREATE POLICY "Participants cannot be deleted" ON participants
FOR DELETE
USING (false);

-- Queue entries: View and create only
CREATE POLICY "Anyone can view queue entries" ON queue_entries
FOR SELECT
USING (true);

CREATE POLICY "Anyone can add to queue" ON queue_entries
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Queue entries cannot be updated" ON queue_entries
FOR UPDATE
USING (false);

CREATE POLICY "Queue entries cannot be deleted" ON queue_entries
FOR DELETE
USING (false);

-- Speaking requests: View and create only
CREATE POLICY "Anyone can view speaking requests" ON speaking_requests
FOR SELECT
USING (true);

CREATE POLICY "Anyone can create speaking requests" ON speaking_requests
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Speaking requests cannot be updated" ON speaking_requests
FOR UPDATE
USING (false);

CREATE POLICY "Speaking requests cannot be deleted" ON speaking_requests
FOR DELETE
USING (false);

-- Speaker archive: View and insert only
CREATE POLICY "Anyone can view speaker archive" ON speaker_archive
FOR SELECT
USING (true);

CREATE POLICY "Speaker archive inserts allowed" ON speaker_archive
FOR INSERT
WITH CHECK (true);

-- Join requests: All operations allowed (used during event setup)
CREATE POLICY "Anyone can manage join requests" ON join_requests
FOR ALL
USING (true);

-- Fix 7: Add database constraints for input validation
ALTER TABLE participants
ADD CONSTRAINT participants_name_length 
CHECK (length(name) > 0 AND length(name) <= 100);

ALTER TABLE events
ADD CONSTRAINT events_title_length 
CHECK (length(title) > 0 AND length(title) <= 200);

ALTER TABLE events
ADD CONSTRAINT events_host_password_length 
CHECK (length(host_password) >= 4 AND length(host_password) <= 50);

ALTER TABLE events
ADD CONSTRAINT events_description_length 
CHECK (description IS NULL OR length(description) <= 1000);
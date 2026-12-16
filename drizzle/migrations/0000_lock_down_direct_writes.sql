-- ============ Host-only queue operations ============
CREATE OR REPLACE FUNCTION public.add_to_queue(p_event_id uuid, p_session_token text, p_participant_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_pos integer;
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can add to the queue';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM participants WHERE id = p_participant_id AND event_id = p_event_id) THEN
    RAISE EXCEPTION 'Participant not found in this event';
  END IF;

  SELECT COALESCE(MAX(position), 0) + 1 INTO v_pos FROM queue_entries WHERE event_id = p_event_id;

  INSERT INTO queue_entries (event_id, participant_id, position)
  VALUES (p_event_id, p_participant_id, v_pos)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_queue_positions(p_event_id uuid, p_session_token text, p_entry_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reorder the queue';
  END IF;

  UPDATE queue_entries q
  SET position = o.ord::integer
  FROM unnest(p_entry_ids) WITH ORDINALITY AS o(id, ord)
  WHERE q.id = o.id
    AND q.event_id = p_event_id;
END;
$$;

-- ============ Host-only archive ============
CREATE OR REPLACE FUNCTION public.archive_speaker(p_event_id uuid, p_session_token text, p_participant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can archive speakers';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM participants WHERE id = p_participant_id AND event_id = p_event_id) THEN
    RAISE EXCEPTION 'Participant not found in this event';
  END IF;

  INSERT INTO speaker_archive (event_id, participant_id)
  VALUES (p_event_id, p_participant_id);
END;
$$;

-- ============ Host-only speaker timers ============
CREATE OR REPLACE FUNCTION public.start_speaker_timer(p_event_id uuid, p_session_token text, p_participant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can start speaker timers';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM participants WHERE id = p_participant_id AND event_id = p_event_id) THEN
    RAISE EXCEPTION 'Participant not found in this event';
  END IF;

  DELETE FROM speaker_timers WHERE event_id = p_event_id AND is_active = false;

  INSERT INTO speaker_timers (event_id, participant_id, started_at, elapsed_seconds, is_active)
  VALUES (p_event_id, p_participant_id, now(), 0, true);
END;
$$;

-- Stops the timer of one participant (or all timers when p_participant_id is null)
-- and clears stopped timers for the event.
CREATE OR REPLACE FUNCTION public.stop_speaker_timers(p_event_id uuid, p_session_token text, p_participant_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can stop speaker timers';
  END IF;

  UPDATE speaker_timers
  SET is_active = false
  WHERE event_id = p_event_id
    AND is_active = true
    AND (p_participant_id IS NULL OR participant_id = p_participant_id);

  DELETE FROM speaker_timers WHERE event_id = p_event_id AND is_active = false;
END;
$$;

-- ============ Participants manage only their own hand raise ============
CREATE OR REPLACE FUNCTION public.request_to_speak(p_event_id uuid, p_session_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant_id uuid;
BEGIN
  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  INSERT INTO speaking_requests (event_id, participant_id, status)
  VALUES (p_event_id, v_participant_id, 'pending')
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_my_speaking_request(p_event_id uuid, p_session_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_participant_id uuid;
BEGIN
  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  DELETE FROM speaking_requests
  WHERE event_id = p_event_id
    AND participant_id = v_participant_id
    AND status = 'pending';
END;
$$;

GRANT EXECUTE ON FUNCTION public.add_to_queue(uuid, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_queue_positions(uuid, text, uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_speaker(uuid, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_speaker_timer(uuid, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stop_speaker_timers(uuid, text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_to_speak(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_my_speaking_request(uuid, text) TO anon, authenticated;

-- ============ Remove open write policies ============
DROP POLICY IF EXISTS "Allow operations through secure functions" ON public.speaking_requests;
DROP POLICY IF EXISTS "Anyone can create speaking requests" ON public.speaking_requests;
DROP POLICY IF EXISTS "Speakers can delete their own requests" ON public.speaking_requests;

DROP POLICY IF EXISTS "Allow operations through secure functions" ON public.queue_entries;
DROP POLICY IF EXISTS "Anyone can add to queue" ON public.queue_entries;

DROP POLICY IF EXISTS "Timer management through functions" ON public.speaker_timers;

DROP POLICY IF EXISTS "Speaker archive inserts allowed" ON public.speaker_archive;

DROP POLICY IF EXISTS "Anyone can create events" ON public.events;

DROP POLICY IF EXISTS "Anyone can manage join requests" ON public.join_requests;
CREATE POLICY "Join requests via functions only" ON public.join_requests
  FOR ALL USING (false) WITH CHECK (false);

-- ============ Hide passphrase hashes from the Data API ============
REVOKE SELECT ON public.participants FROM anon, authenticated;
GRANT SELECT (id, event_id, name, gender, role, created_at) ON public.participants TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
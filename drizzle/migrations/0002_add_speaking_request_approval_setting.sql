ALTER TABLE public.events
ADD COLUMN speaking_request_approval_required boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.events.speaking_request_approval_required IS 'When true, speakers request approval; when false, they can add themselves directly to the queue.';

CREATE OR REPLACE VIEW public.events_public AS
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
  created_at,
  speaking_request_approval_required
FROM public.events;

CREATE OR REPLACE FUNCTION public.update_speaking_request_approval(
  p_event_id uuid,
  p_session_token text,
  p_approval_required boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can change speaking request approval';
  END IF;

  UPDATE events
  SET speaking_request_approval_required = p_approval_required
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.update_speaking_request_approval(uuid, text, boolean) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.add_to_queue(
  p_event_id uuid,
  p_session_token text,
  p_participant_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_pos integer;
  v_session_participant_id uuid;
  v_is_host boolean;
  v_approval_required boolean;
BEGIN
  v_session_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_session_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  v_is_host := verify_host_by_token(p_session_token, p_event_id);

  IF NOT v_is_host THEN
    SELECT speaking_request_approval_required
    INTO v_approval_required
    FROM events
    WHERE id = p_event_id;

    IF v_approval_required IS NULL THEN
      RAISE EXCEPTION 'Event not found';
    END IF;

    IF v_approval_required THEN
      RAISE EXCEPTION 'Host approval is required before joining the queue';
    END IF;

    IF v_session_participant_id <> p_participant_id THEN
      RAISE EXCEPTION 'Speakers can only add themselves to the queue';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM participants
    WHERE id = p_participant_id AND event_id = p_event_id
  ) THEN
    RAISE EXCEPTION 'Participant not found in this event';
  END IF;

  SELECT COALESCE(MAX(position), 0) + 1
  INTO v_pos
  FROM queue_entries
  WHERE event_id = p_event_id;

  INSERT INTO queue_entries (event_id, participant_id, position)
  VALUES (p_event_id, p_participant_id, v_pos)
  RETURNING id INTO v_id;

  IF NOT v_is_host THEN
    DELETE FROM speaking_requests
    WHERE event_id = p_event_id
      AND participant_id = v_session_participant_id
      AND status = 'pending';
  END IF;

  PERFORM reorder_queue_internal(p_event_id);

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_to_speak(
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
  v_approval_required boolean;
BEGIN
  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  SELECT speaking_request_approval_required
  INTO v_approval_required
  FROM events
  WHERE id = p_event_id;

  IF v_approval_required IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF NOT v_approval_required THEN
    RAISE EXCEPTION 'Host approval is disabled; add yourself to the queue directly';
  END IF;

  INSERT INTO speaking_requests (event_id, participant_id, status)
  VALUES (p_event_id, v_participant_id, 'pending')
  ON CONFLICT DO NOTHING;
END;
$function$;
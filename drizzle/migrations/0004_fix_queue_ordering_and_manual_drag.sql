CREATE OR REPLACE FUNCTION public.reorder_queue_internal(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_speaking_mode text;
BEGIN
  SELECT speaking_mode INTO v_speaking_mode
  FROM events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  -- Normal Quotiert: alternate genders while preserving order within each gender.
  IF v_speaking_mode = 'normal' THEN
    WITH queue_with_gender AS (
      SELECT
        qe.id,
        p.gender,
        ROW_NUMBER() OVER (ORDER BY qe.position, qe.created_at, qe.id) AS original_order
      FROM queue_entries qe
      JOIN participants p ON p.id = qe.participant_id
      WHERE qe.event_id = p_event_id
    ),
    alternated AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          ORDER BY
            CASE
              WHEN gender = 'flinta' THEN
                (SELECT COUNT(*) FROM queue_with_gender q2
                 WHERE q2.gender = 'flinta' AND q2.original_order < queue_with_gender.original_order) * 2
              ELSE
                (SELECT COUNT(*) FROM queue_with_gender q2
                 WHERE q2.gender = 'male' AND q2.original_order < queue_with_gender.original_order) * 2 + 1
            END,
            original_order
        ) AS new_position
      FROM queue_with_gender
    )
    UPDATE queue_entries qe
    SET position = alternated.new_position
    FROM alternated
    WHERE qe.id = alternated.id;
    RETURN;
  END IF;

  -- Doppelt Quotiert: first-time speakers before repeat speakers, gender within each group.
  IF v_speaking_mode = 'doppel' THEN
    WITH archive_counts AS (
      SELECT participant_id, COUNT(*) AS speak_count
      FROM speaker_archive
      WHERE event_id = p_event_id
      GROUP BY participant_id
    ),
    queue_enriched AS (
      SELECT
        qe.id,
        ROW_NUMBER() OVER (ORDER BY qe.position, qe.created_at, qe.id) AS original_order,
        CASE
          WHEN p.gender = 'flinta' AND COALESCE(ac.speak_count, 0) = 0 THEN 1
          WHEN p.gender = 'male' AND COALESCE(ac.speak_count, 0) = 0 THEN 2
          WHEN p.gender = 'flinta' THEN 3
          ELSE 4
        END AS tier
      FROM queue_entries qe
      JOIN participants p ON p.id = qe.participant_id
      LEFT JOIN archive_counts ac ON ac.participant_id = p.id
      WHERE qe.event_id = p_event_id
    ),
    ranked AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY tier, original_order) AS new_pos
      FROM queue_enriched
    )
    UPDATE queue_entries qe
    SET position = ranked.new_pos
    FROM ranked
    WHERE qe.id = ranked.id;
    RETURN;
  END IF;

  -- Einfach Quotiert: the same tiers, with fewer previous contributions first within repeat tiers.
  WITH archive_counts AS (
    SELECT participant_id, COUNT(*) AS speak_count
    FROM speaker_archive
    WHERE event_id = p_event_id
    GROUP BY participant_id
  ),
  queue_enriched AS (
    SELECT
      qe.id,
      ROW_NUMBER() OVER (ORDER BY qe.position, qe.created_at, qe.id) AS original_order,
      COALESCE(ac.speak_count, 0) AS speak_count,
      CASE
        WHEN p.gender = 'flinta' AND COALESCE(ac.speak_count, 0) = 0 THEN 1
        WHEN p.gender = 'male' AND COALESCE(ac.speak_count, 0) = 0 THEN 2
        WHEN p.gender = 'flinta' THEN 3
        ELSE 4
      END AS tier
    FROM queue_entries qe
    JOIN participants p ON p.id = qe.participant_id
    LEFT JOIN archive_counts ac ON ac.participant_id = p.id
    WHERE qe.event_id = p_event_id
  ),
  ranked AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY tier, speak_count, original_order) AS new_pos
    FROM queue_enriched
  )
  UPDATE queue_entries qe
  SET position = ranked.new_pos
  FROM ranked
  WHERE qe.id = ranked.id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_queue_positions(p_event_id uuid, p_session_token text, p_entry_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_event_id uuid;
  v_queue_count integer;
  v_array_count integer;
BEGIN
  SELECT id INTO v_event_id FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reorder the queue';
  END IF;

  SELECT COUNT(*) INTO v_queue_count FROM queue_entries WHERE event_id = p_event_id;
  v_array_count := COALESCE(cardinality(p_entry_ids), 0);

  IF v_array_count <> v_queue_count THEN
    RAISE EXCEPTION 'The manual order must contain every queue entry exactly once';
  END IF;

  IF v_queue_count = 0 THEN
    RETURN;
  END IF;

  IF (SELECT COUNT(DISTINCT entry_id) FROM unnest(p_entry_ids) AS entry_id) <> v_queue_count THEN
    RAISE EXCEPTION 'The manual order contains duplicate entries';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM queue_entries q
    LEFT JOIN unnest(p_entry_ids) AS provided(entry_id) ON provided.entry_id = q.id
    WHERE q.event_id = p_event_id AND provided.entry_id IS NULL
  ) THEN
    RAISE EXCEPTION 'The manual order must contain every queue entry exactly once';
  END IF;

  UPDATE queue_entries q
  SET position = ordered.ord::integer
  FROM unnest(p_entry_ids) WITH ORDINALITY AS ordered(id, ord)
  WHERE q.id = ordered.id AND q.event_id = p_event_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.add_to_queue(p_event_id uuid, p_session_token text, p_participant_id uuid)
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
  SELECT speaking_request_approval_required
  INTO v_approval_required
  FROM events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  v_session_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_session_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  v_is_host := verify_host_by_token(p_session_token, p_event_id);

  IF NOT v_is_host THEN
    IF v_approval_required THEN
      RAISE EXCEPTION 'Host approval is required before joining the queue';
    END IF;

    IF v_session_participant_id <> p_participant_id THEN
      RAISE EXCEPTION 'Speakers can only add themselves to the queue';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM participants WHERE id = p_participant_id AND event_id = p_event_id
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

CREATE OR REPLACE FUNCTION public.delete_queue_entry(p_entry_id uuid, p_session_token text, p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_event_id uuid;
BEGIN
  SELECT id INTO v_event_id FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can delete queue entries';
  END IF;

  DELETE FROM queue_entries WHERE id = p_entry_id AND event_id = p_event_id;
  PERFORM reorder_queue_internal(p_event_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_self_from_queue(p_event_id uuid, p_session_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_event_id uuid;
  v_participant_id uuid;
BEGIN
  SELECT id INTO v_event_id FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  DELETE FROM queue_entries
  WHERE event_id = p_event_id AND participant_id = v_participant_id;

  PERFORM reorder_queue_internal(p_event_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.finish_own_turn(p_event_id uuid, p_session_token text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_event_id uuid;
  v_participant_id uuid;
BEGIN
  SELECT id INTO v_event_id FROM events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  DELETE FROM queue_entries
  WHERE event_id = p_event_id AND participant_id = v_participant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not on the speaker list';
  END IF;

  INSERT INTO speaker_archive (event_id, participant_id)
  VALUES (p_event_id, v_participant_id);

  DELETE FROM speaker_timers
  WHERE event_id = p_event_id AND participant_id = v_participant_id;

  PERFORM reorder_queue_internal(p_event_id);
END;
$function$;
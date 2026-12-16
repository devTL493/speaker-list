-- Shared, mode-aware sorting (no caller check; not callable from the app)
CREATE OR REPLACE FUNCTION public.reorder_queue_internal(p_event_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_speaking_mode text;
BEGIN
  SELECT speaking_mode INTO v_speaking_mode FROM events WHERE id = p_event_id;

  IF v_speaking_mode IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF v_speaking_mode = 'normal' THEN
    WITH numbered AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY position) AS new_pos
      FROM queue_entries
      WHERE event_id = p_event_id
    )
    UPDATE queue_entries qe
    SET position = numbered.new_pos
    FROM numbered
    WHERE qe.id = numbered.id;
    RETURN;
  END IF;

  IF v_speaking_mode = 'einfach' THEN
    WITH archive_counts AS (
      SELECT participant_id, COUNT(*) AS speak_count
      FROM speaker_archive
      WHERE event_id = p_event_id
      GROUP BY participant_id
    ),
    queue_enriched AS (
      SELECT
        qe.id,
        qe.position AS original_position,
        p.gender,
        COALESCE(ac.speak_count, 0) AS speak_count,
        CASE
          WHEN p.gender = 'flinta' AND COALESCE(ac.speak_count, 0) = 0 THEN 1
          WHEN p.gender = 'male'   AND COALESCE(ac.speak_count, 0) = 0 THEN 2
          WHEN p.gender = 'flinta' AND COALESCE(ac.speak_count, 0) > 0 THEN 3
          ELSE 4
        END AS tier
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      LEFT JOIN archive_counts ac ON ac.participant_id = p.id
      WHERE qe.event_id = p_event_id
    ),
    ranked AS (
      SELECT id,
        ROW_NUMBER() OVER (ORDER BY tier, speak_count, original_position) AS new_pos
      FROM queue_enriched
    )
    UPDATE queue_entries qe
    SET position = ranked.new_pos
    FROM ranked
    WHERE qe.id = ranked.id;
    RETURN;
  END IF;

  WITH queue_with_gender AS (
    SELECT
      qe.id,
      qe.position AS original_position,
      p.gender,
      CASE WHEN p.gender = 'flinta' THEN 1 ELSE 2 END AS gender_priority
    FROM queue_entries qe
    JOIN participants p ON qe.participant_id = p.id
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
               WHERE q2.gender = 'flinta' AND q2.original_position < queue_with_gender.original_position) * 2
            ELSE
              (SELECT COUNT(*) FROM queue_with_gender q2
               WHERE q2.gender = 'male' AND q2.original_position < queue_with_gender.original_position) * 2 + 1
          END,
          gender_priority,
          original_position
      ) AS new_position
    FROM queue_with_gender
  )
  UPDATE queue_entries qe
  SET position = alternated.new_position
  FROM alternated
  WHERE qe.id = alternated.id;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.reorder_queue_internal(uuid) FROM PUBLIC, anon, authenticated;

-- Host action keeps its check and uses the shared sorting
CREATE OR REPLACE FUNCTION public.reorder_queue(p_event_id uuid, p_session_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reorder the queue';
  END IF;
  PERFORM reorder_queue_internal(p_event_id);
END;
$function$;

-- A participant marks their own contribution as finished
CREATE OR REPLACE FUNCTION public.finish_own_turn(p_event_id uuid, p_session_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_participant_id uuid;
BEGIN
  v_participant_id := verify_session_token(p_session_token, p_event_id);
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'Invalid session';
  END IF;

  DELETE FROM queue_entries
  WHERE event_id = p_event_id
    AND participant_id = v_participant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not on the speaker list';
  END IF;

  INSERT INTO speaker_archive (event_id, participant_id)
  VALUES (p_event_id, v_participant_id);

  DELETE FROM speaker_timers
  WHERE event_id = p_event_id
    AND participant_id = v_participant_id;

  PERFORM reorder_queue_internal(p_event_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.finish_own_turn(uuid, text) TO anon, authenticated;

-- Removals carry the event id for live listeners
ALTER TABLE public.queue_entries REPLICA IDENTITY FULL;
ALTER TABLE public.speaker_timers REPLICA IDENTITY FULL;

-- Data-free "something changed" signal per event
CREATE OR REPLACE FUNCTION public.ring_event_doorbell()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    FOR v_id IN SELECT DISTINCT event_id FROM new_rows LOOP
      PERFORM realtime.send(jsonb_build_object('source', TG_TABLE_NAME), 'changed', 'event:' || v_id::text, true);
    END LOOP;
  ELSIF TG_OP = 'DELETE' THEN
    FOR v_id IN SELECT DISTINCT event_id FROM old_rows LOOP
      PERFORM realtime.send(jsonb_build_object('source', TG_TABLE_NAME), 'changed', 'event:' || v_id::text, true);
    END LOOP;
  ELSE
    FOR v_id IN SELECT event_id FROM new_rows UNION SELECT event_id FROM old_rows LOOP
      PERFORM realtime.send(jsonb_build_object('source', TG_TABLE_NAME), 'changed', 'event:' || v_id::text, true);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ring_event_doorbell_for_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
BEGIN
  PERFORM realtime.send(jsonb_build_object('source', 'events'), 'changed', 'event:' || NEW.id::text, true);
  RETURN NULL;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.ring_event_doorbell() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ring_event_doorbell_for_event() FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['queue_entries', 'speaker_timers', 'speaker_archive'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT ON public.%I REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_event_doorbell()', t || '_doorbell_insert', t);
    EXECUTE format('CREATE TRIGGER %I AFTER UPDATE ON public.%I REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_event_doorbell()', t || '_doorbell_update', t);
    EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON public.%I REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_event_doorbell()', t || '_doorbell_delete', t);
  END LOOP;
END;
$do$;

CREATE TRIGGER events_doorbell_update
AFTER UPDATE ON public.events
FOR EACH ROW EXECUTE FUNCTION public.ring_event_doorbell_for_event();

-- Anyone may listen to an event's signal (it carries no data; event content is already public)
CREATE POLICY "Anyone can listen to event change signals"
ON realtime.messages
FOR SELECT
TO anon, authenticated
USING (extension = 'broadcast' AND realtime.topic() LIKE 'event:%');
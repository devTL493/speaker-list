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

  -- normal  = Ohne Quotierung: open list, keep the saved order and close gaps.
  -- einfach = Einfach quotiert: four tiers (FLINTA first-time, male first-time, FLINTA repeat, male repeat).
  -- doppel  = Doppelt quotiert: the same tiers, then fewer previous contributions first.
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
    SELECT id, ROW_NUMBER() OVER (
      ORDER BY
        CASE WHEN v_speaking_mode = 'normal' THEN 0 ELSE tier END,
        CASE WHEN v_speaking_mode = 'doppel' THEN speak_count ELSE 0 END,
        original_order
    ) AS new_pos
    FROM queue_enriched
  )
  UPDATE queue_entries qe
  SET position = ranked.new_pos
  FROM ranked
  WHERE qe.id = ranked.id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reorder_queue(p_event_id uuid, p_session_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_speaking_mode text;
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reorder the queue';
  END IF;

  SELECT speaking_mode INTO v_speaking_mode
  FROM events
  WHERE id = p_event_id
  FOR UPDATE;

  -- Ohne Quotierung: the host's re-sort undoes manual dragging and restores sign-up order.
  IF v_speaking_mode = 'normal' THEN
    WITH chronological AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS new_pos
      FROM queue_entries
      WHERE event_id = p_event_id
    )
    UPDATE queue_entries qe
    SET position = chronological.new_pos
    FROM chronological
    WHERE qe.id = chronological.id;
  END IF;

  PERFORM reorder_queue_internal(p_event_id);
END;
$function$;
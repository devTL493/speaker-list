
-- Step 2: Replace reorder_queue to add 'einfach' branch
CREATE OR REPLACE FUNCTION public.reorder_queue(p_event_id uuid, p_session_token text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_speaking_mode text;
BEGIN
  -- Verify the caller is a host for this event
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reorder the queue';
  END IF;

  -- Get the speaking mode for this event
  SELECT speaking_mode INTO v_speaking_mode FROM events WHERE id = p_event_id;

  IF v_speaking_mode IS NULL THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  -- ── Normal mode: just renumber sequentially ──────────────────────────────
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

  -- ── Einfach Quotiert ──────────────────────────────────────────────────────
  -- Priority:
  --   1. FLINTA,  speakCount = 0
  --   2. MALE,    speakCount = 0
  --   3. FLINTA,  speakCount > 0  (ascending by count, then by original position)
  --   4. MALE,    speakCount > 0  (ascending by count, then by original position)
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

  -- ── Doppel Quotiert ───────────────────────────────────────────────────────
  -- Alternating gender quota, FLINTA first when equal, then original position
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

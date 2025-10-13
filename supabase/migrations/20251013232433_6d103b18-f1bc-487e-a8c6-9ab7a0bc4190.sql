-- Improved reorder_queue function that considers archive entries for speaker frequency
CREATE OR REPLACE FUNCTION public.reorder_queue(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_speaking_mode speaking_mode;
  v_position INTEGER := 1;
  v_flinta_first_time uuid[];
  v_male_first_time uuid[];
  v_flinta_repeat uuid[];
  v_male_repeat uuid[];
  v_flinta_first_idx INTEGER := 1;
  v_male_first_idx INTEGER := 1;
  v_flinta_repeat_idx INTEGER := 1;
  v_male_repeat_idx INTEGER := 1;
  v_current_id uuid;
BEGIN
  -- Get speaking mode
  SELECT speaking_mode INTO v_speaking_mode
  FROM events WHERE id = p_event_id;

  IF v_speaking_mode = 'normal' THEN
    -- Normal mode: FLINTA first-timers first, then alternate A-B-A-B based on archive frequency
    
    -- Build FLINTA first-time speakers queue (never in archive)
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

    -- Build male first-time speakers queue (never in archive)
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

    -- Build FLINTA repeat speakers queue (ordered by archive count - least speaks first)
    SELECT array_agg(qe.id ORDER BY archive_count, qe.created_at)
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

    -- Build male repeat speakers queue (ordered by archive count - least speaks first)
    SELECT array_agg(qe.id ORDER BY archive_count, qe.created_at)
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

    -- First, add all FLINTA first-timers
    WHILE v_flinta_first_idx <= COALESCE(array_length(v_flinta_first_time, 1), 0)
    LOOP
      v_current_id := v_flinta_first_time[v_flinta_first_idx];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
      v_flinta_first_idx := v_flinta_first_idx + 1;
    END LOOP;

    -- Then alternate between male first-time and repeat speakers (A-B-A-B pattern)
    WHILE v_male_first_idx <= COALESCE(array_length(v_male_first_time, 1), 0)
       OR v_flinta_repeat_idx <= COALESCE(array_length(v_flinta_repeat, 1), 0)
       OR v_male_repeat_idx <= COALESCE(array_length(v_male_repeat, 1), 0)
    LOOP
      -- Add FLINTA repeat speaker if available
      IF v_flinta_repeat_idx <= COALESCE(array_length(v_flinta_repeat, 1), 0) THEN
        v_current_id := v_flinta_repeat[v_flinta_repeat_idx];
        UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
        v_position := v_position + 1;
        v_flinta_repeat_idx := v_flinta_repeat_idx + 1;
      END IF;

      -- Add male (first-time takes priority over repeat)
      IF v_male_first_idx <= COALESCE(array_length(v_male_first_time, 1), 0) THEN
        v_current_id := v_male_first_time[v_male_first_idx];
        UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
        v_position := v_position + 1;
        v_male_first_idx := v_male_first_idx + 1;
      ELSIF v_male_repeat_idx <= COALESCE(array_length(v_male_repeat, 1), 0) THEN
        v_current_id := v_male_repeat[v_male_repeat_idx];
        UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
        v_position := v_position + 1;
        v_male_repeat_idx := v_male_repeat_idx + 1;
      END IF;
    END LOOP;

  ELSIF v_speaking_mode = 'doppel' THEN
    -- Doppel mode: FLINTA first-time, male first-time, FLINTA repeat (by archive count), male repeat (by archive count)
    
    -- FLINTA first-time speakers
    FOR v_current_id IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'flinta'
        AND NOT EXISTS (
          SELECT 1 FROM speaker_archive sa 
          WHERE sa.participant_id = p.id AND sa.event_id = p_event_id
        )
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;

    -- Male first-time speakers
    FOR v_current_id IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'male'
        AND NOT EXISTS (
          SELECT 1 FROM speaker_archive sa 
          WHERE sa.participant_id = p.id AND sa.event_id = p_event_id
        )
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;

    -- FLINTA repeat speakers (ordered by archive count)
    FOR v_current_id IN
      SELECT qe.id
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
        )
      ORDER BY COALESCE(sa.archive_count, 0), qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;

    -- Male repeat speakers (ordered by archive count)
    FOR v_current_id IN
      SELECT qe.id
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
        )
      ORDER BY COALESCE(sa.archive_count, 0), qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;
  END IF;
END;
$function$;
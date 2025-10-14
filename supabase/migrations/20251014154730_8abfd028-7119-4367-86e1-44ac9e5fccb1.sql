-- Fix reorder_queue function to implement correct priority order
-- Priority: 1) FLINTA first-time, 2) FLINTA repeat, 3) Male first-time, 4) Male repeat
-- After FLINTA first-timers, alternate FLINTA repeat with males (maintaining male internal priority)

CREATE OR REPLACE FUNCTION public.reorder_queue(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
  v_use_flinta BOOLEAN := TRUE;
BEGIN
  -- Get speaking mode
  SELECT speaking_mode INTO v_speaking_mode
  FROM events WHERE id = p_event_id;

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

  -- Build FLINTA repeat speakers queue (ordered by archive count - least speaks first)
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

  -- Build male repeat speakers queue (ordered by archive count - least speaks first)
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

  RAISE NOTICE 'FLINTA first-time: %, FLINTA repeat: %, Male first-time: %, Male repeat: %',
    array_length(v_flinta_first_time, 1),
    array_length(v_flinta_repeat, 1),
    array_length(v_male_first_time, 1),
    array_length(v_male_repeat, 1);

  -- Step 1: Add ALL FLINTA first-time speakers (absolute priority)
  IF v_flinta_first_time IS NOT NULL THEN
    FOR i IN 1..array_length(v_flinta_first_time, 1)
    LOOP
      v_current_id := v_flinta_first_time[i];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      RAISE NOTICE 'Position %: FLINTA first-time speaker (ID: %)', v_position, v_current_id;
      v_position := v_position + 1;
    END LOOP;
  END IF;

  -- Step 2: Alternate A-B-A-B between FLINTA repeat and males (first-time priority within males)
  -- Loop while we have either FLINTA repeat speakers or any male speakers left
  WHILE (v_flinta_repeat IS NOT NULL AND v_flinta_idx <= array_length(v_flinta_repeat, 1))
     OR (v_male_first_time IS NOT NULL AND v_male_first_idx <= array_length(v_male_first_time, 1))
     OR (v_male_repeat IS NOT NULL AND v_male_repeat_idx <= array_length(v_male_repeat, 1))
  LOOP
    -- A: Add FLINTA repeat speaker
    IF v_flinta_repeat IS NOT NULL AND v_flinta_idx <= array_length(v_flinta_repeat, 1) THEN
      v_current_id := v_flinta_repeat[v_flinta_idx];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      RAISE NOTICE 'Position %: FLINTA repeat speaker (ID: %)', v_position, v_current_id;
      v_position := v_position + 1;
      v_flinta_idx := v_flinta_idx + 1;
    END IF;

    -- B: Add male speaker (first-time has priority over repeat)
    IF v_male_first_time IS NOT NULL AND v_male_first_idx <= array_length(v_male_first_time, 1) THEN
      -- Add male first-time speaker
      v_current_id := v_male_first_time[v_male_first_idx];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      RAISE NOTICE 'Position %: Male first-time speaker (ID: %)', v_position, v_current_id;
      v_position := v_position + 1;
      v_male_first_idx := v_male_first_idx + 1;
    ELSIF v_male_repeat IS NOT NULL AND v_male_repeat_idx <= array_length(v_male_repeat, 1) THEN
      -- Add male repeat speaker (only if no first-time males left)
      v_current_id := v_male_repeat[v_male_repeat_idx];
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      RAISE NOTICE 'Position %: Male repeat speaker (ID: %)', v_position, v_current_id;
      v_position := v_position + 1;
      v_male_repeat_idx := v_male_repeat_idx + 1;
    END IF;
  END LOOP;

  RAISE NOTICE 'Reordering complete. Total positions assigned: %', v_position - 1;
END;
$function$;
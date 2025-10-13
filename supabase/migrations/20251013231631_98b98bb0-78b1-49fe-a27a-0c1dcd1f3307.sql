-- Fix the reorder_queue function to properly implement alternating quota rules
CREATE OR REPLACE FUNCTION public.reorder_queue(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  v_speaking_mode speaking_mode;
  v_position INTEGER := 1;
  v_flinta_queue uuid[];
  v_male_queue uuid[];
  v_flinta_idx INTEGER := 1;
  v_male_idx INTEGER := 1;
  v_current_id uuid;
BEGIN
  -- Get speaking mode
  SELECT speaking_mode INTO v_speaking_mode
  FROM events WHERE id = p_event_id;

  IF v_speaking_mode = 'normal' THEN
    -- Normal mode: alternate between FLINTA and male (FLINTA first)
    -- Build FLINTA queue (first-time speakers first)
    SELECT array_agg(qe.id ORDER BY qe.has_spoken, qe.created_at)
    INTO v_flinta_queue
    FROM queue_entries qe
    JOIN participants p ON qe.participant_id = p.id
    WHERE qe.event_id = p_event_id AND p.gender = 'flinta';

    -- Build male queue (first-time speakers first)
    SELECT array_agg(qe.id ORDER BY qe.has_spoken, qe.created_at)
    INTO v_male_queue
    FROM queue_entries qe
    JOIN participants p ON qe.participant_id = p.id
    WHERE qe.event_id = p_event_id AND p.gender = 'male';

    -- Alternate between queues, starting with FLINTA
    WHILE v_flinta_idx <= COALESCE(array_length(v_flinta_queue, 1), 0) 
       OR v_male_idx <= COALESCE(array_length(v_male_queue, 1), 0)
    LOOP
      -- Add FLINTA if available
      IF v_flinta_idx <= COALESCE(array_length(v_flinta_queue, 1), 0) THEN
        v_current_id := v_flinta_queue[v_flinta_idx];
        UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
        v_position := v_position + 1;
        v_flinta_idx := v_flinta_idx + 1;
      END IF;

      -- Add male if available
      IF v_male_idx <= COALESCE(array_length(v_male_queue, 1), 0) THEN
        v_current_id := v_male_queue[v_male_idx];
        UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
        v_position := v_position + 1;
        v_male_idx := v_male_idx + 1;
      END IF;
    END LOOP;

  ELSIF v_speaking_mode = 'doppel' THEN
    -- Doppel mode: FLINTA first-time, male first-time, FLINTA repeat, male repeat
    -- But within each group, maintain alternating pattern
    
    -- FLINTA first-time speakers
    FOR v_current_id IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'flinta'
        AND qe.has_spoken = false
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
        AND qe.has_spoken = false
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;

    -- FLINTA repeat speakers
    FOR v_current_id IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'flinta'
        AND qe.has_spoken = true
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;

    -- Male repeat speakers
    FOR v_current_id IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'male'
        AND qe.has_spoken = true
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = v_current_id;
      v_position := v_position + 1;
    END LOOP;
  END IF;
END;
$function$;
-- Create SECURITY DEFINER function for updating event timer configuration
CREATE OR REPLACE FUNCTION public.update_event_timer_config(
  p_event_id uuid,
  p_session_token text,
  p_timer_enabled boolean,
  p_total_debate_time_minutes integer,
  p_speaker_time_seconds integer,
  p_warning_threshold_seconds integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can update timer configuration';
  END IF;
  
  -- Validate inputs
  IF p_total_debate_time_minutes IS NOT NULL AND (p_total_debate_time_minutes < 1 OR p_total_debate_time_minutes > 480) THEN
    RAISE EXCEPTION 'Total debate time must be between 1 and 480 minutes';
  END IF;
  
  IF p_speaker_time_seconds IS NOT NULL AND (p_speaker_time_seconds < 30 OR p_speaker_time_seconds > 1800) THEN
    RAISE EXCEPTION 'Speaker time must be between 30 and 1800 seconds';
  END IF;
  
  IF p_warning_threshold_seconds IS NOT NULL AND p_warning_threshold_seconds < 5 THEN
    RAISE EXCEPTION 'Warning threshold must be at least 5 seconds';
  END IF;
  
  IF p_warning_threshold_seconds IS NOT NULL AND p_speaker_time_seconds IS NOT NULL AND p_warning_threshold_seconds >= p_speaker_time_seconds THEN
    RAISE EXCEPTION 'Warning threshold must be less than speaker time';
  END IF;
  
  -- Update event
  UPDATE events
  SET 
    timer_enabled = p_timer_enabled,
    total_debate_time_minutes = p_total_debate_time_minutes,
    speaker_time_seconds = p_speaker_time_seconds,
    warning_threshold_seconds = p_warning_threshold_seconds
  WHERE id = p_event_id;
END;
$$;

-- Create SECURITY DEFINER function for updating debate timer state
CREATE OR REPLACE FUNCTION public.update_debate_timer_state(
  p_event_id uuid,
  p_session_token text,
  p_actual_debate_start_time timestamp with time zone DEFAULT NULL,
  p_debate_started_at timestamp with time zone DEFAULT NULL,
  p_debate_paused boolean DEFAULT NULL,
  p_debate_pause_time timestamp with time zone DEFAULT NULL,
  p_debate_accumulated_pause integer DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_update_fields text[] := ARRAY[]::text[];
  v_sql text;
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can update debate timer state';
  END IF;
  
  -- Build dynamic UPDATE statement for only provided fields
  IF p_actual_debate_start_time IS NOT NULL THEN
    UPDATE events SET actual_debate_start_time = p_actual_debate_start_time WHERE id = p_event_id;
  END IF;
  
  IF p_debate_started_at IS NOT NULL THEN
    UPDATE events SET debate_started_at = p_debate_started_at WHERE id = p_event_id;
  END IF;
  
  IF p_debate_paused IS NOT NULL THEN
    UPDATE events SET debate_paused = p_debate_paused WHERE id = p_event_id;
  END IF;
  
  IF p_debate_pause_time IS NOT NULL THEN
    UPDATE events SET debate_pause_time = p_debate_pause_time WHERE id = p_event_id;
  END IF;
  
  IF p_debate_accumulated_pause IS NOT NULL THEN
    UPDATE events SET debate_accumulated_pause = p_debate_accumulated_pause WHERE id = p_event_id;
  END IF;
END;
$$;

-- Create SECURITY DEFINER function for resetting event timers
CREATE OR REPLACE FUNCTION public.reset_event_timers(
  p_event_id uuid,
  p_session_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Verify caller is a host
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reset timers';
  END IF;
  
  -- Reset debate timer fields
  UPDATE events
  SET 
    actual_debate_start_time = NULL,
    debate_started_at = NULL,
    debate_paused = false,
    debate_pause_time = NULL,
    debate_accumulated_pause = 0
  WHERE id = p_event_id;
  
  -- Delete all speaker timers for this event
  DELETE FROM speaker_timers WHERE event_id = p_event_id;
  
  -- Reset speaking flags in queue
  UPDATE queue_entries
  SET is_speaking = false, has_spoken = false
  WHERE event_id = p_event_id;
END;
$$;
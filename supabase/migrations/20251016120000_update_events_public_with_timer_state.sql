-- Ensure events_public view exposes debate timer state columns so the frontend receives updates
DROP VIEW IF EXISTS public.events_public;

CREATE VIEW public.events_public WITH (security_invoker=true) AS
SELECT
  id,
  title,
  description,
  created_at,
  is_active,
  speaking_mode,
  total_debate_time_minutes,
  speaker_time_seconds,
  warning_threshold_seconds,
  timer_enabled,
  debate_started_at,
  actual_debate_start_time,
  debate_paused,
  debate_pause_time,
  debate_accumulated_pause
FROM events
WHERE is_active = true;

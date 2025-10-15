-- Update events_public view to include timer columns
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
  debate_started_at
FROM events
WHERE is_active = true;
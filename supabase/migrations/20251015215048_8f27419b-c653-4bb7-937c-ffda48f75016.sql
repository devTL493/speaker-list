-- Fix 1: Change events_public view from SECURITY DEFINER to SECURITY INVOKER
-- This prevents future modifications from bypassing RLS policies
DROP VIEW IF EXISTS public.events_public;

CREATE VIEW public.events_public WITH (security_invoker=true) AS
SELECT id, title, description, created_at, is_active, speaking_mode
FROM events
WHERE is_active = true;

-- Add RLS policy to events table allowing public read of active events
CREATE POLICY "Public can view active events basic info"
ON events FOR SELECT
USING (is_active = true);

-- Fix 2: Add validation constraints for timer configuration
-- Prevents negative values, extremely large values, and illogical configurations
ALTER TABLE events
ADD CONSTRAINT valid_debate_time 
  CHECK (total_debate_time_minutes IS NULL OR 
         (total_debate_time_minutes >= 1 AND total_debate_time_minutes <= 480)),
ADD CONSTRAINT valid_speaker_time
  CHECK (speaker_time_seconds IS NULL OR 
         (speaker_time_seconds >= 10 AND speaker_time_seconds <= 1800)),
ADD CONSTRAINT valid_warning_threshold
  CHECK (warning_threshold_seconds IS NULL OR 
         (warning_threshold_seconds >= 5 AND warning_threshold_seconds <= 300));

-- Add validation trigger to ensure warning threshold is less than speaker time
CREATE OR REPLACE FUNCTION public.validate_timer_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.warning_threshold_seconds IS NOT NULL AND 
     NEW.speaker_time_seconds IS NOT NULL AND
     NEW.warning_threshold_seconds >= NEW.speaker_time_seconds THEN
    RAISE EXCEPTION 'Warning threshold must be less than speaker time';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_timer_config_trigger
BEFORE INSERT OR UPDATE ON events
FOR EACH ROW
EXECUTE FUNCTION public.validate_timer_config();
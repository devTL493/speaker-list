-- Add timer configuration columns to events table
ALTER TABLE events 
ADD COLUMN total_debate_time_minutes INTEGER,
ADD COLUMN speaker_time_seconds INTEGER,
ADD COLUMN warning_threshold_seconds INTEGER,
ADD COLUMN timer_enabled BOOLEAN DEFAULT false,
ADD COLUMN debate_started_at TIMESTAMPTZ;

-- Create speaker timers table
CREATE TABLE speaker_timers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE speaker_timers ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Anyone can view speaker timers"
ON speaker_timers FOR SELECT
USING (true);

CREATE POLICY "Timer management through functions"
ON speaker_timers FOR ALL
USING (true)
WITH CHECK (true);

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE speaker_timers;
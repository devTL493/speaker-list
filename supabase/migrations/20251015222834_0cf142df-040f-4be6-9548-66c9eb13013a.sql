-- Add columns for actual debate start and pause functionality
ALTER TABLE events
ADD COLUMN IF NOT EXISTS actual_debate_start_time TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS debate_paused BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS debate_pause_time TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS debate_accumulated_pause INTEGER DEFAULT 0;

COMMENT ON COLUMN events.actual_debate_start_time IS 'Timestamp when first speaker actually starts speaking';
COMMENT ON COLUMN events.debate_paused IS 'Whether debate timer is currently paused';
COMMENT ON COLUMN events.debate_pause_time IS 'Timestamp when debate was last paused';
COMMENT ON COLUMN events.debate_accumulated_pause IS 'Total seconds of pause time accumulated';
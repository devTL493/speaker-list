-- Step 1: Enable realtime for events table so all clients receive timer updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.events;

-- Step 2: Fix stuck paused state for the current event
UPDATE events 
SET debate_paused = false, 
    debate_pause_time = null
WHERE id = 'ff051c38-9fb0-4f26-8985-8aec889a6589';
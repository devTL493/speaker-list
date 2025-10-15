-- Enable full replica identity for speaking_requests to include all columns in realtime DELETE events
-- This ensures that when a request is declined, the speaker's view updates immediately
ALTER TABLE speaking_requests REPLICA IDENTITY FULL;
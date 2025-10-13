-- Create enum for speaking modes
CREATE TYPE speaking_mode AS ENUM ('normal', 'doppel');

-- Create enum for participant roles
CREATE TYPE participant_role AS ENUM ('host', 'speaker');

-- Create enum for gender
CREATE TYPE gender_type AS ENUM ('male', 'flinta');

-- Create enum for request status
CREATE TYPE request_status AS ENUM ('pending', 'approved', 'rejected');

-- Events table
CREATE TABLE events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  host_password TEXT NOT NULL,
  speaking_mode speaking_mode NOT NULL DEFAULT 'normal',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Participants table
CREATE TABLE participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  gender gender_type NOT NULL,
  role participant_role NOT NULL DEFAULT 'speaker',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(event_id, name)
);

-- Queue entries table
CREATE TABLE queue_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  has_spoken BOOLEAN NOT NULL DEFAULT false,
  is_speaking BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(event_id, participant_id)
);

-- Join requests table
CREATE TABLE join_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  gender gender_type NOT NULL,
  status request_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE queue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE join_requests ENABLE ROW LEVEL SECURITY;

-- RLS Policies for events (public read, no auth needed for this use case)
CREATE POLICY "Anyone can view active events"
  ON events FOR SELECT
  USING (is_active = true);

CREATE POLICY "Anyone can create events"
  ON events FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update events"
  ON events FOR UPDATE
  USING (true);

-- RLS Policies for participants
CREATE POLICY "Anyone can view participants"
  ON participants FOR SELECT
  USING (true);

CREATE POLICY "Anyone can create participants"
  ON participants FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can delete participants"
  ON participants FOR DELETE
  USING (true);

-- RLS Policies for queue_entries
CREATE POLICY "Anyone can view queue entries"
  ON queue_entries FOR SELECT
  USING (true);

CREATE POLICY "Anyone can create queue entries"
  ON queue_entries FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update queue entries"
  ON queue_entries FOR UPDATE
  USING (true);

CREATE POLICY "Anyone can delete queue entries"
  ON queue_entries FOR DELETE
  USING (true);

-- RLS Policies for join_requests
CREATE POLICY "Anyone can view join requests"
  ON join_requests FOR SELECT
  USING (true);

CREATE POLICY "Anyone can create join requests"
  ON join_requests FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update join requests"
  ON join_requests FOR UPDATE
  USING (true);

CREATE POLICY "Anyone can delete join requests"
  ON join_requests FOR DELETE
  USING (true);

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE participants;
ALTER PUBLICATION supabase_realtime ADD TABLE queue_entries;
ALTER PUBLICATION supabase_realtime ADD TABLE join_requests;

-- Function to reorder queue based on speaking mode
CREATE OR REPLACE FUNCTION reorder_queue(p_event_id UUID)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_speaking_mode speaking_mode;
  v_position INTEGER := 1;
  entry RECORD;
BEGIN
  -- Get speaking mode
  SELECT speaking_mode INTO v_speaking_mode
  FROM events WHERE id = p_event_id;

  IF v_speaking_mode = 'normal' THEN
    -- Normal mode: alternate between FLINTA and male
    -- First, FLINTA speakers who haven't spoken
    FOR entry IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'flinta'
        AND qe.has_spoken = false
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = entry.id;
      v_position := v_position + 1;
    END LOOP;

    -- Then, male speakers who haven't spoken
    FOR entry IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'male'
        AND qe.has_spoken = false
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = entry.id;
      v_position := v_position + 1;
    END LOOP;

  ELSIF v_speaking_mode = 'doppel' THEN
    -- Doppel mode: FLINTA first-time speakers, then male first-time speakers, then FLINTA repeat, then male repeat
    
    -- FLINTA first-time speakers
    FOR entry IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'flinta'
        AND qe.has_spoken = false
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = entry.id;
      v_position := v_position + 1;
    END LOOP;

    -- Male first-time speakers
    FOR entry IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'male'
        AND qe.has_spoken = false
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = entry.id;
      v_position := v_position + 1;
    END LOOP;

    -- FLINTA repeat speakers
    FOR entry IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'flinta'
        AND qe.has_spoken = true
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = entry.id;
      v_position := v_position + 1;
    END LOOP;

    -- Male repeat speakers
    FOR entry IN
      SELECT qe.id
      FROM queue_entries qe
      JOIN participants p ON qe.participant_id = p.id
      WHERE qe.event_id = p_event_id
        AND p.gender = 'male'
        AND qe.has_spoken = true
      ORDER BY qe.created_at
    LOOP
      UPDATE queue_entries SET position = v_position WHERE id = entry.id;
      v_position := v_position + 1;
    END LOOP;
  END IF;
END;
$$;
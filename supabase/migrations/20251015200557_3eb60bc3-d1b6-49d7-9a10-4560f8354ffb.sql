-- Create participant_notes table for private notepads
CREATE TABLE participant_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  content TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(participant_id, event_id)
);

-- Enable RLS
ALTER TABLE participant_notes ENABLE ROW LEVEL SECURITY;

-- Policy: Participants can only read their own notes
CREATE POLICY "Participants can read own notes"
  ON participant_notes FOR SELECT
  USING (participant_id = auth.uid());

-- Policy: Participants can insert their own notes
CREATE POLICY "Participants can insert own notes"
  ON participant_notes FOR INSERT
  WITH CHECK (participant_id = auth.uid());

-- Policy: Participants can update their own notes
CREATE POLICY "Participants can update own notes"
  ON participant_notes FOR UPDATE
  USING (participant_id = auth.uid());

-- Trigger to update timestamp
CREATE OR REPLACE FUNCTION update_participant_notes_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER participant_notes_updated_at
  BEFORE UPDATE ON participant_notes
  FOR EACH ROW
  EXECUTE FUNCTION update_participant_notes_timestamp();
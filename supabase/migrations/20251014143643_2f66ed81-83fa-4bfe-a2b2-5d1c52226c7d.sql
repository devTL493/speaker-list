-- Enable realtime for speaker_archive table
ALTER PUBLICATION supabase_realtime ADD TABLE speaker_archive;

-- Add passphrase column to participants for re-authentication
ALTER TABLE participants ADD COLUMN passphrase TEXT;
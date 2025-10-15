-- Add RLS policy to allow speakers to delete their own speaking requests

CREATE POLICY "Speakers can delete their own requests"
ON speaking_requests
FOR DELETE
USING (
  participant_id IN (
    SELECT id FROM participants WHERE id = participant_id
  )
);
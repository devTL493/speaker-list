-- Allow updates to events table for timer configuration and debate management
CREATE POLICY "Anyone can update events"
ON events
FOR UPDATE
USING (true)
WITH CHECK (true);
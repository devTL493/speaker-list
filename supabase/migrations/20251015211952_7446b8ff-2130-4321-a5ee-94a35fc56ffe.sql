-- Simplify participant_notes RLS policy to match application architecture
-- The current policy has a redundant self-referencing pattern that could cause performance issues
-- Since the application uses custom session tokens (not Supabase Auth) and other tables use open access,
-- we'll simplify this to be consistent with the rest of the application

DROP POLICY IF EXISTS "Participants can manage their own notes" ON participant_notes;

-- Create simplified policy with open access (consistent with queue_entries, speaking_requests, etc.)
CREATE POLICY "Anyone can manage participant notes" ON participant_notes
FOR ALL
USING (true)
WITH CHECK (true);
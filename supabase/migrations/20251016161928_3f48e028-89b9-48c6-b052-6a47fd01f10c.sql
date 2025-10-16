-- Fix RLS warning: participant_sessions should only be accessed via SECURITY DEFINER functions
-- Add explicit policies to document this is intentional

-- Deny direct SELECT access (sessions are verified through verify_session_token function)
CREATE POLICY "Sessions only accessible via secure functions"
ON participant_sessions
FOR SELECT
USING (false);

-- Deny direct INSERT access (sessions are created through join functions)
CREATE POLICY "Sessions only created via secure functions"
ON participant_sessions
FOR INSERT
WITH CHECK (false);

-- Deny direct UPDATE/DELETE access
CREATE POLICY "Sessions only modified via secure functions"
ON participant_sessions
FOR UPDATE
USING (false);

CREATE POLICY "Sessions only deleted via secure functions"
ON participant_sessions
FOR DELETE
USING (false);
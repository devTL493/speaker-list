-- Fix Critical Security Issues: Remove plaintext passwords and restrict session token access

-- Step 1: Drop plaintext password columns
-- These are no longer needed since we're using hashed versions
ALTER TABLE events DROP COLUMN IF EXISTS host_password;
ALTER TABLE participants DROP COLUMN IF EXISTS passphrase;

-- Step 2: Make host_password_hash NOT NULL for events
-- All events must have a password hash
ALTER TABLE events ALTER COLUMN host_password_hash SET NOT NULL;

-- Step 3: Remove overly permissive session token RLS policy
-- Session tokens should not be directly readable by clients
-- They are only validated by SECURITY DEFINER functions
DROP POLICY IF EXISTS "Anyone can read their own session" ON participant_sessions;

-- Session tokens are now only accessible through:
-- 1. SECURITY DEFINER functions (verify_session_token, verify_host_by_token)
-- 2. The application stores them in localStorage after authentication
-- 3. No direct SELECT access prevents token theft attacks
-- Remove the public SELECT policy on the 'events' table that exposes host_password_hash.
-- The frontend already uses the 'events_public' view which excludes sensitive fields.
DROP POLICY IF EXISTS "Public can view active events basic info" ON public.events;
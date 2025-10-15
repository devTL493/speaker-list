-- Fix search path security issue in update_participant_notes_timestamp function
CREATE OR REPLACE FUNCTION update_participant_notes_timestamp()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
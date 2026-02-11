
CREATE OR REPLACE FUNCTION public.reset_participant_passphrase(
  p_event_id uuid,
  p_session_token text,
  p_participant_id uuid,
  p_new_passphrase text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
    RAISE EXCEPTION 'Only hosts can reset passphrases';
  END IF;

  IF p_new_passphrase IS NULL OR length(trim(p_new_passphrase)) < 4 THEN
    RAISE EXCEPTION 'Passphrase must be at least 4 characters';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM participants
    WHERE id = p_participant_id AND event_id = p_event_id
  ) THEN
    RAISE EXCEPTION 'Participant not found in this event';
  END IF;

  UPDATE participants
  SET passphrase_hash = crypt(p_new_passphrase, gen_salt('bf', 10))
  WHERE id = p_participant_id AND event_id = p_event_id;
END;
$$;

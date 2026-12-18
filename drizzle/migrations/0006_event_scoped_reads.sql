-- Event-scoped read functions: callers get one event's rows, never the whole table.
CREATE OR REPLACE FUNCTION public.get_event_queue(p_event_id uuid)
RETURNS TABLE(id uuid, participant_id uuid, "position" integer, has_spoken boolean, is_speaking boolean, created_at timestamptz, participant_name text, participant_gender public.gender_type)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT qe.id, qe.participant_id, qe.position, qe.has_spoken, qe.is_speaking, qe.created_at, p.name, p.gender
  FROM public.queue_entries qe
  JOIN public.participants p ON p.id = qe.participant_id
  WHERE qe.event_id = p_event_id
  ORDER BY qe.position, qe.created_at, qe.id;
$$;

CREATE OR REPLACE FUNCTION public.get_event_archive(p_event_id uuid)
RETURNS TABLE(id uuid, participant_id uuid, spoke_at timestamptz, participant_name text, participant_gender public.gender_type)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT sa.id, sa.participant_id, sa.spoke_at, p.name, p.gender
  FROM public.speaker_archive sa
  JOIN public.participants p ON p.id = sa.participant_id
  WHERE sa.event_id = p_event_id
  ORDER BY sa.spoke_at DESC, sa.id;
$$;

CREATE OR REPLACE FUNCTION public.get_event_speaking_requests(p_event_id uuid)
RETURNS TABLE(id uuid, participant_id uuid, created_at timestamptz, participant_name text, participant_gender public.gender_type)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT sr.id, sr.participant_id, sr.created_at, p.name, p.gender
  FROM public.speaking_requests sr
  JOIN public.participants p ON p.id = sr.participant_id
  WHERE sr.event_id = p_event_id AND sr.status = 'pending'
  ORDER BY sr.created_at, sr.id;
$$;

CREATE OR REPLACE FUNCTION public.get_event_participants(p_event_id uuid)
RETURNS TABLE(id uuid, event_id uuid, name text, gender public.gender_type, role public.participant_role, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.id, p.event_id, p.name, p.gender, p.role, p.created_at
  FROM public.participants p
  WHERE p.event_id = p_event_id
  ORDER BY p.created_at, p.id;
$$;

CREATE OR REPLACE FUNCTION public.get_event_active_timer(p_event_id uuid)
RETURNS TABLE(id uuid, participant_id uuid, started_at timestamptz, elapsed_seconds integer, is_active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT st.id, st.participant_id, st.started_at, st.elapsed_seconds, st.is_active
  FROM public.speaker_timers st
  WHERE st.event_id = p_event_id AND st.is_active = true
  ORDER BY st.started_at DESC, st.id
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_event_queue(uuid), public.get_event_archive(uuid), public.get_event_speaking_requests(uuid), public.get_event_participants(uuid), public.get_event_active_timer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_event_queue(uuid), public.get_event_archive(uuid), public.get_event_speaking_requests(uuid), public.get_event_participants(uuid), public.get_event_active_timer(uuid) TO anon, authenticated, service_role;

-- Speaking requests and participants now ring the event's change signal too,
-- because viewers can no longer listen to row changes on these tables.
DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['speaking_requests', 'participants'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_doorbell_insert', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_doorbell_update', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_doorbell_delete', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT ON public.%I REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_event_doorbell()', t || '_doorbell_insert', t);
    EXECUTE format('CREATE TRIGGER %I AFTER UPDATE ON public.%I REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_event_doorbell()', t || '_doorbell_update', t);
    EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON public.%I REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_event_doorbell()', t || '_doorbell_delete', t);
  END LOOP;
END;
$do$;

-- Remove the "anyone can read everything" rules and direct table reads.
DROP POLICY IF EXISTS "Anyone can view speaking requests" ON public.speaking_requests;
DROP POLICY IF EXISTS "Anyone can view participants" ON public.participants;
DROP POLICY IF EXISTS "Anyone can view queue entries" ON public.queue_entries;
DROP POLICY IF EXISTS "Anyone can view speaker timers" ON public.speaker_timers;
DROP POLICY IF EXISTS "Anyone can view speaker archive" ON public.speaker_archive;

REVOKE SELECT ON public.speaking_requests, public.participants, public.queue_entries, public.speaker_timers, public.speaker_archive FROM anon, authenticated;
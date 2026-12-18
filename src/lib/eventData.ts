import { supabase } from "@/integrations/supabase/client";

// Event data is read only through backend functions that return one event's rows.
// The tables themselves are not readable from the browser.

type Gender = "male" | "flinta";

export async function fetchQueueEntries(eventId: string) {
  const { data, error } = await supabase.rpc("get_event_queue", { p_event_id: eventId });
  return {
    error,
    data: error
      ? null
      : (data ?? []).map((row) => ({
          id: row.id,
          position: row.position,
          has_spoken: row.has_spoken,
          is_speaking: row.is_speaking,
          participant: { id: row.participant_id, name: row.participant_name, gender: row.participant_gender as Gender },
        })),
  };
}

export async function fetchArchiveEntries(eventId: string) {
  const { data, error } = await supabase.rpc("get_event_archive", { p_event_id: eventId });
  return {
    error,
    data: error
      ? null
      : (data ?? []).map((row) => ({
          id: row.id,
          participant_id: row.participant_id,
          spoke_at: row.spoke_at,
          participant: { name: row.participant_name, gender: row.participant_gender as Gender },
        })),
  };
}

// Pending speaking requests, oldest first.
export async function fetchPendingRequests(eventId: string) {
  const { data, error } = await supabase.rpc("get_event_speaking_requests", { p_event_id: eventId });
  return {
    error,
    data: error
      ? null
      : (data ?? []).map((row) => ({
          id: row.id,
          created_at: row.created_at,
          participant: { id: row.participant_id, name: row.participant_name, gender: row.participant_gender as Gender },
        })),
  };
}

export async function fetchParticipants(eventId: string) {
  const { data, error } = await supabase.rpc("get_event_participants", { p_event_id: eventId });
  return { error, data: error ? null : data ?? [] };
}

export async function fetchParticipant(eventId: string, participantId: string) {
  const { data, error } = await fetchParticipants(eventId);
  return { error, data: data?.find((p) => p.id === participantId) ?? null };
}

export async function fetchActiveTimer(eventId: string) {
  const { data, error } = await supabase.rpc("get_event_active_timer", { p_event_id: eventId });
  return { error, data: error ? null : data?.[0] ?? null };
}

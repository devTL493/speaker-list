import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { subscribeEventDoorbell, type DoorbellStatus } from "@/lib/eventDoorbell";

export type LiveQueueEntry = {
  id: string;
  position: number;
  is_speaking: boolean;
  participant: { id: string; name: string; gender: "male" | "flinta" };
};

async function fetchLiveEvent(eventId: string) {
  const [event, queue, timer] = await Promise.all([
    supabase.from("events_public").select("*").eq("id", eventId).maybeSingle(),
    supabase
      .from("queue_entries")
      .select("id, position, is_speaking, participant:participants(id, name, gender)")
      .eq("event_id", eventId)
      .order("position")
      .order("created_at")
      .order("id"),
    supabase
      .from("speaker_timers")
      .select("id, participant_id, started_at, elapsed_seconds")
      .eq("event_id", eventId)
      .eq("is_active", true)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (event.error) throw event.error;
  if (queue.error) throw queue.error;
  if (timer.error) throw timer.error;
  return {
    event: event.data,
    queue: (queue.data ?? []) as unknown as LiveQueueEntry[],
    timer: timer.data,
  };
}

// Read-only live view of one event: reloads the moment the backend signals a change,
// after a reconnect and when the tab becomes visible again.
export function useLiveEvent(eventId: string | undefined) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<DoorbellStatus>("connecting");
  const queryKey = ["live-event", eventId];

  const query = useQuery({
    queryKey,
    queryFn: () => fetchLiveEvent(eventId!),
    enabled: !!eventId,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: 30_000, // safety net if a signal is ever missed
    staleTime: 0,
  });

  useEffect(() => {
    if (!eventId) return;
    return subscribeEventDoorbell(
      eventId,
      () => queryClient.invalidateQueries({ queryKey: ["live-event", eventId] }),
      setStatus,
    );
  }, [eventId, queryClient]);

  return { ...query, status };
}

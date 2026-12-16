import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The backend sends a data-free "changed" signal on the topic `event:<id>` whenever an
// event's speaker list, timers, history or timer settings change. Every viewer can hear it,
// joined or not, so listeners simply reload what they show.

export type DoorbellStatus = "connecting" | "live" | "offline";

type Room = {
  channel: RealtimeChannel;
  onChange: Set<() => void>;
  onStatus: Set<(status: DoorbellStatus) => void>;
  status: DoorbellStatus;
  wasLive: boolean;
  closeTimer: ReturnType<typeof setTimeout> | null;
};

const rooms = new Map<string, Room>();

function openRoom(eventId: string): Room {
  const room: Room = {
    channel: null as unknown as RealtimeChannel,
    onChange: new Set(),
    onStatus: new Set(),
    status: "connecting",
    wasLive: false,
    closeTimer: null,
  };
  const setStatus = (status: DoorbellStatus) => {
    room.status = status;
    room.onStatus.forEach((listener) => listener(status));
  };
  room.channel = supabase
    .channel(`event:${eventId}`, { config: { private: true } })
    .on("broadcast", { event: "changed" }, () => {
      room.onChange.forEach((listener) => listener());
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setStatus("live");
        // Signals sent while disconnected are not replayed, so reload after a reconnect.
        if (room.wasLive) room.onChange.forEach((listener) => listener());
        room.wasLive = true;
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setStatus("offline");
      }
    });
  rooms.set(eventId, room);
  return room;
}

// One shared connection per event and page; returns the function that stops listening.
export function subscribeEventDoorbell(
  eventId: string,
  onChange: () => void,
  onStatus?: (status: DoorbellStatus) => void,
): () => void {
  const room = rooms.get(eventId) ?? openRoom(eventId);
  if (room.closeTimer) {
    clearTimeout(room.closeTimer);
    room.closeTimer = null;
  }
  room.onChange.add(onChange);
  if (onStatus) {
    room.onStatus.add(onStatus);
    onStatus(room.status);
  }

  return () => {
    room.onChange.delete(onChange);
    if (onStatus) room.onStatus.delete(onStatus);
    if (room.onChange.size > 0) return;
    // Wait a moment before leaving so a quick re-mount reuses the connection.
    room.closeTimer = setTimeout(() => {
      if (room.onChange.size > 0) return;
      rooms.delete(eventId);
      supabase.removeChannel(room.channel);
    }, 1000);
  };
}

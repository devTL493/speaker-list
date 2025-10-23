import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

interface SpeakerTimerProps {
  eventId: string;
  speakerTimeLimit: number | null;
  warningThresholdSeconds: number;
}

export const SpeakerTimer = ({
  eventId,
  speakerTimeLimit,
  warningThresholdSeconds,
}: SpeakerTimerProps) => {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    // Fetch current timer state
    const fetchTimerState = async () => {
      const { data: timerData, error } = await supabase
        .from("speaker_timers")
        .select("*")
        .eq("event_id", eventId)
        .eq("is_active", true)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error("SpeakerTimer: Failed to fetch timer state", error);
      // First check if there's anyone in the queue
      const { data: queueData } = await supabase
        .from("queue_entries")
        .select("id")
        .eq("event_id", eventId);
      
      if (!queueData || queueData.length === 0) {
        console.log("SpeakerTimer: Queue is empty, deactivating timer");
        setIsActive(false);
        setElapsedSeconds(0);
        return;
      }
      
      const { data: timerData, error } = await supabase
        .from("speaker_timers")
        .select("*")
        .eq("event_id", eventId)
        .eq("is_active", true)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error("SpeakerTimer: Failed to fetch timer state", error);
        setIsActive(false);
        setElapsedSeconds(0);
        return;
      }

      console.log("SpeakerTimer: Fetched timer state:", timerData);

      if (timerData) {
        setIsActive(true);
        const baseElapsed = timerData.elapsed_seconds ?? 0;
        const startedAt = timerData.started_at
          ? new Date(timerData.started_at).getTime()
          : null;
        const elapsedSinceStart = startedAt
          ? Math.floor((Date.now() - startedAt) / 1000)
          : 0;
        const elapsed = baseElapsed + elapsedSinceStart;
        setElapsedSeconds(elapsed);
      } else {
        console.log("SpeakerTimer: No active timer found - STOPPING TIMER");
        setIsActive(false);
        setElapsedSeconds(0);
      }
    };

    fetchTimerState();

    // Subscribe to timer changes
    const channel = supabase
      .channel(`speaker-timer-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaker_timers",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("SpeakerTimer: Database change detected:", payload.eventType);
          if (payload.eventType === 'DELETE' || payload.eventType === 'UPDATE') {
            console.log("SpeakerTimer: Timer deleted/updated, refetching state");
          }
          fetchTimerState();
        }
      )
      .subscribe();

    // Also subscribe to queue changes to detect when it becomes empty
    const queueChannel = supabase
      .channel(`speaker-timer-queue-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "queue_entries",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          console.log("SpeakerTimer: Queue entry deleted, refetching");
          fetchTimerState();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(queueChannel);
    };
  }, [eventId]);

  useEffect(() => {
    if (!isActive) {
      console.log("SpeakerTimer: Interval cleared, timer not active");
      return;
    }

    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    // Safety check every 5 seconds to ensure we're still in sync with DB
    const safetyCheck = setInterval(async () => {
      const { data } = await supabase
        .from("speaker_timers")
        .select("id")
        .eq("event_id", eventId)
        .eq("is_active", true)
        .maybeSingle();
      
      if (!data) {
        console.log("SpeakerTimer: Safety check - no active timer, forcing stop");
        setIsActive(false);
        setElapsedSeconds(0);
      }
    }, 5000);

    return () => {
      clearInterval(interval);
      clearInterval(safetyCheck);
    };
  }, [isActive, eventId]);

  // Show configuration error if speaker time limit is not set
  if (!speakerTimeLimit) {
    return (
      <div className="flex items-center gap-2">
        <Timer className="h-5 w-5 text-destructive" />
        <div className="flex flex-col items-center">
          <span className="text-xs text-destructive">
            Redezeit nicht konfiguriert
          </span>
          <span className="text-xl font-bold tabular-nums text-destructive">
            --:--
          </span>
        </div>
      </div>
    );
  }

  // Calculate remaining time (countdown from limit)
  const remainingSeconds = speakerTimeLimit - elapsedSeconds;
  const displaySeconds = isActive ? remainingSeconds : speakerTimeLimit;
  const minutes = Math.floor(Math.abs(displaySeconds) / 60);
  const seconds = Math.abs(displaySeconds) % 60;

  const isWarning =
    isActive &&
    displaySeconds <= warningThresholdSeconds &&
    displaySeconds > 0;
  const isOvertime = isActive && displaySeconds < 0;

  return (
    <div className="flex items-center gap-2">
      <Timer className="h-5 w-5" />
      <div className="flex flex-col items-center">
        <span className="text-xs text-muted-foreground">
          {isActive ? "Redezeit" : "Wartet auf aktiven Redner"}
        </span>
        <span
          className={cn(
            "text-xl font-bold tabular-nums",
            isWarning && "text-warning animate-pulse",
            isOvertime && "text-destructive animate-[flash-red_0.5s_ease-in-out_infinite]"
          )}
        >
          {isOvertime && "-"}
          {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
        </span>
      </div>
    </div>
  );
};

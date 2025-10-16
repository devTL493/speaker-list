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
      // First check if there's anyone in the queue
      const { data: queueData } = await supabase
        .from("queue_entries")
        .select("id")
        .eq("event_id", eventId)
        .maybeSingle();
      
      if (!queueData) {
        console.log("SpeakerTimer: Queue is empty, deactivating timer");
        setIsActive(false);
        setElapsedSeconds(0);
        return;
      }
      
      // Then fetch active timer
      const { data: timerData } = await supabase
        .from("speaker_timers")
        .select("*")
        .eq("event_id", eventId)
        .eq("is_active", true)
        .maybeSingle();

      console.log("SpeakerTimer: Fetched timer state:", timerData);

      if (timerData) {
        setIsActive(true);
        const elapsed =
          timerData.elapsed_seconds +
          Math.floor((Date.now() - new Date(timerData.started_at).getTime()) / 1000);
        setElapsedSeconds(elapsed);
      } else {
        console.log("SpeakerTimer: No active timer found");
        setIsActive(false);
        setElapsedSeconds(0);
      }
    };

    fetchTimerState();

    // Subscribe to timer changes
    const channel = supabase
      .channel("speaker-timer-changes")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaker_timers",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          fetchTimerState();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  useEffect(() => {
    if (!isActive) return;

    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [isActive]);

  if (!isActive) return null;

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
  const minutes = Math.floor(Math.abs(remainingSeconds) / 60);
  const seconds = Math.abs(remainingSeconds) % 60;

  const isWarning =
    remainingSeconds <= warningThresholdSeconds &&
    remainingSeconds > 0;
  const isOvertime = remainingSeconds < 0;

  return (
    <div className="flex items-center gap-2">
      <Timer className="h-5 w-5" />
      <div className="flex flex-col items-center">
        <span className="text-xs text-muted-foreground">
          Redezeit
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

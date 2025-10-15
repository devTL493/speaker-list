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
      const { data } = await supabase
        .from("speaker_timers")
        .select("*")
        .eq("event_id", eventId)
        .eq("is_active", true)
        .maybeSingle();

      if (data) {
        setIsActive(true);
        const elapsed =
          data.elapsed_seconds +
          Math.floor((Date.now() - new Date(data.started_at).getTime()) / 1000);
        setElapsedSeconds(elapsed);
      } else {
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

  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;

  const isWarning =
    speakerTimeLimit &&
    elapsedSeconds >= speakerTimeLimit - warningThresholdSeconds &&
    elapsedSeconds < speakerTimeLimit;
  const isOvertime = speakerTimeLimit && elapsedSeconds >= speakerTimeLimit;

  return (
    <div className="flex items-center gap-2">
      <Timer className="h-4 w-4" />
      <span
        className={cn(
          "text-lg font-bold tabular-nums",
          isWarning && "text-warning animate-pulse",
          isOvertime && "text-destructive animate-[flash-red_0.5s_ease-in-out_infinite]"
        )}
      >
        {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
      </span>
    </div>
  );
};

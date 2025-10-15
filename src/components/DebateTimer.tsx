import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

interface DebateTimerProps {
  totalMinutes: number;
  warningThresholdSeconds: number;
  debateStartedAt: string;
  eventId: string;
}

export const DebateTimer = ({
  totalMinutes,
  warningThresholdSeconds,
  debateStartedAt,
  eventId,
}: DebateTimerProps) => {
  const [remainingSeconds, setRemainingSeconds] = useState(totalMinutes * 60);
  const [anySpeakerActive, setAnySpeakerActive] = useState(false);

  // Track if any speaker is currently active
  useEffect(() => {
    const fetchSpeakerStatus = async () => {
      const { data } = await supabase
        .from("speaker_timers")
        .select("is_active")
        .eq("event_id", eventId)
        .eq("is_active", true)
        .maybeSingle();
      
      setAnySpeakerActive(!!data);
    };

    fetchSpeakerStatus();

    const channel = supabase
      .channel(`debate-timer-speaker-check-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaker_timers",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          fetchSpeakerStatus();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  // Update countdown based on speaker activity
  useEffect(() => {
    if (!anySpeakerActive) {
      // Show full time, don't countdown
      setRemainingSeconds(totalMinutes * 60);
      return;
    }

    // Start countdown from debate_started_at
    const updateTimer = () => {
      const elapsed = Math.floor(
        (Date.now() - new Date(debateStartedAt).getTime()) / 1000
      );
      const remaining = totalMinutes * 60 - elapsed;
      setRemainingSeconds(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [anySpeakerActive, debateStartedAt, totalMinutes]);

  const minutes = Math.floor(Math.abs(remainingSeconds) / 60);
  const seconds = Math.abs(remainingSeconds) % 60;
  const isWarning = remainingSeconds <= warningThresholdSeconds && remainingSeconds > 0;
  const isOvertime = remainingSeconds <= 0;

  return (
    <div className="flex items-center gap-2">
      <Timer className="h-5 w-5" />
      <div className="flex flex-col items-center">
        <span className="text-xs text-muted-foreground">
          {anySpeakerActive ? "Debate Zeit" : "Wartet auf ersten Redner"}
        </span>
        <span
          className={cn(
            "text-xl font-bold tabular-nums",
            !anySpeakerActive && "text-muted-foreground",
            isWarning && anySpeakerActive && "text-warning animate-pulse",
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

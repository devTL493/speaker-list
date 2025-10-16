import { useEffect, useState } from "react";
import { Timer, Play, Pause } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface DebateTimerProps {
  totalMinutes: number;
  warningThresholdSeconds: number;
  debateStartedAt: string;
  actualDebateStartTime: string | null;
  debatePaused: boolean;
  accumulatedPause: number;
  eventId: string;
  isHost: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
}

export const DebateTimer = ({
  totalMinutes,
  warningThresholdSeconds,
  debateStartedAt,
  actualDebateStartTime,
  debatePaused,
  accumulatedPause,
  eventId,
  isHost,
  onStart,
  onPause,
  onResume,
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

  // Continuous countdown from when first speaker starts
  // NOTE: Timer continues regardless of queue state (empty or not)
  // It only depends on actualDebateStartTime which persists in the database
  useEffect(() => {
    console.log("DebateTimer: Props changed", {
      actualDebateStartTime,
      debatePaused,
      totalMinutes,
      accumulatedPause
    });
    
    // If debate hasn't actually started yet (no speaker has begun), show full time
    if (!actualDebateStartTime) {
      console.log("DebateTimer: actualDebateStartTime is null, showing full time");
      setRemainingSeconds(totalMinutes * 60);
      return;
    }

    console.log("DebateTimer: Timer running with actualDebateStartTime:", actualDebateStartTime);

    // If paused, don't update timer
    if (debatePaused) {
      console.log("DebateTimer: Timer paused");
      return;
    }

    const updateTimer = () => {
      const elapsed = Math.floor(
        (Date.now() - new Date(actualDebateStartTime).getTime()) / 1000
      ) - accumulatedPause;
      const remaining = totalMinutes * 60 - elapsed;
      setRemainingSeconds(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [actualDebateStartTime, totalMinutes, debatePaused, accumulatedPause]);

  const minutes = Math.floor(Math.abs(remainingSeconds) / 60);
  const seconds = Math.abs(remainingSeconds) % 60;
  const isWarning = remainingSeconds <= warningThresholdSeconds && remainingSeconds > 0;
  const isOvertime = remainingSeconds <= 0;

  return (
    <div className="flex items-center gap-2">
      {isHost && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => {
                  console.log("DebateTimer: Play button clicked", {
                    actualDebateStartTime,
                    debatePaused,
                    action: !actualDebateStartTime ? 'start' : debatePaused ? 'resume' : 'already-running'
                  });
                  
                  if (!actualDebateStartTime) {
                    onStart();
                  } else if (debatePaused) {
                    onResume();
                  } else {
                    console.warn("DebateTimer: Button clicked but timer already running");
                  }
                }}
                disabled={!isHost || (actualDebateStartTime && !debatePaused)}
              >
                <Play className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {!actualDebateStartTime ? "Debate starten" : debatePaused ? "Fortsetzen" : "Läuft"}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      
      <Timer className="h-5 w-5" />
      <div className="flex flex-col items-center">
        <span className="text-xs text-muted-foreground">
          {debatePaused ? "Debate pausiert" : !actualDebateStartTime ? "Wartet auf ersten Redner" : "Debate Zeit"}
        </span>
        <span
          className={cn(
            "text-xl font-bold tabular-nums",
            !actualDebateStartTime && "text-muted-foreground",
            debatePaused && "text-warning",
            isWarning && actualDebateStartTime && !debatePaused && "text-warning animate-pulse",
            isOvertime && !debatePaused && "text-destructive animate-[flash-red_0.5s_ease-in-out_infinite]"
          )}
        >
          {isOvertime && "-"}
          {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
        </span>
      </div>
      
      {isHost && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={onPause}
                disabled={!actualDebateStartTime || debatePaused}
              >
                <Pause className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {!actualDebateStartTime ? "Noch nicht gestartet" : debatePaused ? "Bereits pausiert" : "Pausieren"}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </div>
  );
};

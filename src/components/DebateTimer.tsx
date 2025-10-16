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
  debatePauseTime: string | null;
  eventId: string;
  isHost: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
}

type DebateTimerState = {
  actualDebateStartTime: string | null;
  debatePaused: boolean;
  accumulatedPause: number;
};

export const DebateTimer = ({
  totalMinutes,
  warningThresholdSeconds,
  debateStartedAt,
  actualDebateStartTime,
  debatePaused,
  accumulatedPause,
  debatePauseTime,
  eventId,
  isHost,
  onStart,
  onPause,
  onResume,
}: DebateTimerProps) => {
  const [remainingSeconds, setRemainingSeconds] = useState(totalMinutes * 60);
  const [anySpeakerActive, setAnySpeakerActive] = useState(false);
  const [timerState, setTimerState] = useState<DebateTimerState>({
    actualDebateStartTime,
    debatePaused,
    accumulatedPause: accumulatedPause ?? 0,
  });

  const effectiveStartTime = timerState.actualDebateStartTime;
  const effectivePaused = timerState.debatePaused;
  const effectiveAccumulatedPause = timerState.accumulatedPause || 0;

  // Ensure local timer state stays in sync with incoming props (e.g. on initial render)
  useEffect(() => {
    setTimerState({
      actualDebateStartTime,
      debatePaused,
      accumulatedPause: accumulatedPause ?? 0,
    });
  }, [actualDebateStartTime, debatePaused, accumulatedPause]);

  // Load debate timer state directly from Supabase to avoid stale props and subscribe for updates
  useEffect(() => {
    const fetchTimerState = async () => {
      const { data, error } = await supabase
        .from("events_public")
        .select(
          "actual_debate_start_time, debate_paused, debate_accumulated_pause"
        )
        .eq("id", eventId)
        .maybeSingle();

      if (error) {
        console.error("DebateTimer: Failed to fetch timer state", error);
        return;
      }

      if (data) {
        setTimerState({
          actualDebateStartTime: data.actual_debate_start_time,
          debatePaused: data.debate_paused,
          accumulatedPause: data.debate_accumulated_pause || 0,
        });
      }
    };

    fetchTimerState();

    const channel = supabase
      .channel(`debate-timer-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "events",
          filter: `id=eq.${eventId}`,
        },
        (payload) => {
          const newState = payload.new as {
            actual_debate_start_time?: string | null;
            debate_paused?: boolean | null;
            debate_accumulated_pause?: number | null;
          };

          setTimerState((current) => ({
            actualDebateStartTime:
              newState.actual_debate_start_time ?? current.actualDebateStartTime,
            debatePaused: newState.debate_paused ?? current.debatePaused,
            accumulatedPause:
              newState.debate_accumulated_pause ?? current.accumulatedPause,
          }));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  // Ensure local timer state stays in sync with incoming props (e.g. on initial render)
  useEffect(() => {
    setTimerState({
      actualDebateStartTime,
      debatePaused,
      accumulatedPause: accumulatedPause ?? 0,
      debatePauseTime: debatePauseTime ?? null,
    });
  }, [actualDebateStartTime, debatePaused, accumulatedPause, debatePauseTime]);

  // Load debate timer state directly from Supabase to avoid stale props and subscribe for updates
  useEffect(() => {
    const fetchTimerState = async () => {
      const { data, error } = await supabase
        .from("events_public")
        .select(
          "actual_debate_start_time, debate_paused, debate_accumulated_pause, debate_pause_time"
        )
        .eq("id", eventId)
        .maybeSingle();

      if (error) {
        console.error("DebateTimer: Failed to fetch timer state", error);
        return;
      }

      if (data) {
        setTimerState({
          actualDebateStartTime: data.actual_debate_start_time,
          debatePaused: data.debate_paused,
          accumulatedPause: data.debate_accumulated_pause || 0,
          debatePauseTime: data.debate_pause_time ?? null,
        });
      }
    };

    fetchTimerState();

    const channel = supabase
      .channel(`debate-timer-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "events",
          filter: `id=eq.${eventId}`,
        },
        (payload) => {
          const newState = payload.new as {
            actual_debate_start_time?: string | null;
            debate_paused?: boolean | null;
            debate_accumulated_pause?: number | null;
            debate_pause_time?: string | null;
          };

          setTimerState((current) => ({
            actualDebateStartTime:
              newState.actual_debate_start_time ?? current.actualDebateStartTime,
            debatePaused: newState.debate_paused ?? current.debatePaused,
            accumulatedPause:
              newState.debate_accumulated_pause ?? current.accumulatedPause,
            debatePauseTime: newState.debate_pause_time ?? current.debatePauseTime,
          }));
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
    console.log("DebateTimer: Timer state changed", {
      actualDebateStartTime: effectiveStartTime,
      debatePaused: effectivePaused,
      totalMinutes,
      accumulatedPause: effectiveAccumulatedPause,
    });

    // If debate hasn't actually started yet (no speaker has begun), show full time
    if (!effectiveStartTime) {
      console.log("DebateTimer: actualDebateStartTime is null, showing full time");
      setRemainingSeconds(totalMinutes * 60);
      return;
    }

    console.log(
      "DebateTimer: Timer running with actualDebateStartTime:",
      effectiveStartTime
    );

    // If paused, don't update timer
    if (effectivePaused) {
      console.log("DebateTimer: Timer paused");
      return;
    }

    const updateTimer = () => {
      const elapsed = Math.floor(
        (Date.now() - new Date(effectiveStartTime).getTime()) / 1000
      ) - effectiveAccumulatedPause;
      const remaining = totalMinutes * 60 - elapsed;
      setRemainingSeconds(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [effectiveStartTime, totalMinutes, effectivePaused, effectiveAccumulatedPause]);

  const minutes = Math.floor(Math.abs(remainingSeconds) / 60);
  const seconds = Math.abs(remainingSeconds) % 60;
  const isWarning =
    remainingSeconds <= warningThresholdSeconds && remainingSeconds > 0;
  const isOvertime = remainingSeconds <= 0;

  const handlePlayClick = () => {
    console.log("DebateTimer: Play button clicked", {
      actualDebateStartTime: effectiveStartTime,
      debatePaused: effectivePaused,
      action: !effectiveStartTime
        ? "start"
        : effectivePaused
        ? "resume"
        : "already-running",
    });

    if (!effectiveStartTime) {
      onStart();
    } else if (effectivePaused) {
      onResume();
    } else {
      console.warn("DebateTimer: Button clicked but timer already running");
    }
  };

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
                onClick={handlePlayClick}
                disabled={!isHost || (effectiveStartTime && !effectivePaused)}
              >
                <Play className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {!effectiveStartTime
                ? "Debate starten"
                : effectivePaused
                ? "Fortsetzen"
                : "Läuft"}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}

      <Timer className="h-5 w-5" />
      <div className="flex flex-col items-center">
        <span className="text-xs text-muted-foreground">
          {effectivePaused
            ? "Debate pausiert"
            : !effectiveStartTime
            ? "Wartet auf ersten Redner"
            : "Debate Zeit"}
        </span>
        <span
          className={cn(
            "text-xl font-bold tabular-nums",
            !effectiveStartTime && "text-muted-foreground",
            effectivePaused && "text-warning",
            isWarning && effectiveStartTime && !effectivePaused && "text-warning animate-pulse",
            isOvertime && !effectivePaused &&
              "text-destructive animate-[flash-red_0.5s_ease-in-out_infinite]"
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
                disabled={!effectiveStartTime || effectivePaused}
              >
                <Pause className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {!effectiveStartTime
                ? "Noch nicht gestartet"
                : effectivePaused
                ? "Bereits pausiert"
                : "Pausieren"}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </div>
  );
};

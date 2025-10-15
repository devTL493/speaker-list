import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "@/lib/utils";

interface DebateTimerProps {
  totalMinutes: number;
  warningThresholdSeconds: number;
  startedAt: string | null;
}

export const DebateTimer = ({
  totalMinutes,
  warningThresholdSeconds,
  startedAt,
}: DebateTimerProps) => {
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  useEffect(() => {
    if (!startedAt) {
      setRemainingSeconds(totalMinutes * 60);
      return;
    }

    const updateTimer = () => {
      const elapsed = Math.floor(
        (Date.now() - new Date(startedAt).getTime()) / 1000
      );
      const remaining = totalMinutes * 60 - elapsed;
      setRemainingSeconds(remaining);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [startedAt, totalMinutes]);

  const minutes = Math.floor(Math.abs(remainingSeconds) / 60);
  const seconds = Math.abs(remainingSeconds) % 60;
  const isWarning = remainingSeconds <= warningThresholdSeconds && remainingSeconds > 0;
  const isOvertime = remainingSeconds <= 0;

  return (
    <div className="flex items-center gap-2">
      <Timer className="h-4 w-4" />
      <div className="flex flex-col items-center">
        <span className="text-xs text-muted-foreground">Debate Zeit</span>
        <span
          className={cn(
            "text-lg font-bold tabular-nums",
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

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Clock } from "lucide-react";

export const ClockDisplay = () => {
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex items-center gap-2 text-muted-foreground">
      <Clock className="h-4 w-4" />
      <span className="text-sm font-medium tabular-nums">
        {format(currentTime, "HH:mm:ss")}
      </span>
    </div>
  );
};

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Maximize, Minimize, Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PresentationThemeSwitcher } from "@/components/PresentationThemeSwitcher";
import { cn } from "@/lib/utils";
import { useLiveEvent } from "@/hooks/useLiveEvent";
import { debateRemainingSeconds, formatClock, speakerRemainingSeconds } from "@/lib/timers";
import {
  loadPresentationTheme,
  PRESENTATION_THEMES,
  savePresentationTheme,
} from "@/lib/presentationThemes";

const MODE_LABEL = { normal: "Normal Quotiert", doppel: "Doppelt Quotiert", einfach: "Einfach Quotiert" } as const;
const ROW_HEIGHT = 76; // px, one queue row including its gap on large screens

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export default function Presentation() {
  const { eventId } = useParams();
  const { data, isLoading, isError, status } = useLiveEvent(eventId);
  const now = useNow(250);
  const listRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ rows: 0, columns: 1 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [presentationTheme, setPresentationTheme] = useState(loadPresentationTheme);
  const activeTheme = PRESENTATION_THEMES.find((theme) => theme.id === presentationTheme) ?? PRESENTATION_THEMES[0];

  useEffect(() => {
    savePresentationTheme(presentationTheme);
  }, [presentationTheme]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const event = data?.event;
  useEffect(() => {
    if (event?.title) document.title = `${event.title} – Präsentation`;
  }, [event?.title]);

  // On large screens the list fills the free height in one or two columns; on phones it scrolls.
  const hasEvent = !!event;
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const measure = () => {
      const wide = window.innerWidth >= 1024;
      const fits = window.innerWidth >= 768;
      setLayout({
        rows: fits ? Math.max(1, Math.floor(el.clientHeight / ROW_HEIGHT)) : 0,
        columns: wide ? 2 : 1,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [hasEvent]);

  if (isLoading) {
    return (
      <div className={cn("min-h-dvh bg-background flex items-center justify-center", activeTheme.className)}>
        <p className="text-muted-foreground">Veranstaltung wird geladen...</p>
      </div>
    );
  }

  if (isError || !event) {
    return (
      <div className={cn("min-h-dvh bg-background flex items-center justify-center p-6 text-center", activeTheme.className)}>
        <p className="text-lg text-muted-foreground">Veranstaltung nicht gefunden</p>
      </div>
    );
  }

  const queue = data.queue;
  const current = queue.find((entry) => entry.is_speaking) ?? null;
  const upcoming = queue.filter((entry) => !entry.is_speaking);
  const warning = event.warning_threshold_seconds || 30;

  const debateRemaining = debateRemainingSeconds(event, now);
  const debateStarted = !!event.actual_debate_start_time;
  const debatePaused = !!event.debate_paused;

  const speakerLimit = event.speaker_time_seconds;
  const speakerRunning = !!data.timer && !!current;
  const speakerRemaining = speakerLimit ? speakerRemainingSeconds(speakerLimit, speakerRunning ? data.timer : null, now) : null;
  const debateStatus = debateRemaining === null
    ? ""
    : debatePaused
      ? "Debatte pausiert"
      : !debateStarted
        ? "Debatte noch nicht gestartet"
        : debateRemaining <= 0
          ? "Debattenzeit abgelaufen"
          : debateRemaining <= warning
            ? "Debattenzeit: Achtung"
            : "Debattenzeit";
  const speakerStatus = speakerRemaining === null
    ? ""
    : !speakerRunning
      ? "Redezeit bereit"
      : speakerRemaining <= 0
        ? "Redezeit abgelaufen"
        : speakerRemaining <= warning
          ? "Redezeit: Achtung"
          : "Redezeit";

  const capacity = layout.rows > 0 ? layout.rows * layout.columns : upcoming.length;
  const overflow = upcoming.length > capacity;
  const visible = overflow ? upcoming.slice(0, Math.max(0, capacity - 1)) : upcoming;
  const hiddenCount = upcoming.length - visible.length;

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => undefined);
  };

  return (
    <div
      data-testid="presentation-screen"
      data-presentation-theme={presentationTheme}
      className={cn("min-h-dvh md:h-dvh bg-background text-foreground flex flex-col md:overflow-hidden", activeTheme.className)}
    >
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b px-4 py-3 md:px-10 md:py-5">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold md:text-4xl">{event.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground md:text-lg">{MODE_LABEL[event.speaking_mode]}</p>
        </div>

        {debateRemaining !== null && (
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-muted-foreground md:text-sm">{debateStatus}</p>
            <p
              data-testid="debate-clock"
              className={cn(
                "text-3xl font-bold tabular-nums md:text-5xl",
                !debateStarted && "text-muted-foreground",
                debatePaused && "text-warning",
                debateStarted && !debatePaused && debateRemaining > 0 && debateRemaining <= warning && "text-warning",
                debateStarted && !debatePaused && debateRemaining <= 0 && "text-destructive",
              )}
            >
              {formatClock(debateRemaining)}
            </p>
          </div>
        )}

        <div className="flex items-center gap-2">
          <span
            className="flex items-center gap-2 text-xs text-muted-foreground md:text-sm"
            title={status === "live" ? "Live verbunden" : "Verbindung wird hergestellt"}
          >
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-full",
                status === "live" ? "bg-success" : status === "offline" ? "bg-destructive" : "bg-warning animate-pulse",
              )}
            />
            {status === "live" ? "Live" : status === "offline" ? "Getrennt" : "Verbinde..."}
          </span>
          <PresentationThemeSwitcher value={presentationTheme} onValueChange={setPresentationTheme} />
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Vollbild beenden" : "Vollbild"}
          >
            {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
          </Button>
        </div>
      </header>

      <section
        className={cn(
          "mx-4 mt-4 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border-2 px-5 py-4 md:mx-10 md:mt-6 md:px-8 md:py-6",
          current ? "border-primary bg-primary/10" : "border-border bg-muted/40",
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-medium uppercase tracking-wide text-primary md:text-lg">
            <Mic className="h-4 w-4 md:h-5 md:w-5" />
            Spricht gerade
          </p>
          <p
            data-testid="current-speaker"
            aria-live="polite"
            aria-atomic="true"
            className={cn(
              "mt-1 break-words font-bold leading-tight text-[clamp(1.75rem,6vw,5rem)]",
              !current && "text-muted-foreground",
            )}
          >
            {current ? current.participant.name : "Niemand"}
          </p>
        </div>
        {speakerRemaining !== null && (
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-muted-foreground md:text-sm">{speakerStatus}</p>
            <p
              data-testid="speaker-clock"
              className={cn(
                "font-bold tabular-nums leading-none text-[clamp(2.5rem,8vw,6.5rem)]",
                !speakerRunning && "text-muted-foreground",
                speakerRunning && speakerRemaining > 0 && speakerRemaining <= warning && "text-warning",
                speakerRunning && speakerRemaining <= 0 && "text-destructive",
              )}
            >
              {formatClock(speakerRemaining)}
            </p>
          </div>
        )}
      </section>

      <main className="flex min-h-0 flex-1 flex-col px-4 py-4 md:px-10 md:py-6">
        <p className="mb-3 text-sm font-medium uppercase tracking-wide text-muted-foreground md:text-lg">
          Als Nächstes{upcoming.length > 0 && ` · ${upcoming.length}`}
        </p>
        <div ref={listRef} className="min-h-0 flex-1">
          {upcoming.length === 0 ? (
            <p className="py-10 text-center text-lg text-muted-foreground md:text-2xl">Niemand in der Redeliste</p>
          ) : (
            <ol
              data-testid="upcoming-list"
              className="grid gap-3 md:grid-flow-col"
              style={
                layout.rows > 0
                  ? {
                      gridTemplateRows: `repeat(${Math.min(layout.rows, Math.ceil((visible.length + (overflow ? 1 : 0)) / layout.columns))}, minmax(0, 1fr))`,
                      gridAutoColumns: "minmax(0, 1fr)",
                    }
                  : undefined
              }
            >
              {visible.map((entry, index) => (
                <li key={entry.id} className="flex h-16 items-center gap-4 rounded-lg border-2 border-transparent bg-accent/50 px-4 md:px-6">
                  <span className="w-10 text-2xl font-bold tabular-nums text-muted-foreground md:text-3xl">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-xl font-semibold md:text-3xl">{entry.participant.name}</span>
                </li>
              ))}
              {overflow && (
                <li className="flex h-16 items-center rounded-lg border border-dashed px-4 text-xl text-muted-foreground md:px-6 md:text-2xl">
                  + {hiddenCount} weitere
                </li>
              )}
            </ol>
          )}
        </div>
      </main>
    </div>
  );
}

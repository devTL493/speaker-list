// Shared countdown maths for the debate and speaker timers. All results are whole seconds;
// a negative result means the time is used up.

export type DebateClock = {
  total_debate_time_minutes: number | null;
  actual_debate_start_time: string | null;
  debate_paused: boolean | null;
  debate_pause_time: string | null;
  debate_accumulated_pause: number | null;
};

export function debateRemainingSeconds(clock: DebateClock, nowMs: number): number | null {
  if (!clock.total_debate_time_minutes) return null;
  const total = clock.total_debate_time_minutes * 60;
  if (!clock.actual_debate_start_time) return total;
  const start = new Date(clock.actual_debate_start_time).getTime();
  // While paused the clock stands still at the moment the pause began.
  const until = clock.debate_paused && clock.debate_pause_time ? new Date(clock.debate_pause_time).getTime() : nowMs;
  const elapsed = Math.floor((until - start) / 1000) - (clock.debate_accumulated_pause || 0);
  return total - elapsed;
}

export function speakerRemainingSeconds(
  limitSeconds: number,
  timer: { started_at: string; elapsed_seconds: number | null } | null,
  nowMs: number,
): number {
  if (!timer) return limitSeconds;
  const sinceStart = Math.floor((nowMs - new Date(timer.started_at).getTime()) / 1000);
  return limitSeconds - ((timer.elapsed_seconds || 0) + sinceStart);
}

export function formatClock(seconds: number): string {
  const abs = Math.abs(seconds);
  const text = `${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  return seconds < 0 ? `-${text}` : text;
}

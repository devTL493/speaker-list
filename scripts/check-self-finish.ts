// Checks the "speaker marks themselves as finished" rule and the live change signal
// against the backend. Creates a throwaway event and deletes it again.
// Run: bun scripts/check-self-finish.ts
import { createClient } from "@supabase/supabase-js";

const url = process.env.VITE_SUPABASE_URL!;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const db = createClient(url, key);
const viewer = createClient(url, key);

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failed++;
};
const must = <T>(r: { data: T; error: any }): T => {
  if (r.error) throw r.error;
  return r.data;
};

const eventId = must(await db.rpc("create_event_secure", {
  p_title: "ZZ self-finish check", p_description: "", p_host_password: "check1234", p_speaking_mode: "einfach",
})) as string;
const host = must(await db.rpc("join_event_as_host", {
  p_event_id: eventId, p_name: "Host", p_gender: "flinta", p_password: "check1234",
})) as any;

try {
  const join = async (name: string, gender: "male" | "flinta") =>
    must(await db.rpc("join_event_as_speaker", { p_event_id: eventId, p_name: name, p_gender: gender })) as any;
  const anna = await join("Anna", "flinta");
  const ben = await join("Ben", "male");
  const cleo = await join("Cleo", "flinta");

  let rings = 0;
  await new Promise<void>((resolve, reject) => {
    viewer
      .channel(`event:${eventId}`, { config: { private: true } })
      .on("broadcast", { event: "changed" }, () => { rings++; })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") resolve();
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(`signal channel: ${status}`));
      });
  });

  for (const p of [ben, anna]) {
    must(await db.rpc("add_to_queue", { p_event_id: eventId, p_session_token: host.session_token, p_participant_id: p.participant_id }));
  }

  // Someone who is not on the list cannot finish
  const notQueued = await db.rpc("finish_own_turn", { p_event_id: eventId, p_session_token: cleo.session_token });
  check("a participant who is not on the list is rejected", !!notQueued.error);

  // An invalid session cannot finish
  const badToken = await db.rpc("finish_own_turn", { p_event_id: eventId, p_session_token: "not-a-token" });
  check("an invalid session is rejected", !!badToken.error);

  rings = 0;
  must(await db.rpc("finish_own_turn", { p_event_id: eventId, p_session_token: anna.session_token }));

  const queue = must(await db.from("queue_entries").select("participant_id, position").eq("event_id", eventId).order("position"));
  const archive = must(await db.from("speaker_archive").select("participant_id").eq("event_id", eventId));
  check("finishing removes the own entry", !queue.some((q) => q.participant_id === anna.participant_id));
  check("another participant's entry is untouched", queue.length === 1 && queue[0].participant_id === ben.participant_id);
  check("remaining positions are renumbered from 1", queue[0]?.position === 1);
  check("exactly one contribution is recorded", archive.length === 1 && archive[0].participant_id === anna.participant_id);

  // Finishing twice does not record a second contribution
  const again = await db.rpc("finish_own_turn", { p_event_id: eventId, p_session_token: anna.session_token });
  const archive2 = must(await db.from("speaker_archive").select("id").eq("event_id", eventId));
  check("finishing twice is rejected and records nothing more", !!again.error && archive2.length === 1);

  await new Promise((r) => setTimeout(r, 2000));
  check("a viewer who has not joined receives the live change signal", rings > 0);

  rings = 0;
  must(await db.rpc("update_event_timer_config", {
    p_event_id: eventId, p_session_token: host.session_token, p_timer_enabled: true,
    p_total_debate_time_minutes: 10, p_speaker_time_seconds: 60, p_warning_threshold_seconds: 10,
  }));
  await new Promise((r) => setTimeout(r, 2000));
  check("timer setting changes reach that viewer live", rings > 0);
} finally {
  await db.rpc("delete_event_secure", { p_event_id: eventId, p_session_token: host.session_token });
}

process.exit(failed ? 1 : 0);

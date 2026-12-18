// Checks that event data cannot be read in bulk and that each read function returns one event only.
// Run: bun scripts/check-read-access.ts
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) { failed++; if (detail !== undefined) console.log("     ", detail); }
};
const must = <T>(r: { data: T; error: any }): T => { if (r.error) throw r.error; return r.data; };

async function makeEvent(title: string) {
  const eventId = must(await db.rpc("create_event_secure", { p_title: title, p_description: "", p_host_password: "check1234", p_speaking_mode: "normal" })) as string;
  const host = must(await db.rpc("join_event_as_host", { p_event_id: eventId, p_name: "Host", p_gender: "flinta", p_password: "check1234" })) as any;
  const speaker = must(await db.rpc("join_event_as_speaker", { p_event_id: eventId, p_name: `Speaker ${title}`, p_gender: "male" })) as any;
  return { eventId, host, speaker };
}

const a = await makeEvent("ZZ read check A");
const b = await makeEvent("ZZ read check B");
try {
  for (const e of [a, b]) {
    must(await db.rpc("request_to_speak", { p_event_id: e.eventId, p_session_token: e.speaker.session_token }));
    must(await db.rpc("add_to_queue", { p_event_id: e.eventId, p_session_token: e.host.session_token, p_participant_id: e.host.participant_id }));
    must(await db.rpc("start_speaker_timer", { p_event_id: e.eventId, p_session_token: e.host.session_token, p_participant_id: e.host.participant_id }));
    must(await db.rpc("archive_speaker", { p_event_id: e.eventId, p_session_token: e.host.session_token, p_participant_id: e.host.participant_id }));
  }

  for (const table of ["participants", "queue_entries", "speaking_requests", "speaker_timers", "speaker_archive"] as const) {
    const r = await db.from(table).select("id");
    check(`${table} cannot be read directly`, !!r.error || (r.data ?? []).length === 0, r.data?.length);
  }

  const participants = must(await db.rpc("get_event_participants", { p_event_id: a.eventId })) as any[];
  check("participants: only this event, no passphrase", participants.length === 2 && participants.every((p) => p.event_id === a.eventId && !("passphrase_hash" in p)), participants);
  const queue = must(await db.rpc("get_event_queue", { p_event_id: a.eventId })) as any[];
  check("queue: only this event", queue.length === 1 && queue[0].participant_id === a.host.participant_id && queue[0].participant_name === "Host", queue);
  const requests = must(await db.rpc("get_event_speaking_requests", { p_event_id: a.eventId })) as any[];
  check("requests: only this event", requests.length === 1 && requests[0].participant_id === a.speaker.participant_id, requests);
  const timer = must(await db.rpc("get_event_active_timer", { p_event_id: a.eventId })) as any[];
  check("timer: only this event", timer.length === 1 && timer[0].participant_id === a.host.participant_id, timer);
  const archive = must(await db.rpc("get_event_archive", { p_event_id: a.eventId })) as any[];
  check("history: only this event", archive.length === 1 && archive[0].participant_id === a.host.participant_id, archive);

  const none = "00000000-0000-0000-0000-000000000000";
  const empty = await Promise.all(["get_event_participants", "get_event_queue", "get_event_speaking_requests", "get_event_active_timer", "get_event_archive"].map((f) => db.rpc(f as any, { p_event_id: none })));
  check("an unknown event returns nothing", empty.every((r) => !r.error && (r.data as any[]).length === 0));

  // A new speaking request and a new participant ring the live signal for a viewer who has not joined.
  let rings = 0;
  const channel = db.channel(`event:${a.eventId}`, { config: { private: true } }).on("broadcast", { event: "changed" }, () => rings++);
  await new Promise<void>((resolve, reject) => channel.subscribe((s) => s === "SUBSCRIBED" ? resolve() : s === "CHANNEL_ERROR" ? reject(new Error(s)) : null));
  must(await db.rpc("cancel_my_speaking_request", { p_event_id: a.eventId, p_session_token: a.speaker.session_token }));
  await new Promise((r) => setTimeout(r, 1500));
  check("speaking request changes ring the live signal", rings > 0);
  rings = 0;
  must(await db.rpc("join_event_as_speaker", { p_event_id: a.eventId, p_name: "Late", p_gender: "flinta" }));
  await new Promise((r) => setTimeout(r, 1500));
  check("a new participant rings the live signal", rings > 0);
  await db.removeChannel(channel);
} finally {
  for (const e of [a, b]) must(await db.rpc("delete_event_secure", { p_event_id: e.eventId, p_session_token: e.host.session_token }));
}
process.exit(failed ? 1 : 0);

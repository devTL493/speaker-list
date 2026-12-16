// Checks host-controlled speaking request approval against the live backend.
// Creates a throwaway event and deletes it again.
// Run: bun scripts/check-speaking-request-approval.ts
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
  p_title: "ZZ speaking approval check",
  p_description: "",
  p_host_password: "check1234",
  p_speaking_mode: "einfach",
})) as string;
const host = must(await db.rpc("join_event_as_host", {
  p_event_id: eventId,
  p_name: "Host",
  p_gender: "flinta",
  p_password: "check1234",
})) as any;

try {
  const join = async (name: string, gender: "male" | "flinta") =>
    must(await db.rpc("join_event_as_speaker", {
      p_event_id: eventId,
      p_name: name,
      p_gender: gender,
    })) as any;
  const anna = await join("Anna", "flinta");
  const ben = await join("Ben", "male");

  const initialEvent = must(await db
    .from("events_public")
    .select("speaking_request_approval_required")
    .eq("id", eventId)
    .single());
  check("approval is enabled by default", initialEvent.speaking_request_approval_required === true);

  const directWhileRequired = await db.rpc("add_to_queue", {
    p_event_id: eventId,
    p_session_token: anna.session_token,
    p_participant_id: anna.participant_id,
  });
  check("speakers cannot join directly while approval is required", !!directWhileRequired.error);

  must(await db.rpc("request_to_speak", {
    p_event_id: eventId,
    p_session_token: anna.session_token,
  }));
  const pendingBefore = must(await db
    .from("speaking_requests")
    .select("id")
    .eq("event_id", eventId)
    .eq("participant_id", anna.participant_id)
    .eq("status", "pending"));
  check("speakers can request approval while it is required", pendingBefore.length === 1);

  const speakerToggle = await db.rpc("update_speaking_request_approval", {
    p_event_id: eventId,
    p_session_token: anna.session_token,
    p_approval_required: false,
  });
  check("speakers cannot change the approval setting", !!speakerToggle.error);

  const invalidToggle = await db.rpc("update_speaking_request_approval", {
    p_event_id: eventId,
    p_session_token: "not-a-token",
    p_approval_required: false,
  });
  check("an invalid session cannot change the approval setting", !!invalidToggle.error);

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

  must(await db.rpc("update_speaking_request_approval", {
    p_event_id: eventId,
    p_session_token: host.session_token,
    p_approval_required: false,
  }));
  const updatedEvent = must(await db
    .from("events_public")
    .select("speaking_request_approval_required")
    .eq("id", eventId)
    .single());
  check("hosts can turn approval off", updatedEvent.speaking_request_approval_required === false);

  const requestWhileDirect = await db.rpc("request_to_speak", {
    p_event_id: eventId,
    p_session_token: ben.session_token,
  });
  check("new approval requests are rejected while direct joining is active", !!requestWhileDirect.error);

  const addSomeoneElse = await db.rpc("add_to_queue", {
    p_event_id: eventId,
    p_session_token: anna.session_token,
    p_participant_id: ben.participant_id,
  });
  check("speakers cannot add another person", !!addSomeoneElse.error);

  const invalidSelfAdd = await db.rpc("add_to_queue", {
    p_event_id: eventId,
    p_session_token: "not-a-token",
    p_participant_id: anna.participant_id,
  });
  check("an invalid session cannot join directly", !!invalidSelfAdd.error);

  must(await db.rpc("add_to_queue", {
    p_event_id: eventId,
    p_session_token: anna.session_token,
    p_participant_id: anna.participant_id,
  }));
  const queueAfterSelfAdd = must(await db
    .from("queue_entries")
    .select("participant_id")
    .eq("event_id", eventId));
  check("speakers can add themselves when approval is off", queueAfterSelfAdd.length === 1 && queueAfterSelfAdd[0].participant_id === anna.participant_id);

  const pendingAfter = must(await db
    .from("speaking_requests")
    .select("id")
    .eq("event_id", eventId)
    .eq("participant_id", anna.participant_id)
    .eq("status", "pending"));
  check("direct joining clears the speaker's older pending request", pendingAfter.length === 0);

  must(await db.rpc("add_to_queue", {
    p_event_id: eventId,
    p_session_token: host.session_token,
    p_participant_id: ben.participant_id,
  }));
  const queueAfterHostAdd = must(await db
    .from("queue_entries")
    .select("participant_id")
    .eq("event_id", eventId));
  check("hosts can still add anyone when approval is off", queueAfterHostAdd.length === 2);

  await new Promise((resolve) => setTimeout(resolve, 2000));
  check("setting and queue changes reach viewers live", rings > 0);
} finally {
  await viewer.removeAllChannels();
  await db.rpc("delete_event_secure", {
    p_event_id: eventId,
    p_session_token: host.session_token,
  });
}

process.exit(failed ? 1 : 0);

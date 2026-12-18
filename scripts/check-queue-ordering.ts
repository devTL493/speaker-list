// Verifies every speaking mode, manual ordering, permissions, malformed input,
// and concurrent queue joins against the live backend. All events are throwaway.
// Run: bun scripts/check-queue-ordering.ts
import { createClient } from "@supabase/supabase-js";

const url = process.env.VITE_SUPABASE_URL!;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const db = createClient(url, key);

type Mode = "normal" | "doppel" | "einfach";
type Person = { participant_id: string; session_token: string; name: string; gender: "male" | "flinta" };

let failed = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failed++;
};
const must = <T>(result: { data: T; error: any }): T => {
  if (result.error) throw result.error;
  return result.data;
};
const same = (actual: string[], expected: string[]) => JSON.stringify(actual) === JSON.stringify(expected);

async function setup(mode: Mode) {
  const eventId = must(await db.rpc("create_event_secure", {
    p_title: `ZZ queue ordering ${mode}`,
    p_description: "",
    p_host_password: "check1234",
    p_speaking_mode: mode,
  })) as string;
  const host = must(await db.rpc("join_event_as_host", {
    p_event_id: eventId,
    p_name: "Host",
    p_gender: "flinta",
    p_password: "check1234",
  })) as any;
  return { eventId, host };
}

async function join(eventId: string, name: string, gender: Person["gender"]): Promise<Person> {
  const person = must(await db.rpc("join_event_as_speaker", {
    p_event_id: eventId,
    p_name: name,
    p_gender: gender,
  })) as any;
  return { ...person, name, gender };
}

async function add(eventId: string, host: any, person: Person) {
  must(await db.rpc("add_to_queue", {
    p_event_id: eventId,
    p_session_token: host.session_token,
    p_participant_id: person.participant_id,
  }));
}

async function entries(eventId: string) {
  const rows = must(await db.rpc("get_event_queue", { p_event_id: eventId })) as any[];
  return rows.map((r) => ({ id: r.id, position: r.position, participant: { name: r.participant_name, gender: r.participant_gender } }));
}

async function names(eventId: string) {
  return (await entries(eventId)).map((entry) => entry.participant.name);
}

function checkOrder(mode: Mode, eventId: string, actual: string[], expected: string[]) {
  check(`${mode}: ${expected.join(" → ")}`, same(actual, expected));
  if (!same(actual, expected)) console.log(`     actual: ${actual.join(" → ")}`);
}

async function finishAndReadd(eventId: string, host: any, person: Person) {
  const entry = (await entries(eventId)).find((item) => item.participant.name === person.name);
  if (!entry) throw new Error(`${person.name} is not queued`);
  must(await db.rpc("archive_speaker", {
    p_event_id: eventId,
    p_session_token: host.session_token,
    p_participant_id: person.participant_id,
  }));
  must(await db.rpc("delete_queue_entry", {
    p_event_id: eventId,
    p_session_token: host.session_token,
    p_entry_id: entry.id,
  }));
  await add(eventId, host, person);
}

async function testNormal() {
  const { eventId, host } = await setup("normal");
  try {
    const emptyReorder = await db.rpc("reorder_queue", { p_event_id: eventId, p_session_token: host.session_token });
    const emptyManual = await db.rpc("set_queue_positions", { p_event_id: eventId, p_session_token: host.session_token, p_entry_ids: [] });
    check("normal: empty queues accept automatic and manual sorting", !emptyReorder.error && !emptyManual.error);

    const m1 = await join(eventId, "M1", "male");
    const f1 = await join(eventId, "F1", "flinta");
    const m2 = await join(eventId, "M2", "male");
    const f2 = await join(eventId, "F2", "flinta");
    for (const person of [m1, f1, m2, f2]) await add(eventId, host, person);
    checkOrder("ohne: sign-up order, no priority", eventId, await names(eventId), ["M1", "F1", "M2", "F2"]);

    const duplicate = await db.rpc("add_to_queue", { p_event_id: eventId, p_session_token: host.session_token, p_participant_id: m1.participant_id });
    check("normal: adding the same participant twice is rejected", !!duplicate.error && (await entries(eventId)).length === 4);

    const current = await entries(eventId);
    const idFor = (name: string) => current.find((entry) => entry.participant.name === name).id;
    const ids = current.map((entry) => entry.id);
    const beforeInvalid = await names(eventId);
    const invalidCalls = [
      await db.rpc("set_queue_positions", { p_event_id: eventId, p_session_token: host.session_token, p_entry_ids: [ids[0]] }),
      await db.rpc("set_queue_positions", { p_event_id: eventId, p_session_token: host.session_token, p_entry_ids: [...ids.slice(0, -1), ids[0]] }),
      await db.rpc("set_queue_positions", { p_event_id: eventId, p_session_token: host.session_token, p_entry_ids: [...ids.slice(1), crypto.randomUUID()] }),
      await db.rpc("set_queue_positions", { p_event_id: eventId, p_session_token: m1.session_token, p_entry_ids: ids }),
      await db.rpc("set_queue_positions", { p_event_id: eventId, p_session_token: "invalid", p_entry_ids: ids }),
    ];
    check("manual order rejects subsets, duplicates, foreign IDs, speakers, and invalid sessions", invalidCalls.every((result) => !!result.error));
    check("failed manual-order submissions leave the queue unchanged", same(await names(eventId), beforeInvalid));

    const nonHostReorder = await db.rpc("reorder_queue", { p_event_id: eventId, p_session_token: m1.session_token });
    check("automatic re-sort is host-only", !!nonHostReorder.error);

    const manualNames = ["M2", "F2", "M1", "F1"];
    must(await db.rpc("set_queue_positions", {
      p_event_id: eventId,
      p_session_token: host.session_token,
      p_entry_ids: manualNames.map(idFor),
    }));
    checkOrder("manual", eventId, await names(eventId), manualNames);

    const late = await join(eventId, "L1", "flinta");
    await add(eventId, host, late);
    checkOrder("ohne: joining keeps the manual order", eventId, await names(eventId), [...manualNames, "L1"]);

    must(await db.rpc("reorder_queue", { p_event_id: eventId, p_session_token: host.session_token }));
    checkOrder("ohne re-sort restores sign-up order", eventId, await names(eventId), ["M1", "F1", "M2", "F2", "L1"]);

    must(await db.rpc("remove_self_from_queue", { p_event_id: eventId, p_session_token: f1.session_token }));
    checkOrder("ohne self-removal", eventId, await names(eventId), ["M1", "M2", "F2", "L1"]);
  } finally {
    await db.rpc("delete_event_secure", { p_event_id: eventId, p_session_token: host.session_token });
  }
}

async function testDoppel() {
  const { eventId, host } = await setup("doppel");
  try {
    const m0 = await join(eventId, "M0", "male");
    const f0 = await join(eventId, "F0", "flinta");
    const m1 = await join(eventId, "M1", "male");
    const f1 = await join(eventId, "F1", "flinta");
    for (const person of [m0, f0, m1, f1]) await add(eventId, host, person);
    checkOrder("doppel first-time priority", eventId, await names(eventId), ["F0", "F1", "M0", "M1"]);

    await finishAndReadd(eventId, host, f0);
    checkOrder("doppel FLINTA repeat", eventId, await names(eventId), ["F1", "M0", "M1", "F0"]);
    await finishAndReadd(eventId, host, m0);
    checkOrder("doppel male repeat", eventId, await names(eventId), ["F1", "M1", "F0", "M0"]);
    await finishAndReadd(eventId, host, f0);
    await finishAndReadd(eventId, host, f1);
    checkOrder("doppel fewer contributions first within repeat tier", eventId, await names(eventId), ["M1", "F1", "F0", "M0"]);
  } finally {
    await db.rpc("delete_event_secure", { p_event_id: eventId, p_session_token: host.session_token });
  }
}

async function testEinfach() {
  const { eventId, host } = await setup("einfach");
  try {
    const m0 = await join(eventId, "M0", "male");
    const f0 = await join(eventId, "F0", "flinta");
    const m1 = await join(eventId, "M1", "male");
    const f1 = await join(eventId, "F1", "flinta");
    for (const person of [m0, f0, m1, f1]) await add(eventId, host, person);
    checkOrder("einfach first-time priority", eventId, await names(eventId), ["F0", "F1", "M0", "M1"]);

    await finishAndReadd(eventId, host, f0);
    checkOrder("einfach FLINTA repeat", eventId, await names(eventId), ["F1", "M0", "M1", "F0"]);
    await finishAndReadd(eventId, host, m0);
    checkOrder("einfach male repeat", eventId, await names(eventId), ["F1", "M1", "F0", "M0"]);
    await finishAndReadd(eventId, host, f0);
    await finishAndReadd(eventId, host, f1);
    checkOrder("einfach ignores frequency within repeat tier", eventId, await names(eventId), ["M1", "F0", "F1", "M0"]);
  } finally {
    await db.rpc("delete_event_secure", { p_event_id: eventId, p_session_token: host.session_token });
  }
}

async function testConcurrentJoins() {
  const { eventId, host } = await setup("einfach");
  try {
    const people = [];
    for (let index = 0; index < 6; index++) {
      people.push(await join(eventId, `P${index}`, index % 2 === 0 ? "flinta" : "male"));
    }
    const results = await Promise.all(people.map((person) => db.rpc("add_to_queue", {
      p_event_id: eventId,
      p_session_token: host.session_token,
      p_participant_id: person.participant_id,
    })));
    const current = await entries(eventId);
    const positions = current.map((entry) => entry.position);
    check("six concurrent joins all succeed", results.every((result) => !result.error) && current.length === 6);
    check("concurrent joins produce unique sequential positions", same(positions, [1, 2, 3, 4, 5, 6]));
    check("concurrent joins still put FLINTA first-timers first", same(current.map((entry) => entry.participant.gender), ["flinta", "flinta", "flinta", "male", "male", "male"]));
    
  } finally {
    await db.rpc("delete_event_secure", { p_event_id: eventId, p_session_token: host.session_token });
  }
}

await testNormal();
await testDoppel();
await testEinfach();
await testConcurrentJoins();
process.exit(failed ? 1 : 0);

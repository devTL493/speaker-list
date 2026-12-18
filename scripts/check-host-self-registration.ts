// Run: bun scripts/check-host-self-registration.ts. Removes its throwaway event.
import { createClient } from '@supabase/supabase-js';
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!);
const must = (r: any) => { if (r.error) throw r.error; return r.data; };
let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok' : 'FAIL'} ${name}`); if (!ok) failures++; };
const eventId = must(await db.rpc('create_event_secure', {
  p_title: 'ZZ host self-registration check', p_description: '', p_host_password: 'check1234', p_speaking_mode: 'einfach',
}));
const host = must(await db.rpc('join_event_as_host', {
  p_event_id: eventId, p_name: 'Host', p_gender: 'flinta', p_password: 'check1234',
}));
try {
  const add = () => db.rpc('add_to_queue', {
    p_event_id: eventId, p_session_token: host.session_token, p_participant_id: host.participant_id,
  });
  const speaker = must(await db.rpc('join_event_as_speaker', {
    p_event_id: eventId, p_name: 'Speaker', p_gender: 'male',
  }));
  must(await db.rpc('add_to_queue', {
    p_event_id: eventId, p_session_token: host.session_token, p_participant_id: speaker.participant_id,
  }));
  must(await add());
  const queue = must(await db.rpc('get_event_queue', { p_event_id: eventId }));
  check('host joins directly with approval enabled and follows quota ordering', queue.length === 2 && queue[0].participant_id === host.participant_id);
  const people = must(await db.rpc('get_event_participants', { p_event_id: eventId }));
  check('host keeps the same identity and role', people.length === 2 && people.find((p: any) => p.id === host.participant_id)?.role === 'host');
  check('duplicate host queue entry rejected', !!(await add()).error);
  const toggle = await db.rpc('update_speaking_request_approval', { p_event_id: eventId, p_session_token: host.session_token, p_approval_required: false });
  check('host controls remain authorized', !toggle.error);
  must(toggle);
  must(await db.rpc('finish_own_turn', { p_event_id: eventId, p_session_token: host.session_token }));
  must(await add());
  const after = must(await db.rpc('get_event_queue', { p_event_id: eventId }));
  check('host can rejoin after finishing with approval disabled', after.filter((p: any) => p.participant_id === host.participant_id).length === 1);
  check('first-time speaker precedes repeat host under single quota', after[0].participant_id === speaker.participant_id);
} finally {
  must(await db.rpc('delete_event_secure', { p_event_id: eventId, p_session_token: host.session_token }));
}
process.exit(failures ? 1 : 0);
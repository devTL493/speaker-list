// Run: bun scripts/check-archive-delete.ts. Removes its throwaway event.
import { createClient } from '@supabase/supabase-js';
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!);
const must = (r: any) => { if (r.error) throw r.error; return r.data; };
let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok' : 'FAIL'} ${name}`); if (!ok) failures++; };
const newEvent = async (title: string) => {
  const id = must(await db.rpc('create_event_secure', { p_title: title, p_description: '', p_host_password: 'check1234', p_speaking_mode: 'einfach' }));
  const host = must(await db.rpc('join_event_as_host', { p_event_id: id, p_name: 'Host', p_gender: 'flinta', p_password: 'check1234' }));
  return { id, host };
};
const a = await newEvent('ZZ archive delete check');
const b = await newEvent('ZZ archive delete check other');
try {
  const join = async (name: string, gender = 'male') => must(await db.rpc('join_event_as_speaker', { p_event_id: a.id, p_name: name, p_gender: gender }));
  const queueUp = async (pid: string) => must(await db.rpc('add_to_queue', { p_event_id: a.id, p_session_token: a.host.session_token, p_participant_id: pid }));
  const archive = async () => must(await db.rpc('get_event_archive', { p_event_id: a.id }));
  const repeat = await join('Repeat', 'flinta');
  const fresh = await join('Fresh');
  // Repeat (FLINTA) is archived by misclick, so the first-time male leads her.
  must(await db.rpc('archive_speaker', { p_event_id: a.id, p_session_token: a.host.session_token, p_participant_id: repeat.participant_id }));
  await queueUp(repeat.participant_id);
  await queueUp(fresh.participant_id);
  let queue = must(await db.rpc('get_event_queue', { p_event_id: a.id }));
  check('setup: first-time speaker leads the repeat speaker', queue[0].participant_id === fresh.participant_id);
  const entry = (await archive())[0];
  const del = (token: string, eventId = a.id) => db.rpc('delete_archive_entry', { p_event_id: eventId, p_session_token: token, p_entry_id: entry.id });
  check('speaker cannot delete a history entry', !!(await del(repeat.session_token)).error);
  check('host of another event cannot delete it', !!(await del(b.host.session_token)).error);
  check('entry cannot be deleted through another event', !!(await del(b.host.session_token, b.id)).error);
  check('entry is still there after refused attempts', (await archive()).length === 1);
  must(await del(a.host.session_token));
  check('host deletes the entry', (await archive()).length === 0);
  queue = must(await db.rpc('get_event_queue', { p_event_id: a.id }));
  check('deleted contribution no longer counts: she is first-time again and leads', queue[0].participant_id === repeat.participant_id);
  check('deleting an entry twice is refused', !!(await del(a.host.session_token)).error);
} finally {
  must(await db.rpc('delete_event_secure', { p_event_id: a.id, p_session_token: a.host.session_token }));
  must(await db.rpc('delete_event_secure', { p_event_id: b.id, p_session_token: b.host.session_token }));
}
process.exit(failures ? 1 : 0);

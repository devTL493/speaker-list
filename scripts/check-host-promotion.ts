// Run: bun scripts/check-host-promotion.ts. Uses a throwaway event, removed in finally.
import { createClient } from '@supabase/supabase-js';
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!);
const must = (r: any) => { if (r.error) throw r.error; return r.data; };
let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok' : 'FAIL'} ${name}`); if (!ok) failures++; };
const eventId = must(await db.rpc('create_event_secure', { p_title: 'ZZ host promotion check', p_description: '', p_host_password: 'check1234', p_speaking_mode: 'normal' }));
const host = must(await db.rpc('join_event_as_host', { p_event_id: eventId, p_name: 'Host', p_gender: 'male', p_password: 'check1234' }));
try {
  const speaker = must(await db.rpc('join_event_as_speaker', { p_event_id: eventId, p_name: 'Speaker', p_gender: 'flinta' }));
  const other = must(await db.rpc('join_event_as_speaker', { p_event_id: eventId, p_name: 'Other', p_gender: 'male' }));
  const promote = (token: string, password: string | null, id = eventId) => db.rpc('promote_self_to_host', { p_event_id: id, p_session_token: token, p_password: password });
  check('invalid session cannot promote', !!(await promote('invalid', 'check1234')).error);
  check('session for another event cannot promote', !!(await promote(speaker.session_token, 'check1234', crypto.randomUUID())).error);
  check('wrong host password rejected', !!(await promote(speaker.session_token, 'wrong')).error);
  check('null host password rejected', !!(await promote(speaker.session_token, null)).error);
  const before = must(await db.from('participants').select('id, role').eq('id', speaker.participant_id).single());
  check('failed confirmations keep speaker role', before.role === 'speaker');
  must(await db.rpc('save_my_notes', { p_event_id: eventId, p_session_token: speaker.session_token, p_content: '<p>Keep notes</p>' }));
  must(await db.rpc('add_to_queue', { p_event_id: eventId, p_session_token: host.session_token, p_participant_id: speaker.participant_id }));
  must(await promote(speaker.session_token, 'check1234'));
  const after = must(await db.from('participants').select('id, role').eq('event_id', eventId));
  check('correct password promotes the same participant without duplicates', after.length === 3 && after.find((p: any) => p.id === speaker.participant_id)?.role === 'host');
  check('another participant remains a speaker', after.find((p: any) => p.id === other.participant_id)?.role === 'speaker');
  const notes = must(await db.rpc('get_my_notes', { p_event_id: eventId, p_session_token: speaker.session_token }));
  check('notes survive promotion', notes[0]?.content === '<p>Keep notes</p>');
  const queue = must(await db.from('queue_entries').select('participant_id').eq('event_id', eventId));
  check('queue entry survives promotion', queue.length === 1 && queue[0].participant_id === speaker.participant_id);
  const controls = await db.rpc('update_speaking_request_approval', { p_event_id: eventId, p_session_token: speaker.session_token, p_approval_required: false });
  check('existing session now authorizes host controls', !controls.error);
} finally {
  must(await db.rpc('delete_event_secure', { p_event_id: eventId, p_session_token: host.session_token }));
}
process.exit(failures ? 1 : 0);

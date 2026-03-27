

## Analysis

### Issue 1: Speaker view not updating dynamically

The realtime subscriptions are set up, but there are two problems:

**Bug A** — `speaking_requests` table has default `REPLICA IDENTITY` (primary key only). When a request is deleted via the `delete_speaking_request` RPC, the realtime DELETE payload only contains `{ old: { id: "..." } }` — `participant_id` is NOT included. So the guard at line 365-368 that checks `payload.old?.participant_id === participant.id` never matches. The speaker relies on `checkActiveRequest()` (line 373) which queries the DB, but this is async and may not trigger a visible state change if the component doesn't re-render quickly.

**Bug B** — The "Redewunsch anmelden" button (line 1168) shows whenever `!hasActiveRequest`, even if the speaker is already in the queue. After acceptance, the speaker sees both their queue position AND the button to request again. There's no check for "am I already in the queue?"

**Bug C** — No feedback to the speaker about whether their request was accepted or rejected. Both outcomes look the same — the pending banner disappears.

### Issue 2: Speakers can't remove themselves from the queue

Currently `handleRemoveFromQueue` and `delete_queue_entry` RPC both require host authorization. Speakers have no way to leave the queue.

---

## Plan

### 1. Fix realtime for speaker requests (DB migration)

Set `REPLICA IDENTITY FULL` on `speaking_requests` so DELETE payloads include all columns (especially `participant_id`).

### 2. Add speaker feedback on request acceptance/rejection

In the `queue_entries` realtime callback — when an INSERT matches the current participant's ID, show a toast "Du wurdest zur Redeliste hinzugefügt".

In the `speaking_requests` realtime callback — when a DELETE fires and the speaker's `hasActiveRequest` was true but `checkActiveRequest` returns false AND the speaker is NOT in the queue, show a toast "Dein Redewunsch wurde abgelehnt".

### 3. Hide "Redewunsch anmelden" when speaker is already in queue

Add a derived boolean `isInQueue` that checks if the current participant is in the `queue` state. Only show the button when `!hasActiveRequest && !isInQueue`.

### 4. Create `remove_self_from_queue` RPC (DB migration)

New SECURITY DEFINER function that verifies the caller's session token and only allows deleting their OWN queue entry:

```sql
CREATE OR REPLACE FUNCTION public.remove_self_from_queue(
  p_event_id uuid, p_session_token text
) RETURNS void ...
```

- Verifies session token → gets participant_id
- Deletes the queue entry where `participant_id` matches AND `event_id` matches
- Calls `reorder_queue` internally (using a host token is not needed since this is SECURITY DEFINER)

Actually, `reorder_queue` requires a host token. So the self-removal function will just delete the entry and renumber positions directly without calling `reorder_queue`.

### 5. Add self-remove UI for speakers

In the speaker (non-host) queue view (line 1277), when the entry matches the current participant:
- Show a red "Verlassen" button
- Clicking opens an AlertDialog: "Möchtest du dich wirklich von der Redeliste entfernen?"
- On confirm, call `remove_self_from_queue` RPC
- Realtime handles UI updates for both speaker and host

### 6. Add `handleRemoveSelf` handler

New async function that:
- Gets session token from localStorage
- Calls `remove_self_from_queue` RPC
- Shows success/error toast
- Realtime subscription handles queue refresh automatically

---

## Files Changed

| File | Change |
|------|--------|
| DB migration | `REPLICA IDENTITY FULL` on `speaking_requests`; new `remove_self_from_queue` RPC |
| `src/components/SpeakerQueue.tsx` | Add `isInQueue` check; speaker feedback toasts; self-remove button with AlertDialog; `handleRemoveSelf` handler |


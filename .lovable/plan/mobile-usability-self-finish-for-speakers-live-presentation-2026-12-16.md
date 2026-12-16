# Mobile usability, self-finish for speakers, live presentation screen

## What you get

1. **Speakers can mark themselves as finished** from their own entry, anywhere in the queue, after a confirmation. It counts as a completed contribution and updates hosts and all other viewers live.
2. **A presentation screen** that opens in a new tab, needs no joining, and shows the full live speaker list with the current speaker and timers, sized for a projector.
3. **Phone-friendly layouts** for the speaker view, the host controls, the event overview and the admin screens.

## 1. Speakers mark themselves as finished

- The speaker's own entry (in the queue and in the "Spricht gerade" box) gets a **"Fertig"** button next to the existing "Verlassen" button.
- Tapping it opens a confirmation dialog ("Beitrag als beendet markieren?") that explains the difference: "Fertig" counts as a contribution, "Verlassen" does not.
- On confirm, in one step on the backend:
  - the contribution is recorded in the speaker history (so quota sorting counts it),
  - the speaker's running timer is stopped,
  - the speaker is removed from the queue,
  - the remaining queue is re-sorted by the event's speaking mode.
- Hosts see the change immediately; an active manual drag order on the host side is cleared, as it already is when a host marks someone as spoken.
- A speaker can only finish their own entry; trying it without being in the queue returns a clear error.

## 2. Presentation screen

- New page at `/event/<id>/present`, read-only, no name or passphrase needed.
- Opened via a new **"Präsentation"** button in the event header (hosts and speakers) and next to the share link; always opens in a new tab.
- Layout (full live speaker list):

```text
+--------------------------------------------------------------+
| Event title                 Speaking mode      Debate timer  |
+--------------------------------------------------------------+
|  SPRICHT GERADE                                              |
|  Name (very large)                         Speaker countdown |
+--------------------------------------------------------------+
|  1  Name            |  6  Name                               |
|  2  Name            |  7  Name                               |
|  3  Name            |  8  Name                               |
|  ...                |  ...            "+ 4 weitere"          |
+--------------------------------------------------------------+
```

- The list fills the available height in one or two columns and shows "+ N weitere" when it does not fit; on a phone it becomes a single scrolling column.
- Countdown turns to the warning colour at the event's warning threshold and to red when over time, like the existing timers.
- No controls, no navigation bar, no notes; a small fullscreen button and a live-connection indicator only.
- Queue order matches what hosts see, including a manual drag order, because it reads the saved positions.

### Following live without delay

- The screen listens to live changes of the queue, timers, history and event settings, and applies them immediately.
- It re-syncs everything when the connection comes back or the tab becomes visible again, so a sleeping projector laptop never shows a stale list.
- Timers tick locally from the saved start time, so they stay exact between updates.
- First step of the build is to measure, with two browser windows, whether a not-signed-in viewer actually receives event setting changes (debate timer start/pause) live. Event rows are only readable by admins; visitors read them through the `events_public` view, so this live signal may not reach them. If it does not, the timer functions will send a small "event changed" signal that every viewer of that event can receive, and the existing event page will use it too.

## 3. Mobile usability

Speaker event view
- Tighter page padding on small screens; header (title, mode, share, timers) wraps instead of overflowing.
- Own entry: "Fertig" and "Verlassen" become full-width, labelled buttons under the name on phones.
- "Hand heben" becomes a large, sticky button at the bottom of the screen on phones.
- Notes move below the queue and can be collapsed.

Host event controls
- All icon-only buttons (start, done, remove, add to queue, lobby actions) grow from 32px to at least 44px touch targets on phones, with visible labels where space allows.
- Speaking requests show accept/decline as two large side-by-side buttons.
- Queue rows stack name and actions on narrow screens; the drag handle gets a larger grab area.
- Timer configuration fields stack in one column.

Event overview and admin
- Start page: smaller padding, event cards and the create-event form in one column, Redemodi text readable without horizontal scrolling.
- Admin sign-in, pending and dashboard screens: tables become stacked cards on phones, buttons full width.

## Technical details

Database (one migration)
- New function `finish_own_turn(p_event_id uuid, p_session_token text)`, security definer: resolves the caller with `verify_session_token`, raises if the caller has no queue entry, inserts into `speaker_archive`, clears the caller's `speaker_timers`, deletes the caller's `queue_entries` row, then re-sorts.
- The mode-aware sorting inside `reorder_queue` moves to an internal helper `reorder_queue_internal(p_event_id uuid)` with execute revoked from `anon` and `authenticated`; `reorder_queue` (host check) and `finish_own_turn` both call it. `remove_self_from_queue` keeps its current behaviour.
- `ALTER TABLE ... REPLICA IDENTITY FULL` on `queue_entries` and `speaker_timers` (currently default; only `speaking_requests` is full) so removals carry the event id.
- Only if the measurement shows it is needed: timer/config functions call `realtime.send` on topic `event:<id>` with a policy on `realtime.messages` allowing reads of that topic.

Frontend
- `src/App.tsx`: route `/event/:eventId/present` -> new `src/pages/Presentation.tsx`.
- New `src/hooks/useLiveEvent.ts`: loads event (`events_public`), queue with participants (explicit columns), active timers; subscribes to changes; refetches on `SUBSCRIBED` and `visibilitychange`.
- `src/components/SpeakerQueue.tsx`: `handleFinishSelf` + AlertDialog, token via `getSessionToken(eventId)`; responsive row layout; larger touch targets.
- `src/components/HostControls.tsx`, `TimerConfiguration.tsx`, `EventSharing.tsx`, `Navigation.tsx`, `src/pages/Event.tsx`, `EventList.tsx`, `AdminDashboard.tsx`: responsive classes only, no logic changes.
- Presentation links built with `appUrl` so they work on GitHub Pages; direct links already resolve through `404.html`.

Checks
- Test for the finish rule: finishing records exactly one contribution and removes the entry; a caller without a queue entry is rejected; another participant's entry is untouched.
- Two-window browser run: host + presentation, then speaker finishing themselves, confirming the presentation and host list update without reload.
- Screenshots at phone width (390px) for speaker view, host controls, start page and admin.

## Optional ideas (not included)

- A host setting to switch self-finish off per event.
- A QR code on the presentation screen for joining.

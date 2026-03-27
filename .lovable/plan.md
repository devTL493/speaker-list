
## Rebuild speaker self-highlighting

### What I found
The current implementation is not reliable enough to keep:

1. Self-highlighting is tied directly to the `participant` prop inside the rendered queue row.
2. The queue UI only highlights entries in `upcomingQueue`, so the user is not identified consistently across all speaker states.
3. There is already a related bug nearby: `handleRemoveSelf` reads `session_token_${eventId}`, but the join flow stores the token inside `participant_${eventId}`. That means the self-remove flow can silently fail even when the button appears.
4. The debug logs that were supposed to prove matching are not showing up in the captured console, so the current approach is not giving trustworthy runtime visibility.

### Rebuild approach
Instead of patching the existing row-level comparison again, rebuild the feature around a single, explicit “current user identity” source.

#### 1. Create a stable self identity
In `SpeakerQueue.tsx`, derive a `selfParticipantId` once from:
- `participant?.id`
- fallback to `localStorage.participant_${eventId}`

This removes dependence on transient render timing and makes self-detection robust after reloads and realtime updates.

#### 2. Centralize self state
Create reusable derived state such as:
- `selfQueueEntry`
- `isSelfInQueue`
- `isSelfCurrentSpeaker`

Then use these values everywhere instead of recalculating `participant && entry.participant.id === participant.id` inline.

#### 3. Highlight self in all relevant states
Rebuild the speaker-facing UI so the user can always identify themselves:
- if currently speaking: show a clear self marker in the “Spricht gerade” card
- if in upcoming queue: highlight their row strongly
- if they have a pending request: keep the pending state visually distinct
- if they are not in queue: show the normal “Redewunsch anmelden” action

#### 4. Make the highlight unmistakable
Replace the subtle theme-relative styling with a dedicated self style that is visible in dark mode:
- strong tinted background
- thick colored border / left accent
- high-contrast “Du” badge
- optional helper text like “Dein Platz”

This should be implemented as one consistent visual pattern, not ad-hoc class strings in multiple places.

#### 5. Fix self-remove as part of the rebuild
Update the self-remove flow to use the same stored participant session source as the rest of the app, so the action actually works for speakers.

#### 6. Remove temporary debug noise
Do not keep the current console logging approach. If a small runtime fallback is needed, keep it minimal and only for actual error states.

### Files to update
- `src/components/SpeakerQueue.tsx` — rebuild self identity derivation, self-state helpers, speaker-facing rendering, and self-remove token lookup

### Expected result
After this rebuild:
- the speaker is always clearly identifiable in their own queue view
- the highlight still works after refresh / realtime updates
- the speaker can remove themselves reliably
- the UI is simpler and less fragile than the current inline-comparison version

### Technical notes
```text
Current fragile pattern:
  row render -> compare entry.participant.id to participant?.id inline

Rebuilt pattern:
  resolve selfParticipantId once
  -> compute selfQueueEntry / self state
  -> render speaker UI from explicit self state
```

```text
Also fix:
  handleRemoveSelf currently reads:
    session_token_${eventId}
  but join flow stores:
    participant_${eventId}.session_token
```

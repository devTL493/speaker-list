

## Rebuild Speaker Self-Highlighting

### Root Cause Assessment

After deep code review and runtime testing, the `isSelf` logic at line 1337 is **structurally correct**: it compares `entry.participant.id` (from Supabase join) with `participant.id` (from prop). Both reference the same `participants` table UUID.

However, two potential failure modes exist:

1. **Styling too subtle in dark mode**: `bg-primary/20` with primary = `hsl(210, 40%, 98%)` produces near-invisible white-at-20%-opacity on a dark background. The borders may also blend in.
2. **Possible stale `participant` prop**: If `participant` is null during initial render and the queue renders before the join dialog closes, no entry highlights.

### Plan — Rebuild with explicit debug logging + high-contrast styling

#### 1. Add debug logging to verify `isSelf` evaluation

In the non-host queue rendering branch (~line 1334), add a `console.log` that logs `participant?.id` and each `entry.participant.id` comparison, so we can verify at runtime whether matching occurs.

#### 2. Replace subtle styling with high-contrast approach

Instead of relying on opacity-based primary color variants that are nearly invisible in dark mode, use **explicit color classes** that work in both themes:

```
isSelf styling:
- bg-blue-500/20 dark:bg-blue-400/20 (visible blue tint in both modes)
- border-2 border-blue-500 dark:border-blue-400
- border-l-4 border-l-blue-500 dark:border-l-blue-400
- shadow-lg shadow-blue-500/20
- ring-2 ring-blue-500/30
```

The "(Du)" badge:
- `bg-blue-500 text-white` (always visible regardless of theme)

#### 3. Add null guard with explicit early-return log

Wrap the `isSelf` check with a guard that logs when `participant` is null, so we can detect this failure case.

#### 4. Verify the entry renders correctly

After changes, add a temporary visible marker — a colored dot or emoji — next to the "(Du)" badge so we can confirm the condition triggers, independent of background color issues.

### Files Changed

|

<lov-plan>

## Rebuild Speaker Self-Highlighting

### Root Cause Assessment

After thorough code review, runtime testing via browser, and database verification, the `isSelf` logic at line 1337 is structurally correct — both IDs reference the `participants` table. However, the styling uses theme-relative colors (`bg-primary/20`, `border-primary/60`) that are nearly invisible in dark mode because `--primary` in dark mode is `hsl(210, 40%, 98%)` (near-white), and 20% opacity of near-white on a dark background is imperceptible.

Additionally, there is no runtime logging to confirm whether `isSelf` ever evaluates to `true`, making it impossible to distinguish "the condition doesn't match" from "the styling is invisible."

### Plan

#### 1. Add diagnostic console.log to verify `isSelf` evaluation

In the non-host rendering branch (~line 1334), log `participant?.id` and each `entry.participant.id` so we can confirm matching occurs at runtime. This log will be removed after verification.

#### 2. Replace theme-relative styling with explicit high-contrast colors

Use hardcoded color classes that are visible in both light and dark themes instead of `primary/20` which is invisible in dark mode:

```
Self entry:
  bg-blue-500/15 dark:bg-blue-400/20
  border-2 border-blue-500 dark:border-blue-400
  border-l-4 border-l-blue-500 dark:border-l-blue-400
  shadow-lg shadow-blue-500/20

"Du" Badge:
  bg-blue-600 text-white text-xs font-bold
  (always high contrast regardless of theme)
```

Non-self entries keep `bg-accent/50` as before.

#### 3. Add a null-guard log for `participant` prop

If `participant` is null when the queue renders, log a warning. This catches the scenario where the component mounts before the join dialog completes.

### Files Changed

| File | Change |
|------|--------|
| `src/components/SpeakerQueue.tsx` | Replace theme-relative `isSelf` styling with explicit blue color classes; add diagnostic logging; update "Du" badge to high-contrast blue/white |

No database migration needed.


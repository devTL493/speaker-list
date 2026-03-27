

## Make Speaker Self-Highlighting More Prominent

### Problem
The current self-highlighting uses `bg-primary/10 border border-primary/30` which is nearly invisible on the dark theme (as seen in the screenshot — all entries look identical).

### Changes — `src/components/SpeakerQueue.tsx`

**Update the `isSelf` styling** (line 1341) to be much more prominent:

- Replace the subtle `bg-primary/10 border border-primary/30` with a stronger highlight: `bg-primary/20 border-2 border-primary ring-1 ring-primary/30`
- Add a colored left-accent bar using a `before:` pseudo-element or a visible left border
- Make the "(Du)" label use a distinct color (e.g., `text-primary font-semibold`) instead of `text-muted-foreground`
- Add a small `User` icon next to "(Du)" for extra visual distinction

**Specific styling:**
```
isSelf: "bg-primary/20 border-2 border-primary/60 shadow-md shadow-primary/10"
name label: "(Du)" → Badge with "Du" in primary color
```

### Files Changed

| File | Change |
|------|--------|
| `src/components/SpeakerQueue.tsx` | Stronger background, thicker border, colored "(Du)" badge, subtle shadow on self-entry |


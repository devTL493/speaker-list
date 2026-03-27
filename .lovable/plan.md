

## Add "Einfach Quotiert" description to Redemodi section

### Change

In `src/pages/EventList.tsx`, add a third `<li>` item to the Redemodi list (after line 360) describing the "Einfach Quotiert" mode, using the same description pattern already shown in the Select dropdown:

```
<li>
  <strong>Einfach Quotiert:</strong> FLINTA Erstredner*innen → Männliche Erstredner → FLINTA Wiederholung (nach Häufigkeit) → Männliche Wiederholung (nach Häufigkeit)
</li>
```

### Files changed

| File | Change |
|------|--------|
| `src/pages/EventList.tsx` | Add third list item for "Einfach Quotiert" in Redemodi section (line ~360) |


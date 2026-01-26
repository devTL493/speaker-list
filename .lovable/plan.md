
# Comprehensive Bug Fix Plan

## Summary of Issues

Based on my thorough analysis, I've identified **three critical bugs** that need to be fixed:

| Issue | Severity | Impact |
|-------|----------|--------|
| 1. `gen_salt` function inaccessible | Critical | All password hashing fails - can't create events or join as host/speaker |
| 2. `verify_session_token` parameter order reversed | Critical | Notes and queue reordering broken |
| 3. Password hash exposed to frontend | Security | `host_password_hash` visible in API responses |

---

## Issue 1: `gen_salt` Function Inaccessibility

### Problem
Database functions that use `crypt()` and `gen_salt()` for password hashing have:
```sql
SET search_path = public
```

But the `pgcrypto` extension functions (`gen_salt`, `crypt`) are located in the `extensions` schema, not `public`. This causes all password-related operations to fail with "function gen_salt not found".

### Affected Functions
- `create_event_secure` - Event creation
- `join_event_as_host` - Host authentication
- `join_event_as_speaker` - Speaker registration
- `authenticate_participant` - Re-login

### Solution
Update all affected functions to include `extensions` in their search path:
```sql
SET search_path = public, extensions
```

---

## Issue 2: `verify_session_token` Parameter Order Bug

### Problem
The `verify_session_token` function signature is:
```sql
verify_session_token(p_token text, p_event_id uuid)
```

But in the recent migration (`20260118140144`), the functions `get_my_notes` and `save_my_notes` call it with **reversed parameters**:
```sql
v_participant_id := verify_session_token(p_event_id, p_session_token);
-- Should be:
v_participant_id := verify_session_token(p_session_token, p_event_id);
```

Similarly, the `reorder_queue` function calls `verify_host_by_token` incorrectly:
```sql
IF NOT verify_host_by_token(p_event_id, p_session_token) THEN
-- Should be:
IF NOT verify_host_by_token(p_session_token, p_event_id) THEN
```

### Solution
Fix the parameter order in all three functions:
- `get_my_notes`
- `save_my_notes`
- `reorder_queue`

---

## Issue 3: Password Hash Exposed to Frontend

### Problem
The `Event.tsx` page queries the `events` table directly:
```typescript
const { data, error } = await supabase.from("events").select("*").eq("id", eventId).single();
```

While RLS policy limits visible columns, the current policy `Public can view active events basic info` uses `qual: is_active = true` which allows selecting ALL columns including `host_password_hash`.

The `events_public` view exists specifically to exclude sensitive data but isn't being used.

### Affected Files
1. `src/pages/Event.tsx` - Lines 71, 247
2. `src/components/DebateTimer.tsx` - Lines 70-74
3. `src/components/SpeakerQueue.tsx` - Line 476
4. `src/pages/AdminDashboard.tsx` - Lines 72-75, 106-109

### Solution
Update frontend code to use `events_public` view for read operations. For write operations (admin delete), use secure RPC functions.

---

## Implementation Plan

### Step 1: Database Migration
Create a single migration to fix all database-side issues:

```sql
-- Fix gen_salt accessibility by updating search_path in all affected functions
-- Fix parameter order in get_my_notes, save_my_notes, and reorder_queue
```

Functions to recreate:
1. `create_event_secure` - Add `extensions` to search_path
2. `join_event_as_host` - Add `extensions` to search_path
3. `join_event_as_speaker` - Add `extensions` to search_path
4. `authenticate_participant` - Add `extensions` to search_path
5. `get_my_notes` - Fix parameter order
6. `save_my_notes` - Fix parameter order
7. `reorder_queue` - Fix parameter order

### Step 2: Update Event Page
In `src/pages/Event.tsx`:
- Change `from("events")` to `from("events_public")` for initial event fetch
- For `handleResumeDebate`, use the existing RPC pattern or update to use `events_public`

### Step 3: Update DebateTimer Component
In `src/components/DebateTimer.tsx`:
- Change `from("events")` to `from("events_public")`

### Step 4: Update SpeakerQueue Component  
In `src/components/SpeakerQueue.tsx`:
- The write operation at line 476 should use an RPC function for atomic updates
- Create new `start_debate_timer` RPC function for secure atomic update

### Step 5: Update AdminDashboard
In `src/pages/AdminDashboard.tsx`:
- For reading events, use `events_public` (admin policy will apply)
- For deleting events, the existing direct delete is fine as it's protected by admin RLS policy

### Step 6: Update events_public View
Add missing columns to ensure realtime subscriptions work:
- `actual_debate_start_time`
- `debate_paused`
- `debate_pause_time`
- `debate_accumulated_pause`

---

## Technical Details

### Database Migration SQL

```sql
-- =====================================================
-- Fix 1: Update search_path to include extensions
-- =====================================================

-- Recreate create_event_secure with correct search_path
CREATE OR REPLACE FUNCTION public.create_event_secure(...)
SET search_path = public, extensions
AS $$...$$;

-- Recreate join_event_as_host with correct search_path
CREATE OR REPLACE FUNCTION public.join_event_as_host(...)
SET search_path = public, extensions
AS $$...$$;

-- Recreate join_event_as_speaker with correct search_path
CREATE OR REPLACE FUNCTION public.join_event_as_speaker(...)
SET search_path = public, extensions
AS $$...$$;

-- Recreate authenticate_participant with correct search_path
CREATE OR REPLACE FUNCTION public.authenticate_participant(...)
SET search_path = public, extensions
AS $$...$$;

-- =====================================================
-- Fix 2: Correct parameter order in verify functions
-- =====================================================

-- Fix get_my_notes - change verify_session_token(p_event_id, p_session_token) 
-- to verify_session_token(p_session_token, p_event_id)

-- Fix save_my_notes - same correction

-- Fix reorder_queue - change verify_host_by_token(p_event_id, p_session_token)
-- to verify_host_by_token(p_session_token, p_event_id)
```

### Frontend Changes

```typescript
// Event.tsx - Line 71
// Before:
const { data, error } = await supabase.from("events").select("*")...

// After:
const { data, error } = await supabase.from("events_public").select("*")...

// DebateTimer.tsx - Line 71
// Same change: from("events") → from("events_public")
```

---

## Testing Checklist

After implementation, verify:

1. **Event Creation**: Create a new event with password
2. **Host Join**: Join as host with correct password
3. **Speaker Join**: Join as speaker with optional passphrase
4. **Re-authentication**: Log back in with passphrase
5. **Notes**: Save and retrieve notes
6. **Queue Reordering**: Reorder queue as host (doppel mode)
7. **Timer Operations**: Start/pause/resume debate timer
8. **Realtime Updates**: Verify timer updates sync across clients
9. **Security**: Confirm `host_password_hash` not in API responses

---

## Risk Assessment

| Change | Risk Level | Mitigation |
|--------|------------|------------|
| search_path update | Low | No breaking changes, just adds accessibility |
| Parameter order fix | Low | Fixes broken functionality |
| View usage | Medium | Test realtime subscriptions thoroughly |

---

## Estimated Changes

- **1 new migration file** with all database function updates
- **4 TypeScript files** with minimal changes (view name substitution)
- **Optional**: 1 new RPC function for atomic debate timer start



-- Step 1: Add 'einfach' to the speaking_mode enum
ALTER TYPE public.speaking_mode ADD VALUE IF NOT EXISTS 'einfach';

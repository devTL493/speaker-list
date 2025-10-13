-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Anyone can view speaker archive" ON public.speaker_archive;
DROP POLICY IF EXISTS "Anyone can insert speaker archive" ON public.speaker_archive;
DROP POLICY IF EXISTS "Anyone can view speaking requests" ON public.speaking_requests;
DROP POLICY IF EXISTS "Anyone can create speaking requests" ON public.speaking_requests;
DROP POLICY IF EXISTS "Anyone can update speaking requests" ON public.speaking_requests;
DROP POLICY IF EXISTS "Anyone can delete speaking requests" ON public.speaking_requests;

-- Create speaker archive table to track all speakers throughout the event
CREATE TABLE IF NOT EXISTS public.speaker_archive (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  spoke_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.speaker_archive ENABLE ROW LEVEL SECURITY;

-- RLS policies for speaker_archive
CREATE POLICY "Anyone can view speaker archive"
ON public.speaker_archive
FOR SELECT
USING (true);

CREATE POLICY "Anyone can insert speaker archive"
ON public.speaker_archive
FOR INSERT
WITH CHECK (true);

-- Create index for faster queries (drop first if exists)
DROP INDEX IF EXISTS idx_speaker_archive_event;
DROP INDEX IF EXISTS idx_speaker_archive_participant;
CREATE INDEX idx_speaker_archive_event ON public.speaker_archive(event_id);
CREATE INDEX idx_speaker_archive_participant ON public.speaker_archive(participant_id);

-- Create speaking requests table
CREATE TABLE IF NOT EXISTS public.speaking_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.speaking_requests ENABLE ROW LEVEL SECURITY;

-- RLS policies for speaking_requests
CREATE POLICY "Anyone can view speaking requests"
ON public.speaking_requests
FOR SELECT
USING (true);

CREATE POLICY "Anyone can create speaking requests"
ON public.speaking_requests
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Anyone can update speaking requests"
ON public.speaking_requests
FOR UPDATE
USING (true);

CREATE POLICY "Anyone can delete speaking requests"
ON public.speaking_requests
FOR DELETE
USING (true);

-- Create partial unique index to prevent duplicate pending requests
DROP INDEX IF EXISTS idx_speaking_requests_unique_pending;
CREATE UNIQUE INDEX idx_speaking_requests_unique_pending 
ON public.speaking_requests(event_id, participant_id) 
WHERE status = 'pending';

-- Create index for faster queries
DROP INDEX IF EXISTS idx_speaking_requests_event;
CREATE INDEX idx_speaking_requests_event ON public.speaking_requests(event_id, status);
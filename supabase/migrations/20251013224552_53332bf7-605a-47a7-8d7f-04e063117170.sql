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

-- Create index for faster queries
CREATE INDEX idx_speaker_archive_event ON public.speaker_archive(event_id);
CREATE INDEX idx_speaker_archive_participant ON public.speaker_archive(participant_id);

-- Create speaking requests table (replace old join_requests concept)
CREATE TABLE IF NOT EXISTS public.speaking_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(event_id, participant_id, status)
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

-- Create index for faster queries
CREATE INDEX idx_speaking_requests_event ON public.speaking_requests(event_id, status);
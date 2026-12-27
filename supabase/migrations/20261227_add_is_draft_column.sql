-- Add is_draft column to calendar_events table
ALTER TABLE public.calendar_events
ADD COLUMN IF NOT EXISTS is_draft BOOLEAN NOT NULL DEFAULT false;

-- Enable Draft badge on Dillingen & Murcia Legacy Sealed Showdowns
UPDATE public.calendar_events
SET is_draft = true
WHERE id IN (
  '86c499d2-01bf-4672-8f71-d0c308945338',
  '689230ab-20db-4f9f-80dc-343b93d007dc'
);

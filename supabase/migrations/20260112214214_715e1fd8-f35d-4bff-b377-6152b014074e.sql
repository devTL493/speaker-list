-- Add status column for admin approval workflow
ALTER TABLE public.user_roles 
ADD COLUMN status text NOT NULL DEFAULT 'approved',
ADD COLUMN approved_by uuid,
ADD COLUMN approved_at timestamptz,
ADD COLUMN is_super_admin boolean NOT NULL DEFAULT false;

-- Add constraint for valid statuses
ALTER TABLE public.user_roles 
ADD CONSTRAINT valid_status CHECK (status IN ('pending', 'approved', 'rejected'));

-- Mark existing admins as approved and first one as super admin
UPDATE public.user_roles 
SET is_super_admin = true 
WHERE role = 'admin' 
AND created_at = (SELECT MIN(created_at) FROM public.user_roles WHERE role = 'admin');

-- Create enhanced role check function that considers approval status
CREATE OR REPLACE FUNCTION public.has_approved_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
      AND status = 'approved'
  )
$$;
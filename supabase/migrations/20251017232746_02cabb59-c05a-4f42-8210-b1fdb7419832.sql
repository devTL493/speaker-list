-- Bootstrap Admin Role Creation
-- This migration solves the chicken-and-egg problem of creating the first admin

-- Step 1: Create temporary bootstrap policy
-- This allows the first admin insert ONLY if no admin exists yet
CREATE POLICY "Bootstrap first admin"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (
  NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin')
);

-- Step 2: Insert the first admin role
INSERT INTO public.user_roles (user_id, role) 
VALUES ('955078e3-4792-49b4-aad5-d7a7a69d7669', 'admin')
ON CONFLICT (user_id, role) DO NOTHING;

-- Step 3: Remove the bootstrap policy (no longer needed)
DROP POLICY "Bootstrap first admin" ON public.user_roles;

-- Step 4: Add permanent admin management policies
CREATE POLICY "Admins can insert roles"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update roles"
ON public.user_roles
FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can delete roles"
ON public.user_roles
FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));
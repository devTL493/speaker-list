import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Authorization required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    const { requestUserId, action } = await req.json();

    if (!requestUserId || !action || !['approve', 'reject'].includes(action)) {
      return new Response(
        JSON.stringify({ error: 'Invalid request. Provide requestUserId and action (approve/reject)' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    );

    // Verify the caller is an approved admin
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid authentication' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    // Check caller has approved admin role
    const { data: callerRole, error: roleCheckError } = await supabaseAdmin
      .from('user_roles')
      .select('role, status, is_super_admin')
      .eq('user_id', user.id)
      .eq('role', 'admin')
      .eq('status', 'approved')
      .single();

    if (roleCheckError || !callerRole) {
      return new Response(
        JSON.stringify({ error: 'Only approved admins can manage requests' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      );
    }

    // Get the request to be managed
    const { data: targetRole, error: targetError } = await supabaseAdmin
      .from('user_roles')
      .select('id, user_id, status')
      .eq('user_id', requestUserId)
      .eq('role', 'admin')
      .eq('status', 'pending')
      .single();

    if (targetError || !targetRole) {
      return new Response(
        JSON.stringify({ error: 'Pending request not found' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
      );
    }

    if (action === 'approve') {
      // Approve the request
      const { error: updateError } = await supabaseAdmin
        .from('user_roles')
        .update({
          status: 'approved',
          approved_by: user.id,
          approved_at: new Date().toISOString()
        })
        .eq('id', targetRole.id);

      if (updateError) {
        console.error('Approval error:', updateError);
        throw updateError;
      }

      console.log('Admin request approved:', requestUserId, 'by:', user.id);

      return new Response(
        JSON.stringify({ success: true, message: 'Admin request approved' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    } else {
      // Reject the request - delete the role and optionally the user
      const { error: deleteRoleError } = await supabaseAdmin
        .from('user_roles')
        .delete()
        .eq('id', targetRole.id);

      if (deleteRoleError) {
        console.error('Role deletion error:', deleteRoleError);
        throw deleteRoleError;
      }

      // Optionally delete the user account too
      const { error: deleteUserError } = await supabaseAdmin.auth.admin.deleteUser(requestUserId);
      
      if (deleteUserError) {
        console.error('User deletion warning:', deleteUserError);
        // Don't throw - the role was already deleted
      }

      console.log('Admin request rejected:', requestUserId, 'by:', user.id);

      return new Response(
        JSON.stringify({ success: true, message: 'Admin request rejected' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    console.error('manage-admin-request error:', errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});

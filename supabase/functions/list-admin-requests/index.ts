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
      .select('role, status')
      .eq('user_id', user.id)
      .eq('role', 'admin')
      .eq('status', 'approved')
      .single();

    if (roleCheckError || !callerRole) {
      return new Response(
        JSON.stringify({ error: 'Only approved admins can view requests' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      );
    }

    // Fetch all pending admin requests with user emails
    const { data: pendingRequests, error: fetchError } = await supabaseAdmin
      .from('user_roles')
      .select('id, user_id, created_at')
      .eq('role', 'admin')
      .eq('status', 'pending')
      .order('created_at', { ascending: true });

    if (fetchError) {
      console.error('Fetch error:', fetchError);
      throw fetchError;
    }

    // Get user emails for each request
    const requestsWithEmails = await Promise.all(
      (pendingRequests || []).map(async (request) => {
        const { data: userData } = await supabaseAdmin.auth.admin.getUserById(request.user_id);
        return {
          id: request.id,
          userId: request.user_id,
          email: userData?.user?.email || 'Unknown',
          createdAt: request.created_at
        };
      })
    );

    console.log('Pending requests fetched:', requestsWithEmails.length);

    return new Response(
      JSON.stringify({ requests: requestsWithEmails }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    console.error('list-admin-requests error:', errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function sendStatusNotification(userEmail: string, status: 'approved' | 'rejected') {
  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      console.log('RESEND_API_KEY not configured, skipping email notification');
      return;
    }

    const resend = new Resend(resendApiKey);

    if (status === 'approved') {
      console.log(`Sending approval notification to ${userEmail}`);

      const emailResponse = await resend.emails.send({
        from: "Redeleitung <onboarding@resend.dev>",
        to: [userEmail],
        subject: "Admin-Zugang genehmigt",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #22c55e;">Admin-Zugang genehmigt! ✓</h1>
            <p>Gute Nachrichten! Ihre Anfrage für Admin-Zugang wurde genehmigt.</p>
            <p>Sie können sich jetzt im Admin-Dashboard anmelden und Veranstaltungen verwalten.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
            <p style="color: #888; font-size: 12px;">Diese E-Mail wurde automatisch von Redeleitung gesendet.</p>
          </div>
        `,
      });

      console.log("Approval notification sent:", emailResponse);
    } else {
      console.log(`Sending rejection notification to ${userEmail}`);

      const emailResponse = await resend.emails.send({
        from: "Redeleitung <onboarding@resend.dev>",
        to: [userEmail],
        subject: "Admin-Anfrage abgelehnt",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h1 style="color: #ef4444;">Admin-Anfrage abgelehnt</h1>
            <p>Leider wurde Ihre Anfrage für Admin-Zugang abgelehnt.</p>
            <p>Wenn Sie glauben, dass dies ein Fehler ist, wenden Sie sich bitte an den Administrator.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
            <p style="color: #888; font-size: 12px;">Diese E-Mail wurde automatisch von Redeleitung gesendet.</p>
          </div>
        `,
      });

      console.log("Rejection notification sent:", emailResponse);
    }
  } catch (emailError) {
    console.error('Failed to send email notification:', emailError);
    // Don't throw - email failure shouldn't block the action
  }
}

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

    // Get the target user's email for notification
    const { data: targetUserData } = await supabaseAdmin.auth.admin.getUserById(requestUserId);
    const targetUserEmail = targetUserData?.user?.email;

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

      // Send email notification (non-blocking)
      if (targetUserEmail) {
        await sendStatusNotification(targetUserEmail, 'approved');
      }

      return new Response(
        JSON.stringify({ success: true, message: 'Admin request approved' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    } else {
      // Store email before deletion for notification
      const emailToNotify = targetUserEmail;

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

      // Send email notification (non-blocking)
      if (emailToNotify) {
        await sendStatusNotification(emailToNotify, 'rejected');
      }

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

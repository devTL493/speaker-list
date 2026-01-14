import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function notifySuperAdmins(supabaseAdmin: any, requesterEmail: string) {
  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      console.log('RESEND_API_KEY not configured, skipping email notification');
      return;
    }

    const resend = new Resend(resendApiKey);

    // Get all super admins
    const { data: superAdmins, error: adminError } = await supabaseAdmin
      .from('user_roles')
      .select('user_id')
      .eq('role', 'admin')
      .eq('status', 'approved')
      .eq('is_super_admin', true);

    if (adminError || !superAdmins || superAdmins.length === 0) {
      console.log('No super admins found to notify');
      return;
    }

    // Get super admin emails
    const adminEmails: string[] = [];
    for (const admin of superAdmins) {
      const { data: userData } = await supabaseAdmin.auth.admin.getUserById(admin.user_id);
      if (userData?.user?.email) {
        adminEmails.push(userData.user.email);
      }
    }

    if (adminEmails.length === 0) {
      console.log('No admin emails found');
      return;
    }

    console.log(`Sending new request notification to ${adminEmails.length} super admin(s)`);

    const emailResponse = await resend.emails.send({
      from: "Redeleitung <onboarding@resend.dev>",
      to: adminEmails,
      subject: "Neue Admin-Anfrage eingegangen",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h1 style="color: #333;">Neue Admin-Anfrage</h1>
          <p>Eine neue Anfrage für Admin-Zugang wurde eingereicht:</p>
          <div style="background-color: #f5f5f5; padding: 16px; border-radius: 8px; margin: 16px 0;">
            <p style="margin: 0;"><strong>E-Mail:</strong> ${requesterEmail}</p>
          </div>
          <p>Bitte melden Sie sich im Admin-Dashboard an, um die Anfrage zu bearbeiten.</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
          <p style="color: #888; font-size: 12px;">Diese E-Mail wurde automatisch von Redeleitung gesendet.</p>
        </div>
      `,
    });

    console.log("New request notification sent:", emailResponse);
  } catch (emailError) {
    console.error('Failed to send email notification:', emailError);
    // Don't throw - email failure shouldn't block the request
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email, password } = await req.json();

    if (!email || !password) {
      return new Response(
        JSON.stringify({ error: 'Email and password are required' }),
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

    // Check if user already exists with this email
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const existingUser = existingUsers?.users?.find(u => u.email === email);

    if (existingUser) {
      // Check if they already have a pending or approved admin role
      const { data: existingRole } = await supabaseAdmin
        .from('user_roles')
        .select('status')
        .eq('user_id', existingUser.id)
        .eq('role', 'admin')
        .single();

      if (existingRole) {
        if (existingRole.status === 'pending') {
          return new Response(
            JSON.stringify({ error: 'You already have a pending admin request' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
          );
        }
        if (existingRole.status === 'approved') {
          return new Response(
            JSON.stringify({ error: 'You already have admin access. Please login.' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
          );
        }
      }
    }

    // Create the user
    const { data: userData, error: userError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (userError) {
      console.error('User creation error:', userError);
      throw userError;
    }

    if (!userData.user) {
      throw new Error('User creation failed');
    }

    // Create pending admin role request
    const { error: roleError } = await supabaseAdmin
      .from('user_roles')
      .insert({ 
        user_id: userData.user.id, 
        role: 'admin',
        status: 'pending',
        is_super_admin: false
      });

    if (roleError) {
      console.error('Role creation error:', roleError);
      // Clean up user if role creation fails
      await supabaseAdmin.auth.admin.deleteUser(userData.user.id);
      throw roleError;
    }

    console.log('Admin access request created for:', email);

    // Send email notification to super admins (non-blocking)
    await notifySuperAdmins(supabaseAdmin, email);

    return new Response(
      JSON.stringify({ 
        success: true, 
        userId: userData.user.id,
        message: 'Admin access request submitted. Please wait for approval.'
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    console.error('request-admin-access error:', errorMessage);
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    );
  }
});

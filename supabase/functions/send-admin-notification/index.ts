import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface NotificationRequest {
  type: 'new_request' | 'approved' | 'rejected';
  userEmail: string;
  userName?: string;
}

serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { type, userEmail, userName }: NotificationRequest = await req.json();

    console.log(`Processing ${type} notification for ${userEmail}`);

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

    if (type === 'new_request') {
      // Notify all super admins about the new request
      const { data: superAdmins, error: adminError } = await supabaseAdmin
        .from('user_roles')
        .select('user_id')
        .eq('role', 'admin')
        .eq('status', 'approved')
        .eq('is_super_admin', true);

      if (adminError) {
        console.error('Error fetching super admins:', adminError);
        throw adminError;
      }

      if (!superAdmins || superAdmins.length === 0) {
        console.log('No super admins found to notify');
        return new Response(
          JSON.stringify({ success: true, message: 'No super admins to notify' }),
          { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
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
        return new Response(
          JSON.stringify({ success: true, message: 'No admin emails found' }),
          { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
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
              <p style="margin: 0;"><strong>E-Mail:</strong> ${userEmail}</p>
            </div>
            <p>Bitte melden Sie sich im Admin-Dashboard an, um die Anfrage zu bearbeiten.</p>
            <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
            <p style="color: #888; font-size: 12px;">Diese E-Mail wurde automatisch von Redeleitung gesendet.</p>
          </div>
        `,
      });

      console.log("New request notification sent:", emailResponse);

      return new Response(
        JSON.stringify({ success: true, emailResponse }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    if (type === 'approved') {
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
            <div style="margin: 24px 0;">
              <a href="${Deno.env.get('SUPABASE_URL')?.replace('.supabase.co', '.lovable.app')}/admin" 
                 style="background-color: #22c55e; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
                Zum Admin-Dashboard
              </a>
            </div>
            <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
            <p style="color: #888; font-size: 12px;">Diese E-Mail wurde automatisch von Redeleitung gesendet.</p>
          </div>
        `,
      });

      console.log("Approval notification sent:", emailResponse);

      return new Response(
        JSON.stringify({ success: true, emailResponse }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    if (type === 'rejected') {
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

      return new Response(
        JSON.stringify({ success: true, emailResponse }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Invalid notification type' }),
      { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );

  } catch (error: any) {
    console.error("Error in send-admin-notification:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
});

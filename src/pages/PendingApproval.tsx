import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock, LogOut } from "lucide-react";

export default function PendingApproval() {
  const navigate = useNavigate();

  useEffect(() => {
    const checkStatus = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        navigate("/admin");
        return;
      }

      // Check if status has changed
      const { data } = await supabase.functions.invoke('check-user-admin-status');
      
      if (data?.status === 'approved') {
        navigate("/admin/events");
      } else if (!data?.hasAdminRole) {
        // Request was rejected or doesn't exist
        await supabase.auth.signOut();
        navigate("/admin");
      }
    };

    // Check immediately
    checkStatus();

    // Poll every 10 seconds for status updates
    const interval = setInterval(checkStatus, 10000);

    return () => clearInterval(interval);
  }, [navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/admin");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted/20 to-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-center mb-4">
            <div className="p-3 bg-amber-100 dark:bg-amber-900/30 rounded-full">
              <Clock className="h-12 w-12 text-amber-600 dark:text-amber-400" />
            </div>
          </div>
          <CardTitle className="text-2xl text-center">Genehmigung ausstehend</CardTitle>
          <CardDescription className="text-center">
            Dein Admin-Zugangsantrag wurde eingereicht und wartet auf Genehmigung durch einen bestehenden Administrator.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-muted/50 rounded-lg p-4 text-center">
            <p className="text-sm text-muted-foreground">
              Du wirst automatisch weitergeleitet, sobald dein Antrag genehmigt wurde.
            </p>
          </div>
          <Button onClick={handleLogout} variant="outline" className="w-full">
            <LogOut className="h-4 w-4 mr-2" />
            Abmelden
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

import { speakingModeLabel } from "@/lib/speakingModes";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { LogOut, Trash2, Edit, Users, Calendar, UserPlus, Shield } from "lucide-react";
import { format } from "date-fns";
import AdminRequests from "@/components/AdminRequests";

interface Event {
  id: string;
  title: string;
  description: string | null;
  created_at: string;
  is_active: boolean;
  speaking_mode: string;
  timer_enabled: boolean;
}

interface AdminStatus {
  isSuperAdmin: boolean;
  status: string;
}

export default function AdminDashboard() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteEventId, setDeleteEventId] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    checkAdminAccess();
    fetchEvents();
    fetchPendingCount();
  }, []);

  const checkAdminAccess = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    
    if (!user) {
      navigate("/admin");
      return;
    }

    // Check admin status via edge function
    const { data, error } = await supabase.functions.invoke('check-user-admin-status');
    
    if (error || !data?.hasAdminRole || data?.status !== 'approved') {
      toast({
        title: "Zugriff verweigert",
        description: "Du benötigst genehmigte Admin-Rechte",
        variant: "destructive",
      });
      navigate("/admin");
      return;
    }

    setAdminStatus({
      isSuperAdmin: data.isSuperAdmin,
      status: data.status
    });
  };

  const fetchEvents = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("events_public")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      toast({
        title: "Fehler",
        description: "Events konnten nicht geladen werden",
        variant: "destructive",
      });
    } else {
      setEvents(data || []);
    }
    setLoading(false);
  };

  const fetchPendingCount = async () => {
    try {
      const { data } = await supabase.functions.invoke('list-admin-requests');
      setPendingCount(data?.requests?.length || 0);
    } catch (error) {
      console.error('Failed to fetch pending count:', error);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/admin");
  };

  const handleDeleteEvent = async () => {
    if (!deleteEventId) return;

    const { error } = await supabase
      .from("events")
      .delete()
      .eq("id", deleteEventId);

    if (error) {
      if (error.code === 'PGRST301' || error.message.includes('policy')) {
        toast({
          title: "Zugriff verweigert",
          description: "Admin-Rechte erforderlich",
          variant: "destructive",
        });
        navigate("/admin");
      } else {
        toast({
          title: "Fehler",
          description: "Event konnte nicht gelöscht werden",
          variant: "destructive",
        });
      }
    } else {
      toast({
        title: "Erfolgreich",
        description: "Event wurde gelöscht",
      });
      fetchEvents();
    }
    setDeleteEventId(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-muted/20 to-background">
      <div className="max-w-7xl mx-auto p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-6 sm:mb-8">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold">Admin Dashboard</h1>
              <p className="text-muted-foreground mt-2 flex flex-wrap items-center gap-2">
                Verwalte alle Events
                {adminStatus?.isSuperAdmin && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary/10 text-primary text-xs font-medium rounded-full">
                    <Shield className="h-3 w-3" />
                    Super Admin
                  </span>
                )}
              </p>
            </div>
          </div>
          <Button onClick={handleLogout} variant="outline" className="h-11 w-full sm:h-10 sm:w-auto">
            <LogOut className="h-4 w-4 mr-2" />
            Abmelden
          </Button>
        </div>

        <Tabs defaultValue="events" className="space-y-6">
          <TabsList className="grid h-auto w-full grid-cols-2 sm:inline-flex sm:w-auto">
            <TabsTrigger value="events" className="flex items-center gap-2 py-2.5 sm:py-1.5">
              <Calendar className="h-4 w-4" />
              Events
            </TabsTrigger>
            <TabsTrigger value="requests" className="flex items-center gap-2 py-2.5 sm:py-1.5">
              <UserPlus className="h-4 w-4" />
              Anfragen
              {pendingCount > 0 && (
                <span className="ml-1 px-2 py-0.5 bg-amber-500 text-white text-xs font-medium rounded-full">
                  {pendingCount}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="events">
            {loading ? (
              <div className="text-center py-12">
                <p className="text-muted-foreground">Lade Events...</p>
              </div>
            ) : events.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <Calendar className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                  <p className="text-muted-foreground">Keine Events vorhanden</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
                {events.map((event) => (
                  <Card key={event.id} className={!event.is_active ? "opacity-60" : ""}>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <CardTitle className="line-clamp-2 break-words">{event.title}</CardTitle>
                          <CardDescription className="mt-2">
                            {format(new Date(event.created_at), "dd.MM.yyyy HH:mm")}
                          </CardDescription>
                        </div>
                        <div className={`px-2 py-1 rounded text-xs font-medium ${
                          event.is_active ? "bg-green-500/20 text-green-700 dark:text-green-300" : "bg-gray-500/20 text-gray-700 dark:text-gray-300"
                        }`}>
                          {event.is_active ? "Aktiv" : "Inaktiv"}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {event.description && (
                        <p className="text-sm text-muted-foreground line-clamp-2">
                          {event.description}
                        </p>
                      )}
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Users className="h-3 w-3" />
                        <span>Modus: {speakingModeLabel(event.speaking_mode)}</span>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 h-11 sm:h-9"
                          onClick={() => navigate(`/event/${event.id}`)}
                        >
                          <Edit className="h-3 w-3 mr-1" />
                          Öffnen
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="h-11 w-11 p-0 sm:h-9 sm:w-auto sm:px-3"
                          aria-label="Event löschen"
                          onClick={() => setDeleteEventId(event.id)}
                        >
                          <Trash2 className="h-4 w-4 sm:h-3 sm:w-3" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="requests">
            <AdminRequests />
          </TabsContent>
        </Tabs>
      </div>

      <AlertDialog open={!!deleteEventId} onOpenChange={() => setDeleteEventId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Event löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              Diese Aktion kann nicht rückgängig gemacht werden. Alle zugehörigen Daten werden permanent gelöscht.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteEvent} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { Check, X, UserPlus, Loader2 } from "lucide-react";
import { format } from "date-fns";

interface AdminRequest {
  id: string;
  userId: string;
  email: string;
  createdAt: string;
}

export default function AdminRequests() {
  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    fetchRequests();
  }, []);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('list-admin-requests');
      
      if (error) throw error;
      
      setRequests(data?.requests || []);
    } catch (error: any) {
      console.error('Failed to fetch requests:', error);
      toast({
        title: "Fehler",
        description: "Anfragen konnten nicht geladen werden",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAction = async (userId: string, action: 'approve' | 'reject') => {
    setActionLoading(userId);
    try {
      const { data, error } = await supabase.functions.invoke('manage-admin-request', {
        body: { requestUserId: userId, action }
      });
      
      if (error) throw error;
      
      toast({
        title: action === 'approve' ? "Genehmigt" : "Abgelehnt",
        description: action === 'approve' 
          ? "Admin-Zugang wurde genehmigt" 
          : "Admin-Anfrage wurde abgelehnt",
      });
      
      // Refresh the list
      fetchRequests();
    } catch (error: any) {
      console.error('Action failed:', error);
      toast({
        title: "Fehler",
        description: error.message || "Aktion fehlgeschlagen",
        variant: "destructive",
      });
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <UserPlus className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <p className="text-muted-foreground">Keine ausstehenden Anfragen</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Admin-Anfragen</h2>
        <span className="text-sm text-muted-foreground">
          {requests.length} ausstehend
        </span>
      </div>
      
      <div className="grid gap-4">
        {requests.map((request) => (
          <Card key={request.id}>
            <CardHeader className="pb-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <CardTitle className="text-base break-all">{request.email}</CardTitle>
                  <CardDescription>
                    Angefragt am {format(new Date(request.createdAt), "dd.MM.yyyy HH:mm")}
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-11 flex-1 sm:h-9 sm:flex-none text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-950"
                    onClick={() => handleAction(request.userId, 'approve')}
                    disabled={actionLoading === request.userId}
                  >
                    {actionLoading === request.userId ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    <span className="ml-1">Genehmigen</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-11 flex-1 sm:h-9 sm:flex-none text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950"
                    onClick={() => handleAction(request.userId, 'reject')}
                    disabled={actionLoading === request.userId}
                  >
                    {actionLoading === request.userId ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <X className="h-4 w-4" />
                    )}
                    <span className="ml-1">Ablehnen</span>
                  </Button>
                </div>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  );
}

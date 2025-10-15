import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { UserPlus, UserCheck, UserX, Trash2 } from "lucide-react";
import { TimerConfiguration } from "./TimerConfiguration";

type Props = {
  eventId: string;
  speakingMode: "normal" | "doppel";
  timerConfig: {
    total_debate_time_minutes: number | null;
    speaker_time_seconds: number | null;
    warning_threshold_seconds: number | null;
    timer_enabled: boolean;
    debate_started_at: string | null;
  };
  onTimerUpdate: () => void;
};

type Participant = {
  id: string;
  name: string;
  gender: "male" | "flinta";
  role: "host" | "speaker";
};

type QueueEntry = {
  id: string;
  position: number;
  has_spoken: boolean;
  is_speaking: boolean;
  participant: {
    id: string;
    name: string;
    gender: "male" | "flinta";
  };
};

type SpeakingRequest = {
  id: string;
  participant: {
    id: string;
    name: string;
    gender: "male" | "flinta";
  };
};

export function HostControls({ eventId, speakingMode, timerConfig, onTimerUpdate }: Props) {
  const { toast } = useToast();
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [requests, setRequests] = useState<SpeakingRequest[]>([]);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [deleteConfirmDialog, setDeleteConfirmDialog] = useState<{ id: string; name: string } | null>(null);
  const [newSpeaker, setNewSpeaker] = useState({
    name: "",
    gender: "flinta" as "male" | "flinta",
  });

  const fetchData = async () => {
    // Fetch all participants (speakers only, not hosts)
    const { data: participantsData } = await supabase
      .from("participants")
      .select("*")
      .eq("event_id", eventId)
      .eq("role", "speaker");

    if (participantsData) {
      setParticipants(participantsData);
    }

    // Fetch queue
    const { data: queueData } = await supabase
      .from("queue_entries")
      .select(`
        id,
        position,
        has_spoken,
        is_speaking,
        participant:participants(id, name, gender)
      `)
      .eq("event_id", eventId)
      .order("position");

    if (queueData) {
      setQueue(queueData as any);
    }

    // Fetch pending speaking requests
    const { data: requestsData } = await supabase
      .from("speaking_requests")
      .select(`
        id,
        participant:participants(id, name, gender)
      `)
      .eq("event_id", eventId)
      .eq("status", "pending");

    if (requestsData) {
      setRequests(requestsData as any);
    }
  };

  useEffect(() => {
    if (!eventId) return;

    fetchData();

    // Subscribe to real-time updates with role-based channel names
    const participantsChannel = supabase
      .channel(`participants-host-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participants",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("Host: Participant change detected:", payload);
          fetchData();
        }
      )
      .subscribe((status) => {
        console.log("Host: Participants channel status:", status);
      });

    const queueChannel = supabase
      .channel(`queue-host-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "queue_entries",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("Host: Queue change detected:", payload);
          fetchData();
        }
      )
      .subscribe((status) => {
        console.log("Host: Queue channel status:", status);
      });

    const requestsChannel = supabase
      .channel(`requests-host-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaking_requests",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("Host: Request change detected:", payload);
          fetchData();
        }
      )
      .subscribe((status) => {
        console.log("Host: Requests channel status:", status);
      });

    return () => {
      supabase.removeChannel(participantsChannel);
      supabase.removeChannel(queueChannel);
      supabase.removeChannel(requestsChannel);
    };
  }, [eventId]);

  const handleApproveRequest = async (requestId: string, participantId: string) => {
    try {
      const storedParticipant = localStorage.getItem(`participant_${eventId}`);
      const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;

      if (!sessionToken) {
        toast({
          title: "Error",
          description: "Host authentication required",
          variant: "destructive",
        });
        return;
      }

      // Add to queue
      const { error: queueError } = await supabase.from("queue_entries").insert({
        event_id: eventId,
        participant_id: participantId,
        position: queue.length + 1,
      });

      if (queueError) throw queueError;

      // Delete the request using secure function
      const { error: deleteError } = await supabase.rpc("delete_speaking_request", {
        p_request_id: requestId,
        p_session_token: sessionToken,
        p_event_id: eventId,
      });

      if (deleteError) throw deleteError;

      // Reorder if in doppel mode
      if (speakingMode === "doppel") {
        await supabase.rpc("reorder_queue", { p_event_id: eventId });
      }

      toast({
        title: "Redewunsch akzeptiert",
        description: "Teilnehmer*in wurde zur Redeliste hinzugefügt",
      });
      
      // Immediately refetch to ensure UI is in sync
      await fetchData();
    } catch (error) {
      console.error("Error approving request:", error);
      toast({
        title: "Fehler",
        description: "Konnte Redewunsch nicht akzeptieren",
        variant: "destructive",
      });
      // Refetch on error to restore correct state
      await fetchData();
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    try {
      const storedParticipant = localStorage.getItem(`participant_${eventId}`);
      const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;

      if (!sessionToken) {
        toast({
          title: "Error",
          description: "Host authentication required",
          variant: "destructive",
        });
        return;
      }

      const { error } = await supabase.rpc("delete_speaking_request", {
        p_request_id: requestId,
        p_session_token: sessionToken,
        p_event_id: eventId,
      });

      if (error) throw error;

      toast({
        title: "Redewunsch abgelehnt",
        description: "Der Redewunsch wurde abgelehnt",
      });
      
      // Immediately refetch to ensure UI is in sync
      await fetchData();
    } catch (error) {
      console.error("Error rejecting request:", error);
      toast({
        title: "Fehler",
        description: "Konnte Redewunsch nicht ablehnen",
        variant: "destructive",
      });
      // Refetch on error to restore correct state
      await fetchData();
    }
  };

  const handleAddToQueue = async (participantId: string) => {
    const { error } = await supabase.from("queue_entries").insert({
      event_id: eventId,
      participant_id: participantId,
      position: queue.length + 1,
    });

    if (error) {
      toast({
        title: "Fehler",
        description: "Konnte nicht zur Redeliste hinzufügen",
        variant: "destructive",
      });
      return;
    }

    await fetchData();

    toast({
      title: "Erfolg",
      description: "Zur Redeliste hinzugefügt",
    });
  };

  const handleCreateSpeaker = async (e: React.FormEvent) => {
    e.preventDefault();

    const name = newSpeaker.name.trim();
    
    if (!name || name.length > 100) {
      toast({
        title: "Validierungsfehler",
        description: "Name muss zwischen 1 und 100 Zeichen lang sein",
        variant: "destructive",
      });
      return;
    }

    try {
      // Use server-side function to create speaker
      const { data: authData, error: createError } = await supabase.rpc(
        "join_event_as_speaker",
        {
          p_event_id: eventId,
          p_name: name,
          p_gender: newSpeaker.gender,
          p_passphrase: null,
        }
      );

      if (createError) {
        toast({
          title: "Fehler",
          description: createError.message,
          variant: "destructive",
        });
        return;
      }

      setShowAddDialog(false);
      setNewSpeaker({ name: "", gender: "flinta" });
      await fetchData();

      toast({
        title: "Erfolg",
        description: `${name} wurde zur Lobby hinzugefügt`,
      });
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message || "Konnte Redner*in nicht erstellen",
        variant: "destructive",
      });
    }
  };

  const handleDeleteParticipant = async (participantId: string) => {
    try {
      const storedParticipant = localStorage.getItem(`participant_${eventId}`);
      const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;

      if (!sessionToken) {
        toast({
          title: "Error",
          description: "Host authentication required",
          variant: "destructive",
        });
        return;
      }

      const { error } = await supabase.rpc("delete_participant", {
        p_participant_id: participantId,
        p_session_token: sessionToken,
        p_event_id: eventId,
      });

      if (error) throw error;

      toast({
        title: "Erfolgreich gelöscht",
        description: "Teilnehmer*in wurde aus der Lobby entfernt",
      });

      setDeleteConfirmDialog(null);
      await fetchData();
    } catch (error: any) {
      console.error("Error deleting participant:", error);
      toast({
        title: "Fehler",
        description: error.message || "Konnte Teilnehmer*in nicht löschen",
        variant: "destructive",
      });
      setDeleteConfirmDialog(null);
    }
  };

  // Get participants not in queue (lobby)
  const participantsInQueue = queue.map((entry) => entry.participant.id);
  const lobbyParticipants = participants.filter(
    (p) => !participantsInQueue.includes(p.id)
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Host-Steuerung</CardTitle>
      </CardHeader>
      <CardContent className="px-3 sm:px-6">
        <Tabs defaultValue="lobby" className="w-full">
          <TabsList className="grid w-full grid-cols-3 gap-1 h-auto">
            <TabsTrigger value="lobby" className="flex-col sm:flex-row gap-1 py-2">
              <span className="text-xs sm:text-sm">Lobby</span>
              {lobbyParticipants.length > 0 && (
                <Badge variant="secondary" className="text-xs">{lobbyParticipants.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="requests" className="flex-col sm:flex-row gap-1 py-2">
              <span className="text-xs sm:text-sm">Anfragen</span>
              {requests.length > 0 && (
                <Badge variant="default" className="text-xs">{requests.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="timer" className="flex-col sm:flex-row gap-1 py-2">
              <span className="text-xs sm:text-sm">Timer</span>
            </TabsTrigger>
          </TabsList>


          <TabsContent value="lobby" className="space-y-2 mt-4">
            <Button
              onClick={() => setShowAddDialog(true)}
              className="w-full mb-3"
              variant="outline"
            >
              <UserPlus className="h-4 w-4 mr-2" />
              Redner*in manuell hinzufügen
            </Button>
            
            {lobbyParticipants.map((participant) => (
              <div
                key={participant.id}
                className="p-2 sm:p-3 bg-accent/50 rounded-lg flex justify-between items-center hover:bg-accent/70 transition-colors"
              >
                <div className="flex-1 cursor-pointer" onClick={() => handleAddToQueue(participant.id)}>
                  <p className="font-medium text-sm">{participant.name}</p>
                  <Badge variant="outline" className="text-xs mt-1">
                    {participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="h-8 w-8 p-0"
                    onClick={() => handleAddToQueue(participant.id)}
                  >
                    <UserPlus className="h-4 w-4" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteConfirmDialog({ id: participant.id, name: participant.name });
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
            {lobbyParticipants.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                Alle Teilnehmer*innen sind in der Redeliste
              </p>
            )}
          </TabsContent>

          <TabsContent value="requests" className="space-y-2 mt-4">
            {requests.map((request) => (
              <div
                key={request.id}
                className="p-2 sm:p-3 bg-primary/10 rounded-lg flex flex-col sm:flex-row justify-between gap-2 sm:items-center"
              >
                <div>
                  <p className="font-medium text-sm">{request.participant.name}</p>
                  <Badge variant="outline" className="text-xs mt-1">
                    {request.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => handleApproveRequest(request.id, request.participant.id)}
                    className="flex-1 sm:flex-none text-xs sm:text-sm"
                  >
                    <UserCheck className="h-3 w-3 sm:h-4 sm:w-4 sm:mr-1" />
                    <span className="sm:inline hidden">Akzeptieren</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleRejectRequest(request.id)}
                    className="flex-1 sm:flex-none text-xs sm:text-sm"
                  >
                    <UserX className="h-3 w-3 sm:h-4 sm:w-4 sm:mr-1" />
                    <span className="sm:inline hidden">Ablehnen</span>
                  </Button>
                </div>
              </div>
            ))}
            {requests.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                Keine offenen Redewünsche
              </p>
            )}
          </TabsContent>

          <TabsContent value="timer" className="mt-4">
            <TimerConfiguration
              eventId={eventId}
              currentConfig={timerConfig}
              onConfigUpdate={onTimerUpdate}
            />
          </TabsContent>
        </Tabs>
      </CardContent>

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Redner*in hinzufügen</DialogTitle>
            <DialogDescription>
              Fügen Sie eine neue Person zur Lobby hinzu
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSpeaker} className="space-y-4">
            <div>
              <Label htmlFor="speaker-name">Name *</Label>
              <Input
                id="speaker-name"
                required
                value={newSpeaker.name}
                onChange={(e) => setNewSpeaker({ ...newSpeaker, name: e.target.value })}
                placeholder="Name eingeben"
              />
            </div>
            <div>
              <Label htmlFor="speaker-gender">Geschlecht *</Label>
              <Select
                value={newSpeaker.gender}
                onValueChange={(value: "male" | "flinta") => setNewSpeaker({ ...newSpeaker, gender: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="flinta">FLINTA</SelectItem>
                  <SelectItem value="male">Männlich</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                FLINTA: Frauen, Lesben, Inter, Nicht-binäre, Trans, Agender Personen
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setShowAddDialog(false)} className="flex-1">
                Abbrechen
              </Button>
              <Button type="submit" className="flex-1">
                Hinzufügen
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteConfirmDialog} onOpenChange={(open) => !open && setDeleteConfirmDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Teilnehmer*in entfernen?</AlertDialogTitle>
            <AlertDialogDescription>
              Sind Sie sicher, dass Sie <strong>{deleteConfirmDialog?.name}</strong> aus der Lobby entfernen möchten?
              Diese Aktion kann nicht rückgängig gemacht werden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteConfirmDialog && handleDeleteParticipant(deleteConfirmDialog.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

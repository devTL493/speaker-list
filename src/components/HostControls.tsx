import { useEffect, useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getSessionToken } from "@/lib/sessionToken";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { UserPlus, UserCheck, UserX, Trash2, KeyRound } from "lucide-react";
import { TimerConfiguration } from "./TimerConfiguration";
import { PasswordInput } from "@/components/ui/password-input";

type Props = {
  eventId: string;
  speakingMode: "normal" | "doppel" | "einfach";
  speakingRequestApprovalRequired: boolean;
  onApprovalUpdate: () => void | Promise<void>;
  timerConfig: {
    total_debate_time_minutes: number | null;
    speaker_time_seconds: number | null;
    warning_threshold_seconds: number | null;
    timer_enabled: boolean;
    debate_started_at: string | null;
    actual_debate_start_time: string | null;
    debate_paused: boolean;
    debate_pause_time: string | null;
    debate_accumulated_pause: number;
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

export function HostControls({ eventId, speakingMode, speakingRequestApprovalRequired, onApprovalUpdate, timerConfig, onTimerUpdate }: Props) {
  const { toast } = useToast();
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [requests, setRequests] = useState<SpeakingRequest[]>([]);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [deleteConfirmDialog, setDeleteConfirmDialog] = useState<{ id: string; name: string } | null>(null);
  const [resetPassphraseDialog, setResetPassphraseDialog] = useState<{ id: string; name: string } | null>(null);
  const [newPassphrase, setNewPassphrase] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [approvalSaving, setApprovalSaving] = useState(false);
  const [newSpeaker, setNewSpeaker] = useState({
    name: "",
    gender: "flinta" as "male" | "flinta",
  });

  const fetchData = async () => {
    try {
      console.log("HostControls: fetchData called at", new Date().toISOString());
      
      // Fetch all participants (speakers only, not hosts)
      const { data: participantsData } = await supabase
        .from("participants")
        .select("id, event_id, name, gender, role, created_at")
        .eq("event_id", eventId)
        .eq("role", "speaker");

      console.log("HostControls: Participants fetched:", participantsData?.length || 0);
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
        .order("position")
        .order("created_at")
        .order("id");

      console.log("HostControls: Queue fetched:", queueData?.length || 0, "entries");
      setQueue(queueData || []); // Explicitly set empty array if no data

      // Fetch pending speaking requests
      const { data: requestsData } = await supabase
        .from("speaking_requests")
        .select(`
          id,
          participant:participants(id, name, gender)
        `)
        .eq("event_id", eventId)
        .eq("status", "pending");

      console.log("HostControls: Requests fetched:", requestsData?.length || 0);
      if (requestsData) {
        setRequests(requestsData as any);
      }
    } catch (error) {
      console.error("HostControls: Error in fetchData:", error);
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
        async (payload) => {
          console.log("Host: Queue change detected:", payload);
          // Immediate fetch
          await fetchData();
          // Quick refetch to catch any race conditions
          setTimeout(() => fetchData(), 100);
          // Final safety refetch
          setTimeout(() => fetchData(), 600);
        }
      )
      .subscribe((status) => {
        console.log("Host: Queue channel status:", status);
      });

    // Subscribe to speaker archive changes
    const archiveChannel = supabase
      .channel(`archive-host-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "speaker_archive",
          filter: `event_id=eq.${eventId}`,
        },
        async (payload) => {
          console.log("Host: Archive change detected:", payload);
          // Immediate fetch
          await fetchData();
          // Quick refetch
          setTimeout(() => fetchData(), 200);
          // Final safety refetch
          setTimeout(() => fetchData(), 600);
        }
      )
      .subscribe();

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
      supabase.removeChannel(archiveChannel);
      supabase.removeChannel(requestsChannel);
    };
  }, [eventId]);

  // Force refetch when queue becomes empty to ensure lobby updates
  useEffect(() => {
    if (queue.length === 0) {
      console.log("HostControls: Queue is empty, forcing lobby recalculation");
      const timer = setTimeout(() => {
        fetchData();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [queue.length]);

  // Calculate lobby participants reactively with alphabetical sorting
  const { participantsInQueue, lobbyParticipants } = useMemo(() => {
    const inQueue = queue.map((entry) => entry.participant.id);
    const inLobby = participants
      .filter((p) => !inQueue.includes(p.id))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    
    console.log("HostControls: Lobby calculation", {
      queueSize: queue.length,
      participantsInQueue: inQueue,
      lobbyCount: inLobby.length,
    });
    
    return {
      participantsInQueue: inQueue,
      lobbyParticipants: inLobby,
    };
  }, [queue, participants]);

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
      const { error: queueError } = await supabase.rpc("add_to_queue", {
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_participant_id: participantId,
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
        await supabase.rpc("reorder_queue", { p_event_id: eventId, p_session_token: sessionToken });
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
    const { error } = await supabase.rpc("add_to_queue", {
      p_event_id: eventId,
      p_session_token: getSessionToken(eventId),
      p_participant_id: participantId,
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

  const handleResetPassphrase = async (participantId: string) => {
    if (newPassphrase.length < 4) {
      toast({
        title: "Validierungsfehler",
        description: "Passwort muss mindestens 4 Zeichen lang sein",
        variant: "destructive",
      });
      return;
    }

    setResetLoading(true);
    try {
      const storedParticipant = localStorage.getItem(`participant_${eventId}`);
      const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;

      if (!sessionToken) throw new Error("Host authentication required");

      const { error } = await supabase.rpc("reset_participant_passphrase", {
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_participant_id: participantId,
        p_new_passphrase: newPassphrase,
      });

      if (error) throw error;

      toast({
        title: "Passwort zurückgesetzt",
        description: `Passwort für ${resetPassphraseDialog?.name} wurde geändert`,
      });
      setResetPassphraseDialog(null);
      setNewPassphrase("");
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message || "Konnte Passwort nicht zurücksetzen",
        variant: "destructive",
      });
    } finally {
      setResetLoading(false);
    }
  };

  const handleApprovalToggle = async (approvalRequired: boolean) => {
    if (approvalSaving) return;

    setApprovalSaving(true);
    try {
      const { error } = await supabase.rpc("update_speaking_request_approval", {
        p_event_id: eventId,
        p_session_token: getSessionToken(eventId),
        p_approval_required: approvalRequired,
      });

      if (error) throw error;

      await onApprovalUpdate();
      toast({
        title: approvalRequired ? "Host-Bestätigung aktiviert" : "Direkte Anmeldung aktiviert",
        description: approvalRequired
          ? "Redewünsche müssen wieder akzeptiert oder abgelehnt werden."
          : "Redner*innen können sich jetzt selbst zur Redeliste hinzufügen.",
      });
    } catch (error) {
      console.error("Error updating speaking request approval:", error);
      toast({
        title: "Fehler",
        description: "Die Einstellung konnte nicht geändert werden.",
        variant: "destructive",
      });
    } finally {
      setApprovalSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Host-Steuerung</CardTitle>
      </CardHeader>
      <CardContent className="px-3 sm:px-6">
        <div className="mb-4 flex items-center justify-between gap-4 rounded-lg border bg-accent/20 p-3 sm:p-4">
          <div className="min-w-0">
            <Label htmlFor="speaking-request-approval" className="text-sm font-medium">
              Host-Bestätigung für Redewünsche
            </Label>
            <p className="mt-1 text-xs text-muted-foreground">
              {speakingRequestApprovalRequired
                ? "Du akzeptierst oder lehnst jeden Redewunsch."
                : "Redner*innen können sich ohne Bestätigung direkt zur Redeliste hinzufügen."}
            </p>
          </div>
          <Switch
            id="speaking-request-approval"
            checked={speakingRequestApprovalRequired}
            onCheckedChange={handleApprovalToggle}
            disabled={approvalSaving}
            aria-label="Host-Bestätigung für Redewünsche"
          />
        </div>

        <Tabs defaultValue="lobby" className="w-full">
          <TabsList className="grid w-full grid-cols-2 gap-1 h-auto">
            <TabsTrigger value="lobby" className="flex-col sm:flex-row gap-1 py-2">
              <span className="text-xs sm:text-sm">Lobby</span>
              {lobbyParticipants.length > 0 && (
                <Badge variant="secondary" className="text-xs">{lobbyParticipants.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="timer" className="flex-col sm:flex-row gap-1 py-2">
              <span className="text-xs sm:text-sm">Timer</span>
            </TabsTrigger>
          </TabsList>


          <TabsContent value="lobby" className="space-y-2 mt-4">
            <Button
              onClick={() => setShowAddDialog(true)}
              className="w-full mb-3 h-11 sm:h-10"
              variant="outline"
            >
              <UserPlus className="h-4 w-4 mr-2" />
              Redner*in manuell hinzufügen
            </Button>
            
            {lobbyParticipants.map((participant) => (
              <div
                key={participant.id}
                className="p-2 sm:p-3 bg-accent/50 rounded-lg flex justify-between items-center gap-2 hover:bg-accent/70 transition-colors"
              >
                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => handleAddToQueue(participant.id)}>
                  <p className="font-medium text-sm break-words">{participant.name}</p>
                  <Badge variant="outline" className="text-xs mt-1">
                    {participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                  </Badge>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="h-11 w-11 p-0 sm:h-8 sm:w-8"
                    aria-label="Zur Redeliste hinzufügen"
                    onClick={() => handleAddToQueue(participant.id)}
                  >
                    <UserPlus className="h-4 w-4" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="h-11 w-11 p-0 sm:h-8 sm:w-8"
                    aria-label="Passwort zurücksetzen"
                    onClick={(e) => {
                      e.stopPropagation();
                      setResetPassphraseDialog({ id: participant.id, name: participant.name });
                    }}
                    title="Passwort zurücksetzen"
                  >
                    <KeyRound className="h-4 w-4" />
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="h-11 w-11 p-0 sm:h-8 sm:w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                    aria-label="Teilnehmer*in entfernen"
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
              Füge eine neue Person zur Lobby hinzu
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
              Bist du sicher, dass du <strong>{deleteConfirmDialog?.name}</strong> aus der Lobby entfernen möchtest?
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

      <Dialog open={!!resetPassphraseDialog} onOpenChange={(open) => {
        if (!open) {
          setResetPassphraseDialog(null);
          setNewPassphrase("");
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Passwort zurücksetzen</DialogTitle>
            <DialogDescription>
              Neues Passwort für <strong>{resetPassphraseDialog?.name}</strong> festlegen
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => {
            e.preventDefault();
            if (resetPassphraseDialog) handleResetPassphrase(resetPassphraseDialog.id);
          }} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-passphrase">Neues Passwort (mind. 4 Zeichen)</Label>
              <PasswordInput
                id="new-passphrase"
                value={newPassphrase}
                onChange={(e) => setNewPassphrase(e.target.value)}
                placeholder="Neues Passwort"
                required
                disabled={resetLoading}
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => {
                setResetPassphraseDialog(null);
                setNewPassphrase("");
              }} className="flex-1">
                Abbrechen
              </Button>
              <Button type="submit" className="flex-1" disabled={resetLoading || newPassphrase.length < 4}>
                {resetLoading ? "Wird gespeichert..." : "Zurücksetzen"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

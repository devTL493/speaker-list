import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Play, Check, Trash2, ArrowUp, ArrowDown, RefreshCw, UserPlus, Users, UserCheck, UserX, History } from "lucide-react";

type Props = {
  eventId: string;
  speakingMode: "normal" | "doppel";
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

type ArchiveEntry = {
  id: string;
  participant: {
    name: string;
    gender: "male" | "flinta";
  };
  spoke_at: string;
};

export function HostControls({ eventId, speakingMode }: Props) {
  const { toast } = useToast();
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [requests, setRequests] = useState<SpeakingRequest[]>([]);
  const [archive, setArchive] = useState<ArchiveEntry[]>([]);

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

    // Fetch speaker archive
    const { data: archiveData } = await supabase
      .from("speaker_archive")
      .select(`
        id,
        spoke_at,
        participant:participants(name, gender)
      `)
      .eq("event_id", eventId)
      .order("spoke_at", { ascending: false });

    if (archiveData) {
      setArchive(archiveData as any);
    }
  };

  useEffect(() => {
    if (!eventId) return;

    fetchData();

    // Subscribe to real-time updates
    const participantsChannel = supabase
      .channel(`participants-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participants",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          fetchData();
        }
      )
      .subscribe();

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
        () => {
          fetchData();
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
        () => {
          fetchData();
        }
      )
      .subscribe();

    const archiveChannel = supabase
      .channel(`archive-host-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaker_archive",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          fetchData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(participantsChannel);
      supabase.removeChannel(queueChannel);
      supabase.removeChannel(requestsChannel);
      supabase.removeChannel(archiveChannel);
    };
  }, [eventId]);

  const handleApproveRequest = async (requestId: string, participantId: string) => {
    // Add to queue
    await supabase.from("queue_entries").insert({
      event_id: eventId,
      participant_id: participantId,
      position: queue.length + 1,
    });

    // Delete the request
    await supabase.from("speaking_requests").delete().eq("id", requestId);

    await fetchData();

    toast({
      title: "Redewunsch akzeptiert",
      description: "Teilnehmer*in wurde zur Redeliste hinzugefügt",
    });
  };

  const handleRejectRequest = async (requestId: string) => {
    await supabase.from("speaking_requests").delete().eq("id", requestId);

    toast({
      title: "Redewunsch abgelehnt",
      description: "Der Redewunsch wurde abgelehnt",
    });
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

  const handleStartSpeaking = async (entryId: string) => {
    // Mark all others as not speaking
    await supabase
      .from("queue_entries")
      .update({ is_speaking: false })
      .eq("event_id", eventId);

    // Mark this one as speaking
    await supabase
      .from("queue_entries")
      .update({ is_speaking: true })
      .eq("id", entryId);

    toast({
      title: "Redner*in aktiv",
      description: "Der/Die Redner*in ist jetzt aktiv",
    });
  };

  const handleMarkSpoken = async (entryId: string, participantId: string) => {
    // Add to archive
    await supabase.from("speaker_archive").insert({
      event_id: eventId,
      participant_id: participantId,
    });

    // Remove from queue and return to lobby
    await supabase.from("queue_entries").delete().eq("id", entryId);
    
    // Reorder remaining entries
    await supabase.rpc("reorder_queue", { p_event_id: eventId });

    toast({
      title: "Als gesprochen markiert",
      description: "Der/Die Redner*in kann jetzt erneut hinzugefügt werden",
    });
  };

  const handleRemoveFromQueue = async (entryId: string) => {
    await supabase.from("queue_entries").delete().eq("id", entryId);

    // Reorder remaining entries
    await supabase.rpc("reorder_queue", { p_event_id: eventId });

    toast({
      title: "Aus der Liste entfernt",
      description: "Der/Die Redner*in wurde aus der Redeliste entfernt",
    });
  };

  const handleMoveUp = async (entry: QueueEntry) => {
    if (entry.position <= 1) return;

    const prevEntry = queue.find((e) => e.position === entry.position - 1);
    if (!prevEntry) return;

    await supabase
      .from("queue_entries")
      .update({ position: entry.position })
      .eq("id", prevEntry.id);

    await supabase
      .from("queue_entries")
      .update({ position: entry.position - 1 })
      .eq("id", entry.id);
  };

  const handleMoveDown = async (entry: QueueEntry) => {
    const nextEntry = queue.find((e) => e.position === entry.position + 1);
    if (!nextEntry) return;

    await supabase
      .from("queue_entries")
      .update({ position: entry.position })
      .eq("id", nextEntry.id);

    await supabase
      .from("queue_entries")
      .update({ position: entry.position + 1 })
      .eq("id", entry.id);
  };

  const handleReorderByMode = async () => {
    await supabase.rpc("reorder_queue", { p_event_id: eventId });

    toast({
      title: "Redeliste neu sortiert",
      description: `Redeliste gemäß ${speakingMode === "normal" ? "Normal" : "Doppel"} Quotiert neu sortiert`,
    });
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
      <CardContent>
        <Tabs defaultValue="queue" className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="queue">
              Redeliste
              {queue.length > 0 && (
                <Badge variant="secondary" className="ml-2">{queue.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="lobby">
              Lobby
              {lobbyParticipants.length > 0 && (
                <Badge variant="secondary" className="ml-2">{lobbyParticipants.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="requests">
              Anfragen
              {requests.length > 0 && (
                <Badge variant="default" className="ml-2">{requests.length}</Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="archive">
              Archiv
              {archive.length > 0 && (
                <Badge variant="secondary" className="ml-2">{archive.length}</Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="queue" className="space-y-3 mt-4">
            <Button onClick={handleReorderByMode} variant="outline" className="w-full">
              <RefreshCw className="mr-2 h-4 w-4" />
              Neu sortieren nach {speakingMode === "normal" ? "Normal" : "Doppel"} Quotiert
            </Button>

            <div className="space-y-2">
              {queue.map((entry, index) => (
                <div key={entry.id} className="p-3 bg-accent/50 rounded-lg space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-medium text-sm">{entry.participant.name}</p>
                      <div className="flex gap-1 mt-1">
                        <Badge variant="outline" className="text-xs">
                          {entry.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                        </Badge>
                        {entry.is_speaking && (
                          <Badge variant="default" className="text-xs">
                            Spricht
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleMoveUp(entry)}
                        disabled={index === 0}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleMoveDown(entry)}
                        disabled={index === queue.length - 1}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {!entry.is_speaking && (
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => handleStartSpeaking(entry.id)}
                        className="flex-1"
                      >
                        <Play className="mr-1 h-3 w-3" />
                        Starten
                      </Button>
                    )}
                    {entry.is_speaking && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleMarkSpoken(entry.id, entry.participant.id)}
                        className="flex-1"
                      >
                        <Check className="mr-1 h-3 w-3" />
                        Fertig
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleRemoveFromQueue(entry.id)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
              {queue.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">
                  Keine Redner*innen in der Liste
                </p>
              )}
            </div>
          </TabsContent>

          <TabsContent value="lobby" className="space-y-2 mt-4">
            {lobbyParticipants.map((participant) => (
              <div
                key={participant.id}
                className="p-3 bg-accent/50 rounded-lg flex justify-between items-center hover:bg-accent/70 transition-colors cursor-pointer"
                onClick={() => handleAddToQueue(participant.id)}
              >
                <div>
                  <p className="font-medium">{participant.name}</p>
                  <Badge variant="outline" className="text-xs mt-1">
                    {participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                  </Badge>
                </div>
                <Button size="sm" variant="ghost">
                  <UserPlus className="h-4 w-4" />
                </Button>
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
                className="p-3 bg-primary/10 rounded-lg flex justify-between items-center"
              >
                <div>
                  <p className="font-medium">{request.participant.name}</p>
                  <Badge variant="outline" className="text-xs mt-1">
                    {request.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => handleApproveRequest(request.id, request.participant.id)}
                  >
                    <UserCheck className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleRejectRequest(request.id)}
                  >
                    <UserX className="h-4 w-4" />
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

          <TabsContent value="archive" className="space-y-2 mt-4">
            {archive.map((entry, index) => (
              <div
                key={entry.id}
                className="flex items-center justify-between p-2 bg-accent/30 rounded text-sm"
              >
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">#{index + 1}</span>
                  <span className="font-medium">{entry.participant.name}</span>
                </div>
                <Badge variant="outline" className="text-xs">
                  {entry.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                </Badge>
              </div>
            ))}
            {archive.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                Noch keine Redner*innen im Archiv
              </p>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

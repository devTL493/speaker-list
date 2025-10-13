import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Bell, Play, Check, Trash2, ArrowUp, ArrowDown, RefreshCw } from "lucide-react";

type Props = {
  eventId: string;
  speakingMode: "normal" | "doppel";
};

type JoinRequest = {
  id: string;
  name: string;
  gender: "male" | "flinta";
  status: "pending" | "approved" | "rejected";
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

export function HostControls({ eventId, speakingMode }: Props) {
  const { toast } = useToast();
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [queue, setQueue] = useState<QueueEntry[]>([]);

  useEffect(() => {
    if (!eventId) return;

    const fetchData = async () => {
      // Fetch join requests
      const { data: requestsData } = await supabase
        .from("join_requests")
        .select("*")
        .eq("event_id", eventId)
        .eq("status", "pending");

      if (requestsData) {
        setRequests(requestsData);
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
    };

    fetchData();

    // Subscribe to real-time updates
    const requestsChannel = supabase
      .channel(`requests-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "join_requests",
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

    return () => {
      supabase.removeChannel(requestsChannel);
      supabase.removeChannel(queueChannel);
    };
  }, [eventId]);

  const handleApproveRequest = async (requestId: string, name: string, gender: "male" | "flinta") => {
    // Create participant
    const { data: participant, error: participantError } = await supabase
      .from("participants")
      .insert({
        event_id: eventId,
        name,
        gender,
        role: "speaker",
      })
      .select()
      .single();

    if (participantError) {
      toast({
        title: "Fehler",
        description: "Teilnehmer*in konnte nicht hinzugefügt werden",
        variant: "destructive",
      });
      return;
    }

    // Add to queue
    await supabase.from("queue_entries").insert({
      event_id: eventId,
      participant_id: participant.id,
      position: queue.length + 1,
    });

    // Update request status
    await supabase
      .from("join_requests")
      .update({ status: "approved" })
      .eq("id", requestId);

    toast({
      title: "Erfolg",
      description: `${name} wurde zur Redeliste hinzugefügt`,
    });
  };

  const handleRejectRequest = async (requestId: string) => {
    await supabase
      .from("join_requests")
      .update({ status: "rejected" })
      .eq("id", requestId);

    toast({
      title: "Anfrage abgelehnt",
      description: "Die Beitrittsanfrage wurde abgelehnt",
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

  const handleMarkSpoken = async (entryId: string) => {
    await supabase
      .from("queue_entries")
      .update({ has_spoken: true, is_speaking: false })
      .eq("id", entryId);

    toast({
      title: "Als gesprochen markiert",
      description: "Der/Die Redner*in wurde als gesprochen markiert",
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

  return (
    <div className="space-y-4">
      {requests.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Bell className="h-5 w-5" />
              Beitrittsanfragen
              <Badge variant="destructive">{requests.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {requests.map((request) => (
              <div key={request.id} className="p-3 bg-accent/50 rounded-lg space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-medium">{request.name}</p>
                    <Badge variant="outline" className="text-xs mt-1">
                      {request.gender === "flinta" ? "FLINTA" : "Männlich"}
                    </Badge>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => handleApproveRequest(request.id, request.name, request.gender)}
                    className="flex-1"
                  >
                    <Check className="mr-1 h-3 w-3" />
                    Genehmigen
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleRejectRequest(request.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Listensteuerung</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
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
                      {entry.has_spoken && (
                        <Badge variant="secondary" className="text-xs">
                          Gesprochen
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
                  {!entry.is_speaking && !entry.has_spoken && (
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
                      onClick={() => handleMarkSpoken(entry.id)}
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
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

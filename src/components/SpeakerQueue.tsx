import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Mic, Clock, Hand } from "lucide-react";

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

type Participant = {
  id: string;
  name: string;
  role: "host" | "speaker";
  gender: "male" | "flinta";
};

type Props = {
  eventId: string;
  participant: Participant | null;
};

export function SpeakerQueue({ eventId, participant }: Props) {
  const { toast } = useToast();
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [hasActiveRequest, setHasActiveRequest] = useState(false);
  const [isInQueue, setIsInQueue] = useState(false);

  useEffect(() => {
    if (!eventId) return;

    const fetchQueue = async () => {
      const { data, error } = await supabase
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

      if (error) {
        console.error("Error fetching queue:", error);
        return;
      }

      setQueue(data as any);
      
      // Check if current participant is in queue
      if (participant) {
        const inQueue = (data as any[]).some(
          (entry: QueueEntry) => entry.participant.id === participant.id
        );
        setIsInQueue(inQueue);
      }
    };

    const checkActiveRequest = async () => {
      if (!participant) return;
      
      const { data } = await supabase
        .from("speaking_requests")
        .select("id")
        .eq("event_id", eventId)
        .eq("participant_id", participant.id)
        .eq("status", "pending")
        .maybeSingle();
      
      setHasActiveRequest(!!data);
    };

    fetchQueue();
    checkActiveRequest();

    // Subscribe to real-time updates
    const queueChannel = supabase
      .channel(`queue-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "queue_entries",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          fetchQueue();
        }
      )
      .subscribe();

    const requestsChannel = supabase
      .channel(`requests-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaking_requests",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          checkActiveRequest();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(queueChannel);
      supabase.removeChannel(requestsChannel);
    };
  }, [eventId, participant]);

  const currentSpeaker = queue.find((entry) => entry.is_speaking);

  const handleRequestToSpeak = async () => {
    if (!participant) return;

    const { error } = await supabase
      .from("speaking_requests")
      .insert({
        event_id: eventId,
        participant_id: participant.id,
      });

    if (error) {
      toast({
        title: "Fehler",
        description: "Anfrage konnte nicht gesendet werden",
        variant: "destructive",
      });
      return;
    }

    setHasActiveRequest(true);
    toast({
      title: "Anfrage gesendet",
      description: "Der Host wurde über Ihren Redewunsch informiert",
    });
  };

  const canRequestToSpeak = participant && 
    participant.role === "speaker" && 
    !isInQueue && 
    !hasActiveRequest;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Mic className="h-5 w-5" />
            Redeliste
          </CardTitle>
          {canRequestToSpeak && (
            <Button onClick={handleRequestToSpeak} size="sm">
              <Hand className="mr-2 h-4 w-4" />
              Redewunsch anmelden
            </Button>
          )}
          {hasActiveRequest && (
            <Badge variant="secondary">Anfrage gesendet</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {currentSpeaker && (
          <div className="p-4 bg-primary/10 rounded-lg border-2 border-primary">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-primary">Spricht gerade</p>
                <p className="text-lg font-semibold">{currentSpeaker.participant.name}</p>
              </div>
              <Badge variant="default" className="text-sm">
                {currentSpeaker.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
              </Badge>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Als Nächstes</p>
          {queue
            .filter((entry) => !entry.is_speaking)
            .map((entry, index) => (
              <div
                key={entry.id}
                className="flex items-center justify-between p-3 bg-accent/50 rounded-lg"
              >
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-muted-foreground w-6">
                    #{index + 1}
                  </span>
                  <div>
                    <p className="font-medium">{entry.participant.name}</p>
                    {entry.has_spoken && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        Hat gesprochen
                      </p>
                    )}
                  </div>
                </div>
                <Badge variant="outline">
                  {entry.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                </Badge>
              </div>
            ))}
          {queue.filter((e) => !e.is_speaking).length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">
              Niemand in der Redeliste
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

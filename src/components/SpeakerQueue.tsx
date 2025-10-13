import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Mic, Clock } from "lucide-react";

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
  const [queue, setQueue] = useState<QueueEntry[]>([]);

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
    };

    fetchQueue();

    // Subscribe to real-time updates
    const channel = supabase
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

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  const currentSpeaker = queue.find((entry) => entry.is_speaking);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mic className="h-5 w-5" />
          Redeliste
        </CardTitle>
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

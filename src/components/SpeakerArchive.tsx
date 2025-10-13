import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Archive, Clock } from "lucide-react";
import { format } from "date-fns";
import { de } from "date-fns/locale";

type ArchiveEntry = {
  id: string;
  spoke_at: string;
  participant: {
    id: string;
    name: string;
    gender: "male" | "flinta";
  };
};

type Props = {
  eventId: string;
};

export function SpeakerArchive({ eventId }: Props) {
  const [archive, setArchive] = useState<ArchiveEntry[]>([]);

  useEffect(() => {
    if (!eventId) return;

    const fetchArchive = async () => {
      const { data, error } = await supabase
        .from("speaker_archive")
        .select(`
          id,
          spoke_at,
          participant:participants(id, name, gender)
        `)
        .eq("event_id", eventId)
        .order("spoke_at", { ascending: false });

      if (error) {
        console.error("Error fetching archive:", error);
        return;
      }

      setArchive(data as any);
    };

    fetchArchive();

    // Subscribe to real-time updates
    const channel = supabase
      .channel(`archive-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaker_archive",
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          fetchArchive();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId]);

  if (archive.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Archive className="h-5 w-5" />
          Redner-Archiv
          <Badge variant="secondary">{archive.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {archive.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center justify-between p-3 bg-accent/30 rounded-lg"
            >
              <div>
                <p className="font-medium">{entry.participant.name}</p>
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {format(new Date(entry.spoke_at), "HH:mm", { locale: de })} Uhr
                </p>
              </div>
              <Badge variant="outline">
                {entry.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
              </Badge>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Save, CheckCircle2 } from "lucide-react";
import { debounce } from "@/lib/utils";

type Participant = {
  id: string;
  name: string;
  role: "host" | "speaker";
  gender: "male" | "flinta";
};

interface EventNotepadProps {
  eventId: string;
  participant: Participant | null;
  className?: string;
}

export function EventNotepad({ eventId, participant, className }: EventNotepadProps) {
  const { toast } = useToast();
  const [content, setContent] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  // Fetch notes on mount
  useEffect(() => {
    if (!participant) return;

    const fetchNotes = async () => {
      const { data, error } = await supabase
        .from("participant_notes")
        .select("*")
        .eq("participant_id", participant.id)
        .eq("event_id", eventId)
        .maybeSingle();

      if (error) {
        console.error("Error fetching notes:", error);
        return;
      }

      if (data) {
        setContent(data.content || "");
        setLastSaved(new Date(data.updated_at));
      }
    };

    fetchNotes();
  }, [eventId, participant]);

  // Debounced save function
  const saveNotes = useCallback(
    debounce(async (newContent: string) => {
      if (!participant) return;

      setIsSaving(true);

      try {
        const { data: existing } = await supabase
          .from("participant_notes")
          .select("id")
          .eq("participant_id", participant.id)
          .eq("event_id", eventId)
          .maybeSingle();

        if (existing) {
          // Update existing note
          const { error } = await supabase
            .from("participant_notes")
            .update({ content: newContent })
            .eq("id", existing.id);

          if (error) throw error;
        } else {
          // Insert new note
          const { error } = await supabase
            .from("participant_notes")
            .insert({
              participant_id: participant.id,
              event_id: eventId,
              content: newContent,
            });

          if (error) throw error;
        }

        setLastSaved(new Date());
      } catch (error: any) {
        console.error("Error saving notes:", error);
        toast({
          title: "Fehler",
          description: "Notizen konnten nicht gespeichert werden",
          variant: "destructive",
        });
      } finally {
        setIsSaving(false);
      }
    }, 500),
    [eventId, participant, toast]
  );

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = e.target.value;
    setContent(newContent);
    saveNotes(newContent);
  };

  if (!participant) return null;

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg">Notizen</CardTitle>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            {isSaving ? (
              <>
                <Save className="h-4 w-4 animate-pulse" />
                <span>Speichert...</span>
              </>
            ) : lastSaved ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-green-600" />
                <span>Gespeichert</span>
              </>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Textarea
          value={content}
          onChange={handleContentChange}
          placeholder="Ihre persönlichen Notizen..."
          className="min-h-[300px] resize-none"
        />
        <p className="text-xs text-muted-foreground mt-2">
          Diese Notizen sind nur für Sie sichtbar
        </p>
      </CardContent>
    </Card>
  );
}

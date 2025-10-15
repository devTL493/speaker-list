import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Save, CheckCircle2 } from "lucide-react";
import { debounce } from "@/lib/utils";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { FloatingToolbar } from "./FloatingToolbar";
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
export function EventNotepad({
  eventId,
  participant,
  className
}: EventNotepadProps) {
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [initialContent, setInitialContent] = useState("");

  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none focus:outline-none min-h-[700px] p-3",
      },
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      saveNotes(html);
    },
  });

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
        const content = data.content || "";
        setInitialContent(content);
        if (editor) {
          editor.commands.setContent(content);
        }
        setLastSaved(new Date(data.updated_at));
      }
    };
    fetchNotes();
  }, [eventId, participant]);

  // Update editor when initialContent changes
  useEffect(() => {
    if (editor && initialContent) {
      editor.commands.setContent(initialContent);
    }
  }, [editor, initialContent]);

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
  if (!participant || !editor) return null;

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
        <div className="relative rounded-md border border-input bg-background">
          <EditorContent editor={editor} />
          <FloatingToolbar editor={editor} />
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Diese Notizen siehst nur du.
        </p>
      </CardContent>
    </Card>
  );
}
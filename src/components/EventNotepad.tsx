import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Save, CheckCircle2 } from "lucide-react";
import { debounce } from "@/lib/utils";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { FontFamily, FontSize, LineHeight, TextStyle } from "@tiptap/extension-text-style";
import { BulletList, OrderedList, TaskItem, TaskList } from "@tiptap/extension-list";
import { FloatingToolbar } from "./FloatingToolbar";
import { listIndentAttribute, NotesListKeyboard } from "@/lib/notesLists";

const StyledBulletList = BulletList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      indent: listIndentAttribute,
      listStyleType: {
        default: "disc",
        parseHTML: element => element.style.listStyleType || "disc",
        renderHTML: attributes => ({
          style: `list-style-type: ${attributes.listStyleType || "disc"}`,
        }),
      },
    };
  },
}).configure({ keepAttributes: true });

const StyledOrderedList = OrderedList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      indent: listIndentAttribute,
      listStyleType: {
        default: "decimal",
        parseHTML: element => element.style.listStyleType || "decimal",
        renderHTML: attributes => ({
          style: `list-style-type: ${attributes.listStyleType || "decimal"}`,
        }),
      },
    };
  },
}).configure({ keepAttributes: true });

const IndentedTaskList = TaskList.extend({
  addAttributes() {
    return { ...this.parent?.(), indent: listIndentAttribute };
  },
});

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

  // Get session token from localStorage
  const getSessionToken = useCallback(() => {
    const storedParticipant = localStorage.getItem(`participant_${eventId}`);
    if (storedParticipant) {
      const parsed = JSON.parse(storedParticipant);
      return parsed.session_token;
    }
    return null;
  }, [eventId]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        bulletList: false,
        orderedList: false,
        underline: false,
      }),
      Underline,
      TextStyle,
      FontFamily,
      FontSize,
      LineHeight,
      StyledBulletList,
      StyledOrderedList,
      IndentedTaskList,
      TaskItem.configure({ nested: true }),
      NotesListKeyboard,
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class: "personal-notes prose prose-sm max-w-none focus:outline-none min-h-[700px] p-3",
        role: "textbox",
        "aria-label": "Persönliche Notizen",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      saveNotes(html);
    },
  });

  // Fetch notes on mount using secure RPC function
  useEffect(() => {
    if (!participant) return;
    
    const fetchNotes = async () => {
      const sessionToken = getSessionToken();
      if (!sessionToken) {
        console.error("No session token found");
        return;
      }

      const { data, error } = await supabase.rpc("get_my_notes", {
        p_event_id: eventId,
        p_session_token: sessionToken,
      });
      
      if (error) {
        console.error("Error fetching notes:", error);
        return;
      }
      
      if (data && data.length > 0) {
        const noteData = data[0];
        const content = noteData.content || "";
        setInitialContent(content);
        if (editor) {
          editor.commands.setContent(content, { emitUpdate: false });
        }
        setLastSaved(new Date(noteData.updated_at));
      }
    };
    
    fetchNotes();
  }, [eventId, participant, getSessionToken]);

  // Update editor when initialContent changes
  useEffect(() => {
    if (editor && initialContent) {
      editor.commands.setContent(initialContent, { emitUpdate: false });
    }
  }, [editor, initialContent]);

  // Debounced save function using secure RPC
  const saveNotes = useCallback(
    debounce(async (newContent: string) => {
      if (!participant) return;
      
      const sessionToken = getSessionToken();
      if (!sessionToken) {
        console.error("No session token found");
        return;
      }
      
      setIsSaving(true);
      try {
        const { error } = await supabase.rpc("save_my_notes", {
          p_event_id: eventId,
          p_session_token: sessionToken,
          p_content: newContent,
        });
        
        if (error) throw error;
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
    [eventId, participant, toast, getSessionToken]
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
        <div className="relative overflow-hidden rounded-md border border-input bg-background">
          <FloatingToolbar editor={editor} />
          <EditorContent editor={editor} />
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Diese Notizen siehst nur du.
        </p>
      </CardContent>
    </Card>
  );
}
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SpeakerQueue } from "@/components/SpeakerQueue";
import { HostControls } from "@/components/HostControls";
import { EventSharing } from "@/components/EventSharing";
import { Navigation } from "@/components/Navigation";
import { SpeakerArchive } from "@/components/SpeakerArchive";

type Event = {
  id: string;
  title: string;
  description: string | null;
  speaking_mode: "normal" | "doppel";
  host_password: string;
};

type Participant = {
  id: string;
  name: string;
  role: "host" | "speaker";
  gender: "male" | "flinta";
};

export default function Event() {
  const { eventId } = useParams();
  const { toast } = useToast();
  const [event, setEvent] = useState<Event | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [showJoinDialog, setShowJoinDialog] = useState(true);
  const [joinForm, setJoinForm] = useState({
    name: "",
    role: "speaker" as "host" | "speaker",
    gender: "male" as "male" | "flinta",
    password: "",
  });

  useEffect(() => {
    if (!eventId) return;

    const fetchEvent = async () => {
      const { data, error } = await supabase
        .from("events")
        .select("*")
        .eq("id", eventId)
        .single();

      if (error) {
        toast({
          title: "Fehler",
          description: "Veranstaltung nicht gefunden",
          variant: "destructive",
        });
        return;
      }

      setEvent(data);
    };

    // Check for stored participant ID
    const storedParticipantId = localStorage.getItem(`participant_${eventId}`);
    
    const restoreParticipant = async () => {
      if (storedParticipantId) {
        const { data, error } = await supabase
          .from("participants")
          .select("*")
          .eq("id", storedParticipantId)
          .eq("event_id", eventId)
          .single();

        if (data && !error) {
          setParticipant(data);
          setShowJoinDialog(false);
          toast({
            title: "Willkommen zurück!",
            description: `Angemeldet als ${data.name}`,
          });
        } else {
          // Participant no longer exists, clear storage
          localStorage.removeItem(`participant_${eventId}`);
        }
      }
    };

    fetchEvent();
    restoreParticipant();
  }, [eventId, toast]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!event) return;

    // Verify host password if joining as host
    if (joinForm.role === "host" && joinForm.password !== event.host_password) {
      toast({
        title: "Fehler",
        description: "Falsches Host-Passwort",
        variant: "destructive",
      });
      return;
    }

    const { data, error } = await supabase
      .from("participants")
      .insert({
        event_id: eventId,
        name: joinForm.name,
        role: joinForm.role,
        gender: joinForm.gender,
      })
      .select()
      .single();

    if (error) {
      toast({
        title: "Fehler",
        description: error.message.includes("duplicate")
          ? "Dieser Name ist bereits vergeben"
          : "Beitritt zur Veranstaltung fehlgeschlagen",
        variant: "destructive",
      });
      return;
    }

    setParticipant(data);
    setShowJoinDialog(false);
    
    // Store participant ID in localStorage for persistence
    localStorage.setItem(`participant_${eventId}`, data.id);
    
    toast({
      title: "Erfolg",
      description: `Beigetreten als ${joinForm.role === "host" ? "Host" : "Redner*in"}`,
    });
  };

  if (!event) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Veranstaltung wird geladen...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      <div className="p-6">
        <div className="max-w-6xl mx-auto space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-3xl">{event.title}</CardTitle>
            {event.description && (
              <CardDescription className="text-base">{event.description}</CardDescription>
            )}
            <div className="flex gap-2 mt-4">
              <span className="text-sm bg-primary/10 text-primary px-3 py-1 rounded-full">
                {event.speaking_mode === "normal" ? "Normal Quotiert" : "Doppel Quotiert"}
              </span>
              {participant && (
                <span className="text-sm bg-accent px-3 py-1 rounded-full">
                  {participant.role === "host" ? "Host" : "Speaker"} • {participant.name}
                </span>
              )}
            </div>
          </CardHeader>
        </Card>

        <div className="grid md:grid-cols-3 gap-6">
          <div className="md:col-span-2 space-y-6">
            <SpeakerQueue eventId={eventId!} participant={participant} />
            <SpeakerArchive eventId={eventId!} />
          </div>
          <div className="space-y-4">
            {participant?.role === "host" && (
              <>
                <EventSharing eventId={eventId!} />
                <HostControls eventId={eventId!} speakingMode={event.speaking_mode} />
              </>
            )}
          </div>
        </div>
        </div>
      </div>

      <Dialog open={showJoinDialog} onOpenChange={setShowJoinDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Veranstaltung beitreten</DialogTitle>
            <DialogDescription>Geben Sie Ihre Details ein, um an der Diskussion teilzunehmen</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <Label htmlFor="name">Ihr Name *</Label>
              <Input
                id="name"
                required
                value={joinForm.name}
                onChange={(e) => setJoinForm({ ...joinForm, name: e.target.value })}
                placeholder="Geben Sie Ihren Namen ein"
              />
            </div>
            <div>
              <Label htmlFor="role">Rolle *</Label>
              <Select
                value={joinForm.role}
                onValueChange={(value: "host" | "speaker") => setJoinForm({ ...joinForm, role: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="speaker">Redner*in</SelectItem>
                  <SelectItem value="host">Host</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {joinForm.role === "host" && (
              <div>
                <Label htmlFor="password">Host-Passwort *</Label>
                <Input
                  id="password"
                  type="password"
                  required
                  value={joinForm.password}
                  onChange={(e) => setJoinForm({ ...joinForm, password: e.target.value })}
                  placeholder="Host-Passwort eingeben"
                />
              </div>
            )}
            <div>
              <Label htmlFor="gender">Geschlecht *</Label>
              <Select
                value={joinForm.gender}
                onValueChange={(value: "male" | "flinta") => setJoinForm({ ...joinForm, gender: value })}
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
            <Button type="submit" className="w-full">
              Veranstaltung beitreten
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

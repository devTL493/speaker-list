import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Plus, Calendar, ArrowRight } from "lucide-react";
import { PasswordWithConfirmation } from "@/components/ui/password-with-confirmation";

type Event = {
  id: string;
  title: string;
  description: string | null;
  speaking_mode: "normal" | "doppel" | "einfach";
  created_at: string;
};

export default function EventList() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [eventCode, setEventCode] = useState("");
  const [events, setEvents] = useState<Event[]>([]);
  const [hostPasswordValid, setHostPasswordValid] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    hostPassword: "",
    speakingMode: "normal" as "normal" | "doppel" | "einfach",
  });

  useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async () => {
    const { data, error } = await supabase.from("events_public").select("*").order("created_at", {
      ascending: false,
    });
    if (error) {
      toast({
        title: "Fehler",
        description: "Veranstaltungen konnten nicht geladen werden",
        variant: "destructive",
      });
      return;
    }
    setEvents(data || []);
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate inputs
    const title = formData.title.trim();
    const description = formData.description?.trim();
    const hostPassword = formData.hostPassword.trim();

    if (!title || title.length > 200) {
      toast({
        title: "Validierungsfehler",
        description: "Titel muss zwischen 1 und 200 Zeichen lang sein",
        variant: "destructive",
      });
      return;
    }
    if (description && description.length > 1000) {
      toast({
        title: "Validierungsfehler",
        description: "Beschreibung darf maximal 1000 Zeichen lang sein",
        variant: "destructive",
      });
      return;
    }
    if (!hostPasswordValid) {
      toast({
        title: "Validierungsfehler",
        description: "Bitte bestätigen Sie das Host-Passwort",
        variant: "destructive",
      });
      return;
    }
    if (!hostPassword || hostPassword.length < 4 || hostPassword.length > 50) {
      toast({
        title: "Validierungsfehler",
        description: "Host-Passwort muss zwischen 4 und 50 Zeichen lang sein",
        variant: "destructive",
      });
      return;
    }

    const { data, error } = await supabase.rpc("create_event_secure", {
      p_title: title,
      p_description: description || null,
      p_host_password: hostPassword,
      p_speaking_mode: formData.speakingMode,
    });

    if (error) {
      toast({
        title: "Fehler",
        description: "Veranstaltung konnte nicht erstellt werden",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Erfolg",
      description: "Veranstaltung erfolgreich erstellt",
    });
    setOpen(false);
    setFormData({
      title: "",
      description: "",
      hostPassword: "",
      speakingMode: "normal",
    });
    setHostPasswordValid(false);
    fetchEvents();
    navigate(`/event/${data}`);
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedEvent = events.find((event) => event.id.toLowerCase().startsWith(eventCode.toLowerCase()));
    if (matchedEvent) {
      navigate(`/event/${matchedEvent.id}`);
    } else {
      toast({
        title: "Fehler",
        description: "Veranstaltung mit diesem Code nicht gefunden",
        variant: "destructive",
      });
    }
  };

  const handleHostPasswordValidChange = useCallback((valid: boolean) => {
    setHostPasswordValid(valid);
  }, []);

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col gap-6 mb-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:justify-between sm:items-center">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold">Quotierungssystem</h1>
              <p className="text-muted-foreground mt-2">Quotierungssystem für produktive Diskussionen</p>
            </div>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="lg" className="w-full sm:w-auto">
                  <Plus className="mr-2 h-5 w-5" />
                  Veranstaltung erstellen
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Neue Veranstaltung erstellen</DialogTitle>
                  <DialogDescription>Richten Sie eine neue Redeliste für Ihre Diskussion ein</DialogDescription>
                </DialogHeader>
                <form onSubmit={handleCreateEvent} className="space-y-4">
                  <div>
                    <Label htmlFor="title">Veranstaltungstitel *</Label>
                    <Input
                      id="title"
                      required
                      value={formData.title}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          title: e.target.value,
                        })
                      }
                      placeholder="Klimaschutz-Diskussion"
                    />
                  </div>
                  <div>
                    <Label htmlFor="description">Beschreibung</Label>
                    <Textarea
                      id="description"
                      value={formData.description}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          description: e.target.value,
                        })
                      }
                      placeholder="Kurze Beschreibung des Diskussionsthemas"
                    />
                  </div>
                  <PasswordWithConfirmation
                    id="hostPassword"
                    label="Host-Passwort"
                    confirmLabel="Host-Passwort bestätigen"
                    value={formData.hostPassword}
                    onChange={(value) => setFormData({ ...formData, hostPassword: value })}
                    isValid={hostPasswordValid}
                    onValidChange={handleHostPasswordValidChange}
                    required
                    placeholder="Passwort für Hosts festlegen"
                    confirmPlaceholder="Passwort wiederholen"
                    minLength={4}
                    maxLength={50}
                  />
                  <div>
                    <Label htmlFor="speakingMode">Redemodus *</Label>
                    <Select
                      value={formData.speakingMode}
                      onValueChange={(value: "normal" | "doppel" | "einfach") =>
                        setFormData({
                          ...formData,
                          speakingMode: value,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="normal">Normal Quotiert (Wechselndes Geschlecht)</SelectItem>
                        <SelectItem value="doppel">
                          Doppel Quotiert (Geschlecht + Erstredner*innen-Priorität)
                        </SelectItem>
                        <SelectItem value="einfach">
                          Einfach Quotiert (FLINTA zuerst, dann nach Redehäufigkeit)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      {formData.speakingMode === "normal"
                        ? "FLINTA und männliche Redner*innen wechseln sich ab"
                        : formData.speakingMode === "doppel"
                          ? "FLINTA Erstredner*innen priorisiert, dann männliche Erstredner"
                          : "FLINTA Erstredner*innen → Männliche Erstredner → FLINTA Wiederholung (nach Häufigkeit) → Männliche Wiederholung (nach Häufigkeit)"}
                    </p>
                  </div>
                  <Button type="submit" className="w-full" disabled={!hostPasswordValid}>
                    Veranstaltung erstellen
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <Card className="bg-accent/50">
            <CardContent className="pt-6">
              <div className="flex gap-3 sm:gap-4 items-end">
                <div className="flex-1 min-w-0">
                  <Label htmlFor="event-code">Mit Veranstaltungs-Code beitreten</Label>
                  <Input
                    id="event-code"
                    value={eventCode}
                    onChange={(e) => setEventCode(e.target.value)}
                    placeholder="z.B. ABC12345"
                    className="font-mono"
                  />
                </div>
                <Button onClick={handleJoinByCode} disabled={!eventCode} className="h-11 w-11 shrink-0 p-0 sm:h-10 sm:w-auto sm:px-4" aria-label="Beitreten">
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {events.length > 0 && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Aktive Veranstaltungen
              </CardTitle>
              <CardDescription>Klicken Sie auf eine Veranstaltung, um beizutreten</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {events.map((event) => (
                  <div
                    key={event.id}
                    onClick={() => navigate(`/event/${event.id}`)}
                    className="p-3 sm:p-4 border rounded-lg hover:bg-accent/50 cursor-pointer transition-colors"
                  >
                    <div className="flex justify-between items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-lg break-words">{event.title}</h3>
                        {event.description && <p className="text-sm text-muted-foreground mt-1">{event.description}</p>}
                        <div className="flex flex-wrap gap-2 mt-2">
                          <Badge variant="secondary">
                            {event.speaking_mode === "normal"
                              ? "Normal Quotiert"
                              : event.speaking_mode === "doppel"
                                ? "Doppel Quotiert"
                                : "Einfach Quotiert"}
                          </Badge>
                          <Badge variant="outline" className="font-mono">
                            {event.id.slice(0, 8).toUpperCase()}
                          </Badge>
                        </div>
                      </div>
                      <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Schnellstart-Anleitung</CardTitle>
            <CardDescription>So verwendet ihr das Redelisten-System</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h3 className="font-semibold mb-2">1. Veranstaltung erstellen</h3>
              <p className="text-sm text-muted-foreground">
                Klickt auf "Veranstaltung erstellen", um eine neue Diskussion mit Ihrem bevorzugten Redemodus
                einzurichten
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">2. Als Host oder Redner*in beitreten</h3>
              <p className="text-sm text-muted-foreground">
                Teilnehmende wählen ihre Rolle und ihr Geschlecht. Hosts benötigen das Veranstaltungspasswort.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">3. Redeliste verwalten</h3>
              <p className="text-sm text-muted-foreground">
                Hosts können Redner*innen neu ordnen, hinzufügen oder entfernen. Die Liste wird in Echtzeit für alle
                aktualisiert.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Redemodi</h3>
              <ul className="text-sm text-muted-foreground space-y-2 sm:ml-4 break-words">
                <li>
                  <strong>Normal Quotiert:</strong> FLINTA und männliche Redner*innen wechseln sich ab
                </li>
                <li>
                  <strong>Doppelt Quotiert:</strong> FLINTA Erstredner*innen → Männliche Erstredner → FLINTA
                  Wiederholung → Männliche Wiederholung
                </li>
                <li>
                  <strong>Einfach Quotiert:</strong> FLINTA Erstredner*innen → Männliche Erstredner → FLINTA
                  Wiederholung (nach Häufigkeit) → Männliche Wiederholung (nach Häufigkeit)
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* Admin Access Footer */}
        <div className="mt-6 pt-6 border-t text-center">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/admin")}
            className="h-11 sm:h-9 text-muted-foreground hover:text-foreground"
          >
            Admin-Bereich
          </Button>
        </div>
      </div>
    </div>
  );
}

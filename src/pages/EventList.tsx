import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Plus } from "lucide-react";

export default function EventList() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    hostPassword: "",
    speakingMode: "normal" as "normal" | "doppel",
  });

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();

    const { data, error } = await supabase
      .from("events")
      .insert({
        title: formData.title,
        description: formData.description,
        host_password: formData.hostPassword,
        speaking_mode: formData.speakingMode,
      })
      .select()
      .single();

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
    navigate(`/event/${data.id}`);
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-4xl font-bold">Redelisten-Verwaltung</h1>
            <p className="text-muted-foreground mt-2">
              Verwalten Sie Redebeiträge mit Quotierungssystemen für produktive Diskussionen
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="lg">
                <Plus className="mr-2 h-5 w-5" />
                Veranstaltung erstellen
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Neue Veranstaltung erstellen</DialogTitle>
                <DialogDescription>
                  Richten Sie eine neue Redeliste für Ihre Diskussion ein
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateEvent} className="space-y-4">
                <div>
                  <Label htmlFor="title">Veranstaltungstitel *</Label>
                  <Input
                    id="title"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="Klimaschutz-Diskussion"
                  />
                </div>
                <div>
                  <Label htmlFor="description">Beschreibung</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Kurze Beschreibung des Diskussionsthemas"
                  />
                </div>
                <div>
                  <Label htmlFor="hostPassword">Host-Passwort *</Label>
                  <Input
                    id="hostPassword"
                    type="password"
                    required
                    value={formData.hostPassword}
                    onChange={(e) => setFormData({ ...formData, hostPassword: e.target.value })}
                    placeholder="Passwort für Hosts festlegen"
                  />
                </div>
                <div>
                  <Label htmlFor="speakingMode">Redemodus *</Label>
                  <Select
                    value={formData.speakingMode}
                    onValueChange={(value: "normal" | "doppel") =>
                      setFormData({ ...formData, speakingMode: value })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal">Normal Quotiert (Wechselndes Geschlecht)</SelectItem>
                      <SelectItem value="doppel">Doppel Quotiert (Geschlecht + Erstredner*innen-Priorität)</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground mt-1">
                    {formData.speakingMode === "normal"
                      ? "FLINTA und männliche Redner*innen wechseln sich ab"
                      : "FLINTA Erstredner*innen priorisiert, dann männliche Erstredner"}
                  </p>
                </div>
                <Button type="submit" className="w-full">
                  Veranstaltung erstellen
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Schnellstart-Anleitung</CardTitle>
            <CardDescription>So verwenden Sie das Redelisten-System</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h3 className="font-semibold mb-2">1. Veranstaltung erstellen</h3>
              <p className="text-sm text-muted-foreground">
                Klicken Sie auf "Veranstaltung erstellen", um eine neue Diskussion mit Ihrem bevorzugten Redemodus einzurichten
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">2. Als Host oder Redner*in beitreten</h3>
              <p className="text-sm text-muted-foreground">
                Teilnehmende wählen ihre Rolle und ihr Geschlecht. Hosts benötigen das Passwort.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">3. Redeliste verwalten</h3>
              <p className="text-sm text-muted-foreground">
                Hosts können Redner*innen neu ordnen, hinzufügen oder entfernen. Die Liste wird in Echtzeit für alle aktualisiert.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Redemodi</h3>
              <ul className="text-sm text-muted-foreground space-y-2 ml-4">
                <li>
                  <strong>Normal Quotiert:</strong> FLINTA und männliche Redner*innen wechseln sich ab
                </li>
                <li>
                  <strong>Doppel Quotiert:</strong> FLINTA Erstredner*innen → Männliche Erstredner → FLINTA Wiederholung → Männliche Wiederholung
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

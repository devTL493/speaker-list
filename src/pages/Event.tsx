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
          title: "Error",
          description: "Event not found",
          variant: "destructive",
        });
        return;
      }

      setEvent(data);
    };

    fetchEvent();
  }, [eventId, toast]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!event) return;

    // Verify host password if joining as host
    if (joinForm.role === "host" && joinForm.password !== event.host_password) {
      toast({
        title: "Error",
        description: "Incorrect host password",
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
        title: "Error",
        description: error.message.includes("duplicate")
          ? "This name is already taken for this event"
          : "Failed to join event",
        variant: "destructive",
      });
      return;
    }

    setParticipant(data);
    setShowJoinDialog(false);
    toast({
      title: "Success",
      description: `Joined as ${joinForm.role}`,
    });
  };

  if (!event) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Loading event...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-6">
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
          <div className="md:col-span-2">
            <SpeakerQueue eventId={eventId!} participant={participant} />
          </div>
          <div>
            {participant?.role === "host" && (
              <HostControls eventId={eventId!} speakingMode={event.speaking_mode} />
            )}
          </div>
        </div>
      </div>

      <Dialog open={showJoinDialog} onOpenChange={setShowJoinDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Join Event</DialogTitle>
            <DialogDescription>Enter your details to join the discussion</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <Label htmlFor="name">Your Name *</Label>
              <Input
                id="name"
                required
                value={joinForm.name}
                onChange={(e) => setJoinForm({ ...joinForm, name: e.target.value })}
                placeholder="Enter your name"
              />
            </div>
            <div>
              <Label htmlFor="role">Role *</Label>
              <Select
                value={joinForm.role}
                onValueChange={(value: "host" | "speaker") => setJoinForm({ ...joinForm, role: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="speaker">Speaker</SelectItem>
                  <SelectItem value="host">Host</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {joinForm.role === "host" && (
              <div>
                <Label htmlFor="password">Host Password *</Label>
                <Input
                  id="password"
                  type="password"
                  required
                  value={joinForm.password}
                  onChange={(e) => setJoinForm({ ...joinForm, password: e.target.value })}
                  placeholder="Enter host password"
                />
              </div>
            )}
            <div>
              <Label htmlFor="gender">Gender *</Label>
              <Select
                value={joinForm.gender}
                onValueChange={(value: "male" | "flinta") => setJoinForm({ ...joinForm, gender: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="flinta">FLINTA</SelectItem>
                  <SelectItem value="male">Male</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground mt-1">
                FLINTA: Women, Lesbian, Inter, Non-binary, Trans, Agender persons
              </p>
            </div>
            <Button type="submit" className="w-full">
              Join Event
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

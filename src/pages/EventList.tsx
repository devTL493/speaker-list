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
        title: "Error",
        description: "Failed to create event",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: "Success",
      description: "Event created successfully",
    });

    setOpen(false);
    navigate(`/event/${data.id}`);
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-4xl font-bold">Speaker Queue Manager</h1>
            <p className="text-muted-foreground mt-2">
              Manage speaking queues with gender quotas for productive discussions
            </p>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="lg">
                <Plus className="mr-2 h-5 w-5" />
                Create Event
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New Event</DialogTitle>
                <DialogDescription>
                  Set up a new speaking queue for your discussion
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateEvent} className="space-y-4">
                <div>
                  <Label htmlFor="title">Event Title *</Label>
                  <Input
                    id="title"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="Climate Action Discussion"
                  />
                </div>
                <div>
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Brief description of the discussion topic"
                  />
                </div>
                <div>
                  <Label htmlFor="hostPassword">Host Password *</Label>
                  <Input
                    id="hostPassword"
                    type="password"
                    required
                    value={formData.hostPassword}
                    onChange={(e) => setFormData({ ...formData, hostPassword: e.target.value })}
                    placeholder="Set a password for hosts"
                  />
                </div>
                <div>
                  <Label htmlFor="speakingMode">Speaking Mode *</Label>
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
                      <SelectItem value="normal">Normal Quotiert (Alternating Gender)</SelectItem>
                      <SelectItem value="doppel">Doppel Quotiert (Gender + First-Time Priority)</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground mt-1">
                    {formData.speakingMode === "normal"
                      ? "FLINTA and male speakers alternate turns"
                      : "FLINTA first-time speakers prioritized, then male first-time speakers"}
                  </p>
                </div>
                <Button type="submit" className="w-full">
                  Create Event
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Quick Start Guide</CardTitle>
            <CardDescription>How to use the speaker queue system</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <h3 className="font-semibold mb-2">1. Create an Event</h3>
              <p className="text-sm text-muted-foreground">
                Click "Create Event" to set up a new discussion with your preferred speaking mode
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">2. Join as Host or Speaker</h3>
              <p className="text-sm text-muted-foreground">
                Participants select their role and gender. Hosts need the password.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">3. Manage the Queue</h3>
              <p className="text-sm text-muted-foreground">
                Hosts can reorder, add, or remove speakers. The queue updates in real-time for everyone.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Speaking Modes</h3>
              <ul className="text-sm text-muted-foreground space-y-2 ml-4">
                <li>
                  <strong>Normal Quotiert:</strong> FLINTA and male speakers alternate
                </li>
                <li>
                  <strong>Doppel Quotiert:</strong> FLINTA first-time speakers → Male first-time speakers → FLINTA repeat → Male repeat
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

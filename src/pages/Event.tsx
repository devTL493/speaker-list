import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { subscribeEventDoorbell } from "@/lib/eventDoorbell";
import { getSessionToken } from "@/lib/sessionToken";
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
import { EventNotepad } from "@/components/EventNotepad";
import { ClockDisplay } from "@/components/ClockDisplay";
import { DebateTimer } from "@/components/DebateTimer";
import { SpeakerTimer } from "@/components/SpeakerTimer";
import { PasswordInput } from "@/components/ui/password-input";

import { Trash2, MonitorPlay, NotebookPen, ChevronDown } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

type Event = {
  id: string;
  title: string;
  description: string | null;
  speaking_mode: "normal" | "doppel" | "einfach";
  speaking_request_approval_required: boolean;
  host_password: string;
  total_debate_time_minutes: number | null;
  speaker_time_seconds: number | null;
  warning_threshold_seconds: number | null;
  timer_enabled: boolean;
  debate_started_at: string | null;
  actual_debate_start_time: string | null;
  debate_paused: boolean;
  debate_pause_time: string | null;
  debate_accumulated_pause: number;
};

type Participant = {
  id: string;
  name: string;
  role: "host" | "speaker";
  gender: "male" | "flinta";
};

export default function Event() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [event, setEvent] = useState<Event | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [showJoinDialog, setShowJoinDialog] = useState(true);
  const [isSigningBackIn, setIsSigningBackIn] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [showHostDialog, setShowHostDialog] = useState(false);
  const [hostPassword, setHostPassword] = useState("");
  const [hostSwitchError, setHostSwitchError] = useState("");
  const [isSwitchingHost, setIsSwitchingHost] = useState(false);
  
  const [joinForm, setJoinForm] = useState({
    name: "",
    role: "speaker" as "host" | "speaker",
    gender: "male" as "male" | "flinta",
    password: "",
    passphrase: ""
  });

  const fetchEvent = async () => {
    if (!eventId) return;
    
    console.log("Event.tsx: Fetching event data...");
    
    const { data, error } = await supabase.from("events_public").select("*").eq("id", eventId).single();
    
    if (error) {
      console.error("Event.tsx: Error fetching event:", error);
      toast({
        title: "Fehler",
        description: "Veranstaltung nicht gefunden",
        variant: "destructive"
      });
      return;
    }
    
    console.log("Event.tsx: Event data fetched:", data);
    setEvent(data as any);
  };

  useEffect(() => {
    if (!eventId) return;

    // Event rows are not readable by participants, so timer and setting changes arrive
    // through the event's change signal instead of row updates.
    return subscribeEventDoorbell(eventId, fetchEvent);
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;

    // Check for stored participant ID
    const storedParticipantData = localStorage.getItem(`participant_${eventId}`);
    const restoreParticipant = async () => {
      if (storedParticipantData) {
        const stored = JSON.parse(storedParticipantData);
        const { data, error } = await supabase.from("participants").select("id, event_id, name, gender, role, created_at").eq("id", stored.id).eq("event_id", eventId).single();
        if (data && !error) {
          setParticipant(data);
          setShowJoinDialog(false);

          // If this is a host, restore their session token for admin operations
          if (data.role === "host" && stored.session_token) {
            localStorage.setItem(`host_session_${eventId}`, stored.session_token);
          }
          toast({
            title: "Willkommen zurück!",
            description: `Angemeldet als ${data.name}`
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

  // Monitor event.actual_debate_start_time changes for debugging
  useEffect(() => {
    console.log("Event.tsx: event.actual_debate_start_time changed to:", event?.actual_debate_start_time);
    console.log("Event.tsx: Full event state:", event);
  }, [event?.actual_debate_start_time]);

  // Debug timer visibility condition
  useEffect(() => {
    if (event) {
      console.log("Event.tsx: Timer visibility check:", {
        timer_enabled: event.timer_enabled,
        total_debate_time_minutes: event.total_debate_time_minutes,
        speaker_time_seconds: event.speaker_time_seconds,
        shouldShow: event.timer_enabled === true || 
          (event.total_debate_time_minutes !== null && event.total_debate_time_minutes > 0) || 
          (event.speaker_time_seconds !== null && event.speaker_time_seconds > 0)
      });
    }
  }, [event]);

  const handleStartDebate = async () => {
    try {
      const sessionToken = localStorage.getItem(`host_session_${eventId}`);
      if (!sessionToken) {
        toast({
          title: "Authentifizierung erforderlich",
          description: "Bitte als Host anmelden",
          variant: "destructive",
        });
        return;
      }

      const now = new Date().toISOString();
      const { error } = await supabase.rpc('update_debate_timer_state', {
        p_event_id: eventId!,
        p_session_token: sessionToken,
        p_debate_started_at: now,
        p_actual_debate_start_time: now,
        p_debate_paused: false,
      });

      if (error) throw error;

      // Force immediate refetch to update UI
      await fetchEvent();
      toast({
        title: "Debate gestartet",
        description: "Der Debate-Timer läuft jetzt"
      });
    } catch (error: any) {
      console.error("Event.tsx: Error in handleStartDebate:", error);
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const handlePauseDebate = async () => {
    try {
      const sessionToken = localStorage.getItem(`host_session_${eventId}`);
      if (!sessionToken) {
        toast({
          title: "Authentifizierung erforderlich",
          description: "Bitte als Host anmelden",
          variant: "destructive",
        });
        return;
      }

      const now = new Date().toISOString();
      const { error } = await supabase.rpc('update_debate_timer_state', {
        p_event_id: eventId!,
        p_session_token: sessionToken,
        p_debate_paused: true,
        p_debate_pause_time: now,
      });

      if (error) throw error;

      toast({
        title: "Debate pausiert",
        description: "Der Timer wurde angehalten"
      });
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const handleResumeDebate = async () => {
    try {
      const sessionToken = localStorage.getItem(`host_session_${eventId}`);
      if (!sessionToken) {
        toast({
          title: "Authentifizierung erforderlich",
          description: "Bitte als Host anmelden",
          variant: "destructive",
        });
        return;
      }

      const { data: currentEvent } = await supabase
        .from("events_public")
        .select("debate_pause_time, debate_accumulated_pause")
        .eq("id", eventId!)
        .single();

      if (currentEvent?.debate_pause_time) {
        const pauseDuration = Math.floor((Date.now() - new Date(currentEvent.debate_pause_time).getTime()) / 1000);
        const newAccumulatedPause = (currentEvent.debate_accumulated_pause || 0) + pauseDuration;

        const { error } = await supabase.rpc('update_debate_timer_state', {
          p_event_id: eventId!,
          p_session_token: sessionToken,
          p_debate_paused: false,
          p_debate_pause_time: null,
          p_debate_accumulated_pause: newAccumulatedPause,
        });

        if (error) throw error;
      }

      toast({
        title: "Debate fortgesetzt",
        description: "Der Timer läuft wieder"
      });
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive"
      });
    }
  };

  const handleDeleteEvent = async () => {
    try {
      const sessionToken = localStorage.getItem(`host_session_${eventId}`);
      if (!sessionToken) {
        toast({
          title: "Fehler",
          description: "Host-Authentifizierung erforderlich",
          variant: "destructive"
        });
        return;
      }
      const { error } = await supabase.rpc("delete_event_secure", {
        p_event_id: eventId,
        p_session_token: sessionToken
      });
      if (error) throw error;
      localStorage.removeItem(`participant_${eventId}`);
      localStorage.removeItem(`host_session_${eventId}`);
      toast({
        title: "Veranstaltung gelöscht",
        description: "Die Veranstaltung wurde erfolgreich gelöscht"
      });
      navigate("/");
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive"
      });
    }
  };


  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;

    // Validate inputs
    const name = joinForm.name.trim();
    if (!name || name.length > 100) {
      toast({
        title: "Validierungsfehler",
        description: "Name muss zwischen 1 und 100 Zeichen lang sein",
        variant: "destructive"
      });
      return;
    }
    
    const passphrase = joinForm.passphrase?.trim();
    
    try {
      let participantId: string;
      let sessionToken: string;
      if (joinForm.role === "host") {
        const password = joinForm.password.trim();
        if (!password || password.length < 4 || password.length > 50) {
          toast({
            title: "Validierungsfehler",
            description: "Passwort muss zwischen 4 und 50 Zeichen lang sein",
            variant: "destructive"
          });
          return;
        }

        // Use server-side host authentication
        const { data, error } = await supabase.rpc("join_event_as_host", {
          p_event_id: eventId,
          p_name: name,
          p_gender: joinForm.gender,
          p_password: password,
          p_passphrase: passphrase || null
        });
        if (error) {
          toast({
            title: "Fehler",
            description: error.message.includes("Invalid host password") ? "Falsches Host-Passwort" : error.message,
            variant: "destructive"
          });
          return;
        }
        const authData = data as any;
        participantId = authData.participant_id;
        sessionToken = authData.session_token;
      } else {
        // Use server-side speaker authentication
        const { data, error } = await supabase.rpc("join_event_as_speaker", {
          p_event_id: eventId,
          p_name: name,
          p_gender: joinForm.gender,
          p_passphrase: passphrase || null
        });
        if (error) {
          toast({
            title: "Fehler",
            description: error.message,
            variant: "destructive"
          });
          return;
        }
        const authData = data as any;
        participantId = authData.participant_id;
        sessionToken = authData.session_token;
      }

      // Fetch the participant data
      const { data: participantData, error: fetchError } = await supabase.from("participants").select("id, event_id, name, gender, role, created_at").eq("id", participantId).single();
      if (fetchError || !participantData) {
        toast({
          title: "Fehler",
          description: "Teilnehmerdaten konnten nicht geladen werden",
          variant: "destructive"
        });
        return;
      }
      setParticipant(participantData);
      setShowJoinDialog(false);

      // Store participant data
      localStorage.setItem(`participant_${eventId}`, JSON.stringify({
        id: participantId,
        role: joinForm.role,
        session_token: sessionToken
      }));

      // If joining as host, store host session separately for admin operations
      if (joinForm.role === "host") {
        localStorage.setItem(`host_session_${eventId}`, sessionToken);
      }
      toast({
        title: "Erfolg",
        description: `Beigetreten als ${joinForm.role === "host" ? "Host" : "Redner*in"}`
      });
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message || "Ein unerwarteter Fehler ist aufgetreten",
        variant: "destructive"
      });
    }
  };

  const handleSwitchToHost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventId || !participant || isSwitchingHost) return;
    const sessionToken = getSessionToken(eventId);
    if (!sessionToken) {
      setHostSwitchError("Deine Sitzung ist abgelaufen. Melde dich erneut an.");
      return;
    }
    setIsSwitchingHost(true);
    setHostSwitchError("");
    try {
      const { error } = await supabase.rpc("promote_self_to_host", {
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_password: hostPassword,
      });
      if (error) throw error;
      const promoted = { ...participant, role: "host" as const };
      localStorage.setItem(`participant_${eventId}`, JSON.stringify({
        id: participant.id, role: "host", session_token: sessionToken,
      }));
      localStorage.setItem(`host_session_${eventId}`, sessionToken);
      setParticipant(promoted);
      setShowHostDialog(false);
      setHostPassword("");
      toast({ title: "Du bist jetzt Host", description: "Die Host-Steuerung ist jetzt für dich verfügbar." });
    } catch (error: any) {
      setHostSwitchError(error.message?.includes("Invalid host password")
        ? "Falsches Host-Passwort. Versuch es erneut."
        : "Der Rollenwechsel ist fehlgeschlagen. Prüfe deine Sitzung und versuch es erneut.");
    } finally {
      setIsSwitchingHost(false);
    }
  };

  const handleSignBackIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;

    // Validate inputs
    const name = joinForm.name.trim();
    const passphrase = joinForm.passphrase?.trim();
    if (!name || name.length > 100) {
      toast({
        title: "Validierungsfehler",
        description: "Name muss zwischen 1 und 100 Zeichen lang sein",
        variant: "destructive"
      });
      return;
    }
    if (!passphrase || passphrase.length < 4 || passphrase.length > 100) {
      toast({
        title: "Validierungsfehler",
        description: "Passwort muss zwischen 4 und 100 Zeichen lang sein",
        variant: "destructive"
      });
      return;
    }
    const { data, error } = await supabase.rpc("authenticate_participant", {
      p_event_id: eventId,
      p_name: name,
      p_passphrase: passphrase
    });
    if (error) {
      toast({
        title: "Fehler",
        description: "Name oder Passwort falsch",
        variant: "destructive"
      });
      return;
    }
    const authData = data as any;
    const participantId = authData.participant_id;
    const sessionToken = authData.session_token;

    // Fetch the participant data
    const { data: participantData, error: fetchError } = await supabase.from("participants").select("id, event_id, name, gender, role, created_at").eq("id", participantId).single();
    if (fetchError || !participantData) {
      toast({
        title: "Fehler",
        description: "Teilnehmerdaten konnten nicht geladen werden",
        variant: "destructive"
      });
      return;
    }
    setParticipant(participantData);
    setShowJoinDialog(false);
    localStorage.setItem(`participant_${eventId}`, JSON.stringify({
      id: participantId,
      role: participantData.role,
      session_token: sessionToken
    }));
    toast({
      title: "Willkommen zurück!",
      description: `Angemeldet als ${participantData.name}`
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

      {/* Timer Display Area - Always visible when configured */}
      {(event.total_debate_time_minutes || event.speaker_time_seconds) && (
        <div className="bg-card border-b">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 sm:gap-12">
            {event.total_debate_time_minutes && (
              <>
                <DebateTimer 
                  totalMinutes={event.total_debate_time_minutes} 
                  warningThresholdSeconds={event.warning_threshold_seconds || 30} 
                  debateStartedAt={event.debate_started_at} 
                  actualDebateStartTime={event.actual_debate_start_time} 
                  debatePaused={event.debate_paused} 
                  accumulatedPause={event.debate_accumulated_pause || 0} 
                  debatePauseTime={event.debate_pause_time} 
                  eventId={eventId!} 
                  isHost={participant?.role === "host"} 
                  onStart={handleStartDebate} 
                  onPause={handlePauseDebate} 
                  onResume={handleResumeDebate} 
                />
                {event.speaker_time_seconds && <div className="hidden sm:block h-12 w-px bg-border" />}
              </>
            )}
            {event.speaker_time_seconds && (
              <SpeakerTimer 
                eventId={eventId!} 
                speakerTimeLimit={event.speaker_time_seconds} 
                warningThresholdSeconds={event.warning_threshold_seconds || 30} 
              />
            )}
          </div>
        </div>
      )}

      <div className="p-3 pb-24 sm:p-6 sm:pb-6">
        <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6">
          <Card>
            <CardHeader className="p-4 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="min-w-0 break-words text-2xl sm:text-3xl">{event.title}</CardTitle>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  {participant?.role === "host" && (
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      onClick={() => setShowDeleteDialog(true)} 
                      className="h-11 w-11 sm:h-10 sm:w-10 text-muted-foreground hover:text-destructive"
                      aria-label="Veranstaltung löschen"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                  <Button asChild variant="outline" size="icon" className="h-11 w-11 sm:h-10 sm:w-auto sm:px-3">
                    <Link to={`/event/${eventId}/present`} target="_blank" rel="noopener" aria-label="Präsentation öffnen">
                      <MonitorPlay className="h-4 w-4" />
                      <span className="hidden sm:inline sm:ml-2">Präsentation</span>
                    </Link>
                  </Button>
                  <EventSharing eventId={eventId!} />
                </div>
              </div>
              {event.description && <CardDescription className="text-base">{event.description}</CardDescription>}
              <div className="flex flex-wrap gap-2 mt-4">
                <span className="text-sm bg-primary/10 text-primary px-3 py-1 rounded-full">
                  {event.speaking_mode === "normal" ? "Normal Quotiert" : event.speaking_mode === "doppel" ? "Doppelt Quotiert" : "Einfach Quotiert"}
                </span>
                {participant && (
                  <span className="text-sm bg-accent px-3 py-1 rounded-full">
                    {participant.role === "host" ? "Host" : "Speaker"} • {participant.name}
                  </span>
                )}
                {participant?.role === "speaker" && (
                  <Button variant="outline" className="h-11" onClick={() => {
                    setHostPassword("");
                    setHostSwitchError("");
                    setShowHostDialog(true);
                  }}>
                    Zu Host wechseln
                  </Button>
                )}
              </div>
            </CardHeader>
          </Card>

          {/* Delete Confirmation Dialog */}
          <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Veranstaltung wirklich löschen?</AlertDialogTitle>
                <AlertDialogDescription>
                  Diese Aktion kann nicht rückgängig gemacht werden. Alle Daten dieser Veranstaltung werden dauerhaft gelöscht.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteEvent} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                  Löschen
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <div className="grid md:grid-cols-2 gap-4 sm:gap-6">
            <div className="space-y-4 sm:space-y-6">
              <SpeakerQueue 
                eventId={eventId!} 
                participant={participant} 
                speakingMode={event.speaking_mode}
                speakingRequestApprovalRequired={event.speaking_request_approval_required}
                timerConfig={{
                  speaker_time_seconds: event.speaker_time_seconds,
                  warning_threshold_seconds: event.warning_threshold_seconds,
                  timer_enabled: event.timer_enabled
                }} 
              />
              {participant?.role === "host" && (
                <HostControls 
                  eventId={eventId!} 
                  speakingMode={event.speaking_mode}
                  speakingRequestApprovalRequired={event.speaking_request_approval_required}
                  onApprovalUpdate={fetchEvent}
                  timerConfig={{
                    total_debate_time_minutes: event.total_debate_time_minutes,
                    speaker_time_seconds: event.speaker_time_seconds,
                    warning_threshold_seconds: event.warning_threshold_seconds,
                    timer_enabled: event.timer_enabled,
                    debate_started_at: event.debate_started_at,
                    actual_debate_start_time: event.actual_debate_start_time,
                    debate_paused: event.debate_paused,
                    debate_pause_time: event.debate_pause_time,
                    debate_accumulated_pause: event.debate_accumulated_pause || 0
                  }} 
                  onTimerUpdate={fetchEvent} 
                />
              )}
            </div>

            <div className="space-y-3">
              {participant && (
                <>
                  <Button
                    variant="outline"
                    className="h-11 w-full justify-between md:hidden"
                    onClick={() => setNotesOpen((open) => !open)}
                    aria-expanded={notesOpen}
                  >
                    <span className="flex items-center gap-2">
                      <NotebookPen className="h-4 w-4" />
                      {notesOpen ? "Notizen ausblenden" : "Notizen anzeigen"}
                    </span>
                    <ChevronDown className={`h-4 w-4 transition-transform ${notesOpen ? "rotate-180" : ""}`} />
                  </Button>
                  <div className={notesOpen ? "" : "hidden md:block"}>
                    <EventNotepad eventId={eventId!} participant={participant} />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <Dialog open={showHostDialog} onOpenChange={(open) => {
        if (isSwitchingHost) return;
        setShowHostDialog(open);
        if (!open) { setHostPassword(""); setHostSwitchError(""); }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Zu Host wechseln</DialogTitle>
            <DialogDescription>
              Bestätige das Host-Passwort dieser Veranstaltung. Deine Notizen und dein Platz in der Redeliste bleiben erhalten.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSwitchToHost} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="switch-host-password">Host-Passwort</Label>
              <PasswordInput id="switch-host-password" required autoComplete="current-password"
                value={hostPassword} onChange={e => setHostPassword(e.target.value)} disabled={isSwitchingHost}
                aria-describedby={hostSwitchError ? "host-switch-error" : undefined} />
            </div>
            {hostSwitchError && <p id="host-switch-error" role="alert" className="text-sm text-destructive">{hostSwitchError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" className="h-11" disabled={isSwitchingHost}
                onClick={() => { setShowHostDialog(false); setHostPassword(""); setHostSwitchError(""); }}>Abbrechen</Button>
              <Button type="submit" className="h-11" disabled={isSwitchingHost}>
                {isSwitchingHost ? "Wird bestätigt..." : "Als Host bestätigen"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showJoinDialog} onOpenChange={setShowJoinDialog}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{isSigningBackIn ? "Wieder anmelden" : "Veranstaltung beitreten"}</DialogTitle>
            <DialogDescription>
              {isSigningBackIn ? "Melde dich mit deinem Namen und Passwort an" : "Gib deine Details ein, um an der Diskussion teilzunehmen"}
            </DialogDescription>
          </DialogHeader>

          {isSigningBackIn ? (
            <form onSubmit={handleSignBackIn} className="space-y-4">
              <div>
                <Label htmlFor="signin-name">Dein Name *</Label>
                <Input 
                  id="signin-name" 
                  required 
                  value={joinForm.name} 
                  onChange={e => setJoinForm({
                    ...joinForm,
                    name: e.target.value
                  })} 
                  placeholder="Gib deinen Namen ein"
                />
              </div>
              <div>
                <Label htmlFor="signin-passphrase">Passwort *</Label>
                <PasswordInput 
                  id="signin-passphrase" 
                  required 
                  value={joinForm.passphrase} 
                  onChange={e => setJoinForm({
                    ...joinForm,
                    passphrase: e.target.value
                  })} 
                  placeholder="Dein Passwort"
                />
              </div>
              <Button type="submit" className="w-full">
                Anmelden
              </Button>
              <Button 
                type="button" 
                variant="ghost" 
                className="w-full" 
                onClick={() => {
                  setIsSigningBackIn(false);
                  setJoinForm({
                    ...joinForm,
                    name: "",
                    passphrase: ""
                  });
                }}
              >
                Neu beitreten
              </Button>
            </form>
          ) : (
            <form onSubmit={handleJoin} className="space-y-4">
              <div>
                <Label htmlFor="name">Dein Name *</Label>
                <Input 
                  id="name" 
                  required 
                  value={joinForm.name} 
                  onChange={e => setJoinForm({
                    ...joinForm,
                    name: e.target.value
                  })} 
                  placeholder="Gib deinen Namen ein"
                />
              </div>
              <div>
                <Label htmlFor="role">Rolle *</Label>
                <Select 
                  value={joinForm.role} 
                  onValueChange={(value: "host" | "speaker") => setJoinForm({
                    ...joinForm,
                    role: value
                  })}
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
                  <PasswordInput 
                    id="password" 
                    required 
                    value={joinForm.password} 
                    onChange={e => setJoinForm({
                      ...joinForm,
                      password: e.target.value
                    })} 
                    placeholder="Host-Passwort eingeben" 
                  />
                </div>
              )}
              <div>
                <Label htmlFor="gender">Geschlecht *</Label>
                <Select 
                  value={joinForm.gender} 
                  onValueChange={(value: "male" | "flinta") => setJoinForm({
                    ...joinForm,
                    gender: value
                  })}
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
                      <div className="space-y-2">
                        <Label htmlFor="passphrase">Passwort</Label>
                        <PasswordInput
                          id="passphrase"
                          value={joinForm.passphrase}
                          onChange={(e) => setJoinForm({ ...joinForm, passphrase: e.target.value })}
                          placeholder="Zum Wiederanmelden"
                          maxLength={100}
                        />
                      </div>
              <p className="text-xs text-muted-foreground -mt-2">
                Setze ein Passwort, um dich später wieder anmelden zu können
              </p>
              <Button type="submit" className="w-full">
                Veranstaltung beitreten
              </Button>
              <Button 
                type="button" 
                variant="ghost" 
                className="w-full" 
                onClick={() => {
                  setIsSigningBackIn(true);
                  setJoinForm({
                    name: "",
                    role: "speaker",
                    gender: "male",
                    password: "",
                    passphrase: ""
                  });
                  
                }}
              >
                Bereits registriert? Hier anmelden
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
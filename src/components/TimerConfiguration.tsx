import { appPath } from "@/lib/basePath";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { RotateCcw, Timer } from "lucide-react";

const timerConfigSchema = z.object({
  totalDebateTime: z.number()
    .int("Muss eine ganze Zahl sein")
    .min(1, "Muss mindestens 1 Minute sein")
    .max(480, "Kann nicht mehr als 8 Stunden sein"),
  speakerTime: z.number()
    .int("Muss eine ganze Zahl sein")
    .min(30, "Muss mindestens 30 Sekunden sein")
    .max(1800, "Kann nicht mehr als 30 Minuten sein"),
  warningThreshold: z.number()
    .int("Muss eine ganze Zahl sein")
    .min(5, "Muss mindestens 5 Sekunden sein")
}).refine(data => data.warningThreshold < data.speakerTime, {
  message: "Warnschwelle muss kleiner als Redezeit sein",
  path: ["warningThreshold"]
});

interface TimerConfigurationProps {
  eventId: string;
  currentConfig: {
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
  onConfigUpdate: () => void;
}

export const TimerConfiguration = ({
  eventId,
  currentConfig,
  onConfigUpdate,
}: TimerConfigurationProps) => {
  const { toast } = useToast();
  const [totalMinutes, setTotalMinutes] = useState(
    currentConfig.total_debate_time_minutes || 60
  );
  const [speakerSeconds, setSpeakerSeconds] = useState(
    currentConfig.speaker_time_seconds || 180
  );
  const [warningThreshold, setWarningThreshold] = useState(
    currentConfig.warning_threshold_seconds || 30
  );
  const [timerEnabled, setTimerEnabled] = useState(
    currentConfig.timer_enabled || false
  );

  const handleSaveConfig = async () => {
    try {
      console.log("TimerConfiguration: Saving config...", { totalMinutes, speakerSeconds, warningThreshold, timerEnabled });
      
      // Validate inputs
      const validated = timerConfigSchema.parse({
        totalDebateTime: totalMinutes,
        speakerTime: speakerSeconds,
        warningThreshold: warningThreshold,
      });

      // Get session token from localStorage - try multiple sources
      let sessionToken = localStorage.getItem(`host_session_${eventId}`);
      
      if (!sessionToken) {
        // Try to get from participant storage
        const storedParticipant = localStorage.getItem(`participant_${eventId}`);
        if (storedParticipant) {
          const parsed = JSON.parse(storedParticipant);
          if (parsed.role === 'host' && parsed.session_token) {
            sessionToken = parsed.session_token;
            localStorage.setItem(`host_session_${eventId}`, sessionToken);
            console.log("TimerConfiguration: Restored session token from participant storage");
          }
        }
      }
      
      if (!sessionToken) {
        console.error("TimerConfiguration: No session token found");
        toast({
          title: "Authentifizierung erforderlich",
          description: "Bitte melden Sie sich erneut als Host an",
          variant: "destructive",
        });
        return;
      }

      console.log("TimerConfiguration: Calling update_event_timer_config RPC");
      
      // Call secure RPC function
      const { error } = await supabase.rpc('update_event_timer_config', {
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_timer_enabled: timerEnabled,
        p_total_debate_time_minutes: validated.totalDebateTime,
        p_speaker_time_seconds: validated.speakerTime,
        p_warning_threshold_seconds: validated.warningThreshold,
      });

      if (error) {
        console.error("TimerConfiguration: RPC error:", error);
        throw error;
      }

      console.log("TimerConfiguration: Config saved successfully");
      
      toast({
        title: "Timer konfiguriert",
        description: "Timer-Einstellungen wurden gespeichert",
      });
      
      // Force parent to refetch event data to update visibility
      onConfigUpdate();
      
      // Also trigger a manual refetch to ensure state is fresh
      setTimeout(() => {
        console.log("TimerConfiguration: Triggering delayed refetch for state sync");
        onConfigUpdate();
      }, 100);
    } catch (error) {
      if (error instanceof z.ZodError) {
        console.error("TimerConfiguration: Validation error:", error);
        toast({
          title: "Validierungsfehler",
          description: error.errors[0].message,
          variant: "destructive",
        });
      } else {
        console.error("TimerConfiguration: Error saving config:", error);
        toast({
          title: "Fehler",
          description: error instanceof Error ? error.message : "Timer-Einstellungen konnten nicht gespeichert werden",
          variant: "destructive",
        });
      }
    }
  };

  const handleStartDebate = async () => {
    // Validate config before starting
    if (!totalMinutes || totalMinutes <= 0) {
      toast({
        title: "Validierungsfehler",
        description: "Bitte geben Sie eine gültige Gesamtzeit ein",
        variant: "destructive",
      });
      return;
    }

    if (!speakerSeconds || speakerSeconds <= 0) {
      toast({
        title: "Validierungsfehler",
        description: "Bitte geben Sie eine gültige Redezeit ein",
        variant: "destructive",
      });
      return;
    }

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

      // First save the timer configuration
      await supabase.rpc('update_event_timer_config', {
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_timer_enabled: true,
        p_total_debate_time_minutes: totalMinutes,
        p_speaker_time_seconds: speakerSeconds,
        p_warning_threshold_seconds: warningThreshold,
      });

      // Then start the debate timer
      const now = new Date().toISOString();
      const { error } = await supabase.rpc('update_debate_timer_state', {
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_debate_started_at: now,
        p_actual_debate_start_time: now,
        p_debate_paused: false,
      });

      if (error) throw error;

      toast({
        title: "Debate gestartet",
        description: "Der Debate-Timer läuft sobald der erste Redner beginnt",
      });
      onConfigUpdate();
    } catch (error) {
      console.error("Error starting debate:", error);
      toast({
        title: "Fehler",
        description: "Debate konnte nicht gestartet werden",
        variant: "destructive",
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
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_debate_paused: true,
        p_debate_pause_time: now,
      });

      if (error) throw error;

      toast({
        title: "Debate pausiert",
        description: "Der Timer wurde angehalten",
      });
      onConfigUpdate();
    } catch (error) {
      console.error("Error pausing debate:", error);
      toast({
        title: "Fehler",
        description: "Debate konnte nicht pausiert werden",
        variant: "destructive",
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

      // Calculate pause duration
      const pauseDuration = currentConfig.debate_pause_time
        ? Math.floor((Date.now() - new Date(currentConfig.debate_pause_time).getTime()) / 1000)
        : 0;

      const { error } = await supabase.rpc('update_debate_timer_state', {
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_debate_paused: false,
        p_debate_pause_time: null,
        p_debate_accumulated_pause: (currentConfig.debate_accumulated_pause || 0) + pauseDuration,
      });

      if (error) throw error;

      toast({
        title: "Debate fortgesetzt",
        description: "Der Timer läuft wieder",
      });
      onConfigUpdate();
    } catch (error) {
      console.error("Error resuming debate:", error);
      toast({
        title: "Fehler",
        description: "Debate konnte nicht fortgesetzt werden",
        variant: "destructive",
      });
    }
  };

  const handleManualStartDebateTimer = async () => {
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
        p_event_id: eventId,
        p_session_token: sessionToken,
        p_actual_debate_start_time: now,
      });

      if (error) throw error;

      toast({
        title: "Debate-Timer gestartet",
        description: "Der Timer läuft jetzt",
      });
      onConfigUpdate();
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleResetTimers = async () => {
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

      const { error } = await supabase.rpc('reset_event_timers', {
        p_event_id: eventId,
        p_session_token: sessionToken,
      });

      if (error) throw error;

      toast({
        title: "Timer zurückgesetzt",
        description: "Alle Timer wurden zurückgesetzt",
      });
      onConfigUpdate();
    } catch (error) {
      console.error("Error resetting timers:", error);
      toast({
        title: "Fehler",
        description: "Timer konnten nicht zurückgesetzt werden",
        variant: "destructive",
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
          variant: "destructive",
        });
        return;
      }

      const { error } = await supabase.rpc("delete_event_secure", {
        p_event_id: eventId,
        p_session_token: sessionToken,
      });

      if (error) throw error;

      // Clear localStorage
      localStorage.removeItem(`participant_${eventId}`);
      localStorage.removeItem(`host_session_${eventId}`);

      toast({
        title: "Veranstaltung gelöscht",
        description: "Die Veranstaltung wurde erfolgreich gelöscht",
      });

      // Navigate to event list
      window.location.href = appPath("/");
    } catch (error: any) {
      toast({
        title: "Fehler",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Timer className="h-5 w-5" />
          Timer-Konfiguration
        </CardTitle>
        <CardDescription>
          Konfigurieren Sie Zeitlimits für die Debate
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <Label htmlFor="timer-enabled">Timer aktivieren</Label>
          <Switch
            id="timer-enabled"
            checked={timerEnabled}
            onCheckedChange={setTimerEnabled}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="total-time">Gesamtzeit (Minuten)</Label>
          <Input
            id="total-time"
            type="number"
            min="1"
            max="480"
            value={totalMinutes}
            onChange={(e) => setTotalMinutes(Math.max(1, parseInt(e.target.value) || 1))}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="speaker-time">Redezeit pro Person (Sekunden)</Label>
          <Input
            id="speaker-time"
            type="number"
            min="30"
            max="1800"
            value={speakerSeconds}
            onChange={(e) => setSpeakerSeconds(Math.max(30, parseInt(e.target.value) || 30))}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="warning-threshold">
            Warnung bei verbleibenden Sekunden
          </Label>
          <Input
            id="warning-threshold"
            type="number"
            min="5"
            max={speakerSeconds - 1}
            value={warningThreshold}
            onChange={(e) =>
              setWarningThreshold(Math.max(5, parseInt(e.target.value) || 5))
            }
          />
        </div>

        <div className="flex gap-2 flex-wrap">
          <Button onClick={handleSaveConfig} className="flex-1 basis-full h-11 sm:basis-0 sm:h-10">
            Einstellungen speichern
          </Button>
          <Button onClick={handleResetTimers} variant="outline" className="flex-1 basis-full h-11 sm:basis-0 sm:h-10">
            <RotateCcw className="h-4 w-4 mr-2" />
            Alle Timer zurücksetzen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

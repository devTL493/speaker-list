import { useState } from "react";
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
import { Play, RotateCcw, Timer, Pause, Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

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
      const { error } = await supabase
        .from("events")
        .update({
          total_debate_time_minutes: totalMinutes,
          speaker_time_seconds: speakerSeconds,
          warning_threshold_seconds: warningThreshold,
          timer_enabled: timerEnabled,
        })
        .eq("id", eventId);

      if (error) throw error;

      toast({
        title: "Timer konfiguriert",
        description: "Timer-Einstellungen wurden gespeichert",
      });
      onConfigUpdate();
    } catch (error) {
      console.error("Error saving timer config:", error);
      toast({
        title: "Fehler",
        description: "Timer-Einstellungen konnten nicht gespeichert werden",
        variant: "destructive",
      });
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
      const { error } = await supabase
        .from("events")
        .update({
          debate_started_at: new Date().toISOString(),
          timer_enabled: true,
          total_debate_time_minutes: totalMinutes,
          speaker_time_seconds: speakerSeconds,
          warning_threshold_seconds: warningThreshold,
        })
        .eq("id", eventId);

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
      const { error } = await supabase
        .from("events")
        .update({
          debate_paused: true,
          debate_pause_time: new Date().toISOString(),
        })
        .eq("id", eventId);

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
      // Calculate pause duration
      const pauseDuration = currentConfig.debate_pause_time
        ? Math.floor((Date.now() - new Date(currentConfig.debate_pause_time).getTime()) / 1000)
        : 0;

      const { error } = await supabase
        .from("events")
        .update({
          debate_paused: false,
          debate_pause_time: null,
          debate_accumulated_pause: (currentConfig.debate_accumulated_pause || 0) + pauseDuration,
        })
        .eq("id", eventId);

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
      const { error } = await supabase
        .from("events")
        .update({
          actual_debate_start_time: new Date().toISOString(),
        })
        .eq("id", eventId);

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
      // Delete all active speaker timers
      const { error: timerError } = await supabase
        .from("speaker_timers")
        .delete()
        .eq("event_id", eventId);

      if (timerError) throw timerError;

      // Reset debate timer
      const { error: eventError } = await supabase
        .from("events")
        .update({
          debate_started_at: null,
          actual_debate_start_time: null,
          debate_paused: false,
          debate_pause_time: null,
          debate_accumulated_pause: 0,
        })
        .eq("id", eventId);

      if (eventError) throw eventError;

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
      window.location.href = "/events";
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
            value={totalMinutes}
            onChange={(e) => setTotalMinutes(parseInt(e.target.value) || 0)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="speaker-time">Redezeit pro Person (Sekunden)</Label>
          <Input
            id="speaker-time"
            type="number"
            min="10"
            value={speakerSeconds}
            onChange={(e) => setSpeakerSeconds(parseInt(e.target.value) || 0)}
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
            value={warningThreshold}
            onChange={(e) =>
              setWarningThreshold(parseInt(e.target.value) || 0)
            }
          />
        </div>

        <div className="flex gap-2 flex-wrap">
          <Button onClick={handleSaveConfig} className="flex-1">
            Einstellungen speichern
          </Button>
          {!currentConfig.debate_started_at ? (
            <Button
              onClick={handleStartDebate}
              variant="secondary"
              disabled={!timerEnabled}
              className="flex-1"
            >
              <Play className="h-4 w-4 mr-2" />
              Debate starten
            </Button>
          ) : currentConfig.debate_started_at && !currentConfig.actual_debate_start_time ? (
            <Button
              onClick={handleManualStartDebateTimer}
              variant="secondary"
              className="flex-1"
            >
              <Timer className="h-4 w-4 mr-2" />
              Debate-Timer manuell starten
            </Button>
          ) : (
            <>
              {currentConfig.debate_paused ? (
                <Button
                  onClick={handleResumeDebate}
                  variant="secondary"
                  className="flex-1"
                >
                  <Play className="h-4 w-4 mr-2" />
                  Fortsetzen
                </Button>
              ) : (
                <Button
                  onClick={handlePauseDebate}
                  variant="secondary"
                  className="flex-1"
                >
                  <Pause className="h-4 w-4 mr-2" />
                  Pausieren
                </Button>
              )}
            </>
          )}
          <Button
            onClick={handleResetTimers}
            variant="outline"
            className="flex-1"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Zurücksetzen
          </Button>
        </div>

        {/* Delete Event Section */}
        <div className="pt-6 mt-6 border-t">
          <div className="space-y-2">
            <h4 className="text-sm font-medium text-muted-foreground">Danger Zone</h4>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" className="w-full">
                  <Trash2 className="h-4 w-4 mr-2" />
                  Veranstaltung löschen
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Veranstaltung wirklich löschen?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Diese Aktion kann nicht rückgängig gemacht werden. Alle Daten dieser Veranstaltung werden dauerhaft gelöscht.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Abbrechen</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteEvent} className="bg-destructive text-destructive-foreground">
                    Löschen
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

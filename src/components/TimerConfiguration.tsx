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
import { Play, RotateCcw, Timer } from "lucide-react";

interface TimerConfigurationProps {
  eventId: string;
  currentConfig: {
    total_debate_time_minutes: number | null;
    speaker_time_seconds: number | null;
    warning_threshold_seconds: number | null;
    timer_enabled: boolean;
    debate_started_at: string | null;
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
    try {
      const { error } = await supabase
        .from("events")
        .update({
          debate_started_at: new Date().toISOString(),
          timer_enabled: true,
        })
        .eq("id", eventId);

      if (error) throw error;

      toast({
        title: "Debate gestartet",
        description: "Der Debate-Timer läuft jetzt",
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
          <Button
            onClick={handleStartDebate}
            variant="secondary"
            disabled={!timerEnabled || !!currentConfig.debate_started_at}
            className="flex-1"
          >
            <Play className="h-4 w-4 mr-2" />
            Debate starten
          </Button>
          <Button
            onClick={handleResetTimers}
            variant="outline"
            className="flex-1"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Zurücksetzen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

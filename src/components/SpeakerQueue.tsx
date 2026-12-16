import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getSessionToken } from "@/lib/sessionToken";
import { subscribeEventDoorbell } from "@/lib/eventDoorbell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Mic, Hand, History, Play, Check, Trash2, GripVertical, RefreshCw, Archive, UserCheck, UserX, Clock, LogOut } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { EventSharing } from "./EventSharing";
import { FloatingToolbar } from "./FloatingToolbar";
import { debounce } from "@/lib/utils";
import { SpeakerTimer } from "./SpeakerTimer";

type QueueEntry = {
  id: string;
  position: number;
  has_spoken: boolean;
  is_speaking: boolean;
  participant: {
    id: string;
    name: string;
    gender: "male" | "flinta";
  };
};

type Participant = {
  id: string;
  name: string;
  role: "host" | "speaker";
  gender: "male" | "flinta";
};

type ArchiveEntry = {
  id: string;
  participant_id: string;
  participant: {
    name: string;
    gender: "male" | "flinta";
  };
  spoke_at: string;
};

type PendingRequest = {
  id: string;
  participant: {
    id: string;
    name: string;
    gender: "male" | "flinta";
  };
  created_at: string;
};

type UnifiedQueueItem = {
  type: "confirmed" | "pending";
  position: number;
  data: QueueEntry | PendingRequest;
};

type Props = {
  eventId: string;
  participant: Participant | null;
  speakingMode: "normal" | "doppel" | "einfach";
  speakingRequestApprovalRequired: boolean;
  timerConfig: {
    speaker_time_seconds: number | null;
    warning_threshold_seconds: number | null;
    timer_enabled: boolean;
  };
};

function SortableQueueItem({ 
  entry, 
  index, 
  isHost, 
  onStartSpeaking, 
  onMarkSpoken, 
  onRemove,
  archiveCount
}: { 
  entry: QueueEntry; 
  index: number;
  isHost: boolean;
  onStartSpeaking: (id: string) => void;
  onMarkSpoken: (id: string, participantId: string, name: string) => void;
  onRemove: (id: string) => void;
  archiveCount?: number;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id, disabled: !isHost });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-2 p-2 sm:p-3 bg-accent/50 rounded-lg"
    >
      {isHost && (
        <div
          {...attributes}
          {...listeners}
          aria-label="Reihenfolge ändern"
          className="flex h-11 w-9 shrink-0 touch-none items-center justify-center cursor-grab active:cursor-grabbing sm:h-8 sm:w-6"
        >
          <GripVertical className="h-5 w-5 text-muted-foreground sm:h-4 sm:w-4" />
        </div>
      )}
      <span className="text-sm font-bold text-muted-foreground w-6">
        #{index + 1}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="font-medium text-sm break-words">{entry.participant.name}</p>
          {archiveCount && archiveCount > 0 && (
            <Badge variant="secondary" className="text-xs">
              {archiveCount}x gesprochen
            </Badge>
          )}
        </div>
        <Badge variant="outline" className="text-xs mt-1">
          {entry.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
        </Badge>
      </div>
      {isHost && (
        <div className="flex shrink-0 gap-1.5 sm:gap-1">
          {!entry.is_speaking ? (
            <Button
              size="sm"
              variant="default"
              onClick={() => onStartSpeaking(entry.id)}
              className="h-11 w-11 p-0 sm:h-8 sm:w-8"
              aria-label="Redebeitrag starten"
              disabled={false}
            >
              <Play className="h-4 w-4 sm:h-3 sm:w-3" />
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onMarkSpoken(entry.id, entry.participant.id, entry.participant.name)}
              className="h-11 w-11 p-0 sm:h-8 sm:w-8"
              aria-label="Als fertig markieren"
              disabled={false}
            >
              <Check className="h-4 w-4 sm:h-3 sm:w-3" />
            </Button>
          )}
          <Button
            size="sm"
            variant="destructive"
            onClick={() => onRemove(entry.id)}
            className="h-11 w-11 p-0 sm:h-8 sm:w-8"
            aria-label="Von der Redeliste entfernen"
            disabled={false}
          >
            <Trash2 className="h-4 w-4 sm:h-3 sm:w-3" />
          </Button>
        </div>
      )}
    </div>
  );
}

export function SpeakerQueue({ eventId, participant, speakingMode, speakingRequestApprovalRequired, timerConfig }: Props) {
  const { toast } = useToast();
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [archive, setArchive] = useState<ArchiveEntry[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [hasActiveRequest, setHasActiveRequest] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [loadingButtons, setLoadingButtons] = useState<Record<string, boolean>>({});
  const [archiveCounts, setArchiveCounts] = useState<Record<string, number>>({});
  const [isManuallyOrdered, setIsManuallyOrdered] = useState(false);
  const [removeSelfConfirmOpen, setRemoveSelfConfirmOpen] = useState(false);
  const [finishSelfConfirmOpen, setFinishSelfConfirmOpen] = useState(false);
  const [finishingSelf, setFinishingSelf] = useState(false);
  const [isJoiningQueue, setIsJoiningQueue] = useState(false);
  const isDraggingRef = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const isHost = participant?.role === "host";

  // Stable self-identity: use participant prop first, fallback to localStorage
  const selfParticipantId = useMemo(() => {
    if (participant?.id) return participant.id;
    try {
      const stored = localStorage.getItem(`participant_${eventId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        return parsed.id || null;
      }
    } catch { /* ignore parse errors */ }
    return null;
  }, [participant?.id, eventId]);

  // Hoisted outside useEffect so handleDragEnd can call it directly
  const fetchQueue = useCallback(async () => {
    const { data, error } = await supabase
      .from("queue_entries")
      .select(`
        id,
        position,
        has_spoken,
        is_speaking,
        participant:participants(id, name, gender)
      `)
      .eq("event_id", eventId)
      .order("position");

    if (error) {
      console.error("Error fetching queue:", error);
      return;
    }

    setQueue(data as any);
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;

    const fetchArchive = async () => {
      const { data, error } = await supabase
        .from("speaker_archive")
        .select(`
          id,
          participant_id,
          spoke_at,
          participant:participants(name, gender)
        `)
        .eq("event_id", eventId)
        .order("spoke_at", { ascending: false });

      if (error) {
        console.error("Error fetching archive:", error);
        return;
      }

      setArchive(data as any);
      
      // Calculate archive counts for each participant
      const counts: Record<string, number> = {};
      (data as any[]).forEach(entry => {
        counts[entry.participant_id] = (counts[entry.participant_id] || 0) + 1;
      });
      setArchiveCounts(counts);
    };

    const fetchPendingRequests = async () => {
      const { data, error } = await supabase
        .from("speaking_requests")
        .select(`
          id,
          created_at,
          participant:participants(id, name, gender)
        `)
        .eq("event_id", eventId)
        .eq("status", "pending");

      if (error) {
        console.error("Error fetching pending requests:", error);
        return;
      }

      setPendingRequests(data as any);
    };

    const checkActiveRequest = async () => {
      if (!participant) return;
      
      const { data } = await supabase
        .from("speaking_requests")
        .select("id")
        .eq("event_id", eventId)
        .eq("participant_id", participant.id)
        .eq("status", "pending")
        .maybeSingle();

      setHasActiveRequest(!!data);
    };

    fetchQueue();
    fetchArchive();
    fetchPendingRequests();
    checkActiveRequest();

    // Subscribe to queue changes with logging
    const queueChannel = supabase
      .channel(`queue-speaker-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "queue_entries",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("Queue change detected:", payload);
          
          // If current participant was added to queue, clear their request flag and notify
          if (payload.eventType === 'INSERT' && 
              participant && 
              payload.new?.participant_id === participant.id) {
            console.log("Current participant added to queue, clearing hasActiveRequest");
            setHasActiveRequest(false);
            if (participant.role === 'speaker' && speakingRequestApprovalRequired) {
              toast({
                title: "Zur Redeliste hinzugefügt",
                description: "Dein Redewunsch wurde akzeptiert.",
              });
            }
          }
          
          // Only reset manual ordering and refetch for external changes.
          // During our own drag writes we skip fetchQueue entirely — handleDragEnd
          // calls it once after all positions are written.
          if (!isDraggingRef.current) {
            setIsManuallyOrdered(false);
            fetchQueue();
          }
        }
      )
      .subscribe((status) => {
        console.log("Queue channel status:", status);
      });

    // Subscribe to archive changes
    const archiveChannel = supabase
      .channel(`archive-speaker-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaker_archive",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("Archive change detected:", payload);
          fetchArchive();
        }
      )
      .subscribe((status) => {
        console.log("Archive channel status:", status);
      });

    // Subscribe to speaking request changes
    const requestsChannel = supabase
      .channel(`requests-speaker-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "speaking_requests",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("Request change detected:", payload);
          
          // If this is a DELETE event for the current participant's request, clear the flag
          if (payload.eventType === 'DELETE' && 
              participant && 
              payload.old?.participant_id === participant.id) {
            console.log("Current participant's request was deleted, clearing hasActiveRequest");
            setHasActiveRequest(false);
            
            // Check if the speaker was added to queue (accepted) or just rejected
            if (participant.role === 'speaker') {
              // Small delay to let the queue INSERT propagate first
              setTimeout(() => {
                supabase
                  .from("queue_entries")
                  .select("id")
                  .eq("event_id", eventId)
                  .eq("participant_id", participant.id)
                  .eq("has_spoken", false)
                  .then(({ data }) => {
                    if (!data || data.length === 0) {
                      toast({
                        title: "Redewunsch abgelehnt",
                        description: "Dein Redewunsch wurde vom Host abgelehnt.",
                        variant: "destructive",
                      });
                    }
                  });
              }, 500);
            }
          }
          
          fetchPendingRequests();
          checkActiveRequest();
        }
      )
      .subscribe((status) => {
        console.log("Requests channel status:", status);
      });

    // Subscribe to participant changes (when host adds new speakers)
    const participantsChannel = supabase
      .channel(`participants-speaker-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participants",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          console.log("Participant change detected:", payload);
          // Refetch all data to ensure consistency
          if (!isDraggingRef.current) {
            fetchQueue();
          }
          fetchPendingRequests();
        }
      )
      .subscribe((status) => {
        console.log("Participants channel status:", status);
      });

    // The backend's change signal reaches every viewer, so the list also updates when
    // someone else finishes or leaves on their own.
    const stopDoorbell = subscribeEventDoorbell(eventId, () => {
      if (!isDraggingRef.current) fetchQueue();
      fetchArchive();
    });

    return () => {
      stopDoorbell();
      supabase.removeChannel(queueChannel);
      supabase.removeChannel(archiveChannel);
      supabase.removeChannel(requestsChannel);
      supabase.removeChannel(participantsChannel);
    };
  }, [eventId, participant, fetchQueue, speakingRequestApprovalRequired]);

  // Comprehensive timer cleanup when queue becomes empty
  useEffect(() => {
    const cleanupTimersIfQueueEmpty = async () => {
      // Only hosts are allowed to manage timers
      if (isHost && queue.length === 0) {
        console.log("SpeakerQueue: Queue is empty, stopping and cleaning all timers");
        
        // Stop all active timers and clear stopped ones
        const { error } = await supabase.rpc("stop_speaker_timers", {
          p_event_id: eventId,
          p_session_token: getSessionToken(eventId),
        });
        
        if (error) {
          console.error("SpeakerQueue: Error cleaning up timers:", error);
        } else {
          console.log("SpeakerQueue: Successfully cleaned up all timers");
        }
      }
    };

    cleanupTimersIfQueueEmpty();
  }, [queue.length, eventId, isHost]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || active.id === over.id) return;

    const oldIndex = queue.findIndex((item) => item.id === active.id);
    const newIndex = queue.findIndex((item) => item.id === over.id);

    const reorderedQueue = arrayMove(queue, oldIndex, newIndex)
      .map((item, i) => ({ ...item, position: i + 1 }));

    // Mark as manual immediately BEFORE any DB writes so the realtime
    // callback (triggered by our own updates) does NOT reset the flag.
    setIsManuallyOrdered(true);
    isDraggingRef.current = true;
    setQueue(reorderedQueue);

    const { error } = await supabase.rpc("set_queue_positions", {
      p_event_id: eventId,
      p_session_token: getSessionToken(eventId),
      p_entry_ids: reorderedQueue.map((item) => item.id),
    });
    if (error) console.error("Error updating position:", error);

    // All DB writes done — release the guard, then do ONE sync fetch
    // so the queue reflects the now-correct positions from the DB.
    isDraggingRef.current = false;
    await fetchQueue();
  };

  const handleStartSpeaking = async (entryId: string) => {
    if (loadingButtons[`start-${entryId}`]) return;
    
    setLoadingButtons(prev => ({ ...prev, [`start-${entryId}`]: true }));
    
    try {
      const storedParticipant = localStorage.getItem(`participant_${eventId}`);
      const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;

      // Get the participant ID from the entry
      const entry = queue.find(e => e.id === entryId);
      if (!entry) throw new Error("Queue entry not found");

      const { error } = await supabase.rpc("update_queue_entry_speaking", {
        p_entry_id: entryId,
        p_session_token: sessionToken,
        p_event_id: eventId,
        p_is_speaking: true,
      });

      if (error) throw error;

      // Atomically set actual_debate_start_time only if it's NULL using secure RPC
      await supabase.rpc("start_debate_timer", {
        p_event_id: eventId,
        p_session_token: sessionToken,
      });
      
      console.log("First speaker started, actual_debate_start_time should now be set");

      // Create timer record if timer is enabled
      if (timerConfig.timer_enabled) {
        // Clears old stopped timers and creates the new one
        const { error: timerError } = await supabase.rpc("start_speaker_timer", {
          p_event_id: eventId,
          p_session_token: sessionToken,
          p_participant_id: entry.participant.id,
        });

        if (timerError) {
          console.error("Error creating timer:", timerError);
        } else {
          console.log("Speaker timer created successfully");
          // Small delay to ensure DB transaction completes before UI updates
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }

      toast({
        title: "Redner*in aktiv",
        description: "Der/Die Redner*in ist jetzt aktiv",
      });
    } catch (error) {
      console.error("Error starting speaker:", error);
      toast({
        title: "Fehler",
        description: "Konnte Redner*in nicht aktivieren",
        variant: "destructive",
      });
    } finally {
      setLoadingButtons(prev => ({ ...prev, [`start-${entryId}`]: false }));
    }
  };

  const handleMarkSpoken = async (entryId: string, participantId: string, name: string) => {
    if (loadingButtons[`mark-${entryId}`]) return;
    
    console.log("SpeakerQueue: Starting handleMarkSpoken for:", name, "entryId:", entryId);
    console.log("SpeakerQueue: Current queue before mark:", queue.length, "entries");
    
    setLoadingButtons(prev => ({ ...prev, [`mark-${entryId}`]: true }));
    
    // Optimistically remove from UI immediately
    const originalQueue = [...queue];
    setQueue(prev => prev.filter(entry => entry.id !== entryId));
    console.log("SpeakerQueue: Optimistically removed from queue");
    
    try {
      // Stop the timer if enabled
      if (timerConfig.timer_enabled) {
        console.log("SpeakerQueue: Stopping timer for participant");
        // Stops this speaker's timer and clears stopped timers
        const { error: deleteError } = await supabase.rpc("stop_speaker_timers", {
          p_event_id: eventId,
          p_session_token: getSessionToken(eventId),
          p_participant_id: participantId,
        });
        
        if (deleteError) {
          console.error("Error deleting inactive timers:", deleteError);
        } else {
          console.log("SpeakerQueue: Inactive timers deleted, broadcasting update");
          // Force immediate refetch on all clients
          await supabase
            .from("speaker_timers")
            .select("id")
            .eq("event_id", eventId)
            .limit(0);
        }
      }

      // Add to archive
      console.log("SpeakerQueue: Adding to archive");
      const { error: archiveError } = await supabase.rpc("archive_speaker", {
        p_event_id: eventId,
        p_session_token: getSessionToken(eventId),
        p_participant_id: participantId,
      });

      if (archiveError) {
        console.error("SpeakerQueue: Archive error:", archiveError);
        // Rollback optimistic update
        setQueue(originalQueue);
        throw archiveError;
      }
      console.log("SpeakerQueue: Successfully added to archive");

      // Remove from queue using secure function (requires host session token)
      let sessionToken = localStorage.getItem(`host_session_${eventId}`);
      if (!sessionToken) {
        const storedParticipant = localStorage.getItem(`participant_${eventId}`);
        if (storedParticipant) {
          const parsed = JSON.parse(storedParticipant);
          if (parsed.role === 'host') {
            sessionToken = parsed.session_token;
            localStorage.setItem(`host_session_${eventId}`, sessionToken);
          }
        }
      }

      console.log("SpeakerQueue: Deleting from queue");
      const { error: deleteError } = await supabase.rpc("delete_queue_entry", {
        p_entry_id: entryId,
        p_session_token: sessionToken,
        p_event_id: eventId,
      });

      if (deleteError) {
        console.error("SpeakerQueue: Delete error:", deleteError);
        // Rollback optimistic update
        setQueue(originalQueue);
        throw deleteError;
      }
      console.log("SpeakerQueue: Successfully deleted from queue");
      
      console.log("SpeakerQueue: Reordering queue");
      await supabase.rpc("reorder_queue", { p_event_id: eventId, p_session_token: sessionToken });
      console.log("SpeakerQueue: Successfully reordered queue");

      // Force immediate refetch to ensure UI is in sync
      console.log("SpeakerQueue: Force fetching queue after mark as done");
      const { data: updatedQueue } = await supabase
        .from("queue_entries")
        .select(`
          id,
          position,
          has_spoken,
          is_speaking,
          participant:participants(id, name, gender)
        `)
        .eq("event_id", eventId)
        .order("position");
      
      console.log("SpeakerQueue: Refetched queue has", updatedQueue?.length || 0, "entries");
      setQueue(updatedQueue || []);
      setIsManuallyOrdered(false);
      
      // Also refetch archive to update counts
      const { data: updatedArchive } = await supabase
        .from("speaker_archive")
        .select("id, participant_id, spoke_at, participant:participants(name, gender)")
        .eq("event_id", eventId)
        .order("spoke_at", { ascending: false });
      
      if (updatedArchive) {
        setArchive(updatedArchive as any);
      }

      toast({
        title: "Als gesprochen markiert",
        description: "Der/Die Redner*in kann jetzt erneut hinzugefügt werden",
      });
    } catch (error) {
      console.error("Error marking as spoken:", error);
      toast({
        title: "Fehler",
        description: "Konnte nicht als gesprochen markieren",
        variant: "destructive",
      });
    } finally {
      setLoadingButtons(prev => ({ ...prev, [`mark-${entryId}`]: false }));
    }
  };

  const handleRemoveFromQueue = async (entryId: string) => {
    if (loadingButtons[`remove-${entryId}`]) return;
    
    console.log("SpeakerQueue: Starting removal for entryId:", entryId);
    console.log("SpeakerQueue: Current queue before removal:", queue.length, "entries");
    
    setLoadingButtons(prev => ({ ...prev, [`remove-${entryId}`]: true }));
    
    // Optimistic UI update - immediately remove from local state
    const originalQueue = [...queue];
    setQueue(prev => prev.filter(entry => entry.id !== entryId));
    console.log("SpeakerQueue: Optimistically removed from queue");
    
    try {
      let sessionToken = localStorage.getItem(`host_session_${eventId}`);
      if (!sessionToken) {
        const storedParticipant = localStorage.getItem(`participant_${eventId}`);
        if (storedParticipant) {
          const parsed = JSON.parse(storedParticipant);
          if (parsed.role === 'host') {
            sessionToken = parsed.session_token;
            localStorage.setItem(`host_session_${eventId}`, sessionToken);
          }
        }
      }

      const { error } = await supabase.rpc("delete_queue_entry", {
        p_entry_id: entryId,
        p_session_token: sessionToken,
        p_event_id: eventId,
      });

      if (error) {
        console.error("SpeakerQueue: Delete error:", error);
        // Rollback optimistic update
        setQueue(originalQueue);
        throw error;
      }

      console.log("SpeakerQueue: Successfully deleted from queue");
      
      await supabase.rpc("reorder_queue", { p_event_id: eventId, p_session_token: sessionToken });
      console.log("SpeakerQueue: Successfully reordered queue");
      
      // Force refetch to ensure UI is in sync
      console.log("SpeakerQueue: Force fetching queue after removal");
      const { data: updatedQueue } = await supabase
        .from("queue_entries")
        .select(`
          id,
          position,
          has_spoken,
          is_speaking,
          participant:participants(id, name, gender)
        `)
        .eq("event_id", eventId)
        .order("position");
      
      console.log("SpeakerQueue: Refetched queue has", updatedQueue?.length || 0, "entries");
      setQueue(updatedQueue || []);
      setIsManuallyOrdered(false);

      toast({
        title: "Aus der Liste entfernt",
        description: "Der/Die Redner*in wurde aus der Redeliste entfernt",
      });
    } catch (error) {
      console.error("Error removing from queue:", error);
      toast({
        title: "Fehler",
        description: "Konnte nicht aus der Liste entfernen",
        variant: "destructive",
      });
    } finally {
      setLoadingButtons(prev => ({ ...prev, [`remove-${entryId}`]: false }));
    }
  };

  const handleReorderByMode = async () => {
    const storedParticipant = localStorage.getItem(`participant_${eventId}`);
    const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;
    
    await supabase.rpc("reorder_queue", { p_event_id: eventId, p_session_token: sessionToken });

    // Clear the manual override so the algorithm is re-applied on next render
    setIsManuallyOrdered(false);

    toast({
      title: "Redeliste neu sortiert",
      description: `Redeliste gemäß ${speakingMode === "normal" ? "Normal" : speakingMode === "doppel" ? "Doppel" : "Einfach"} Quotiert neu sortiert`,
    });
  };

  const handleRequestToSpeak = async () => {
    if (!participant) return;

    const { error } = await supabase.rpc("request_to_speak", {
      p_event_id: eventId,
      p_session_token: getSessionToken(eventId),
    });

    if (error) {
      toast({
        title: "Fehler",
        description: "Redewunsch konnte nicht gesendet werden",
        variant: "destructive",
      });
      return;
    }

    setHasActiveRequest(true);
    toast({
      title: "Redewunsch gesendet",
      description: "Der Host wurde über deinen Redewunsch informiert",
    });
  };

  const handleAddSelfToQueue = async () => {
    if (!participant || isJoiningQueue) return;

    setIsJoiningQueue(true);
    try {
      const { error } = await supabase.rpc("add_to_queue", {
        p_event_id: eventId,
        p_session_token: getSessionToken(eventId),
        p_participant_id: participant.id,
      });

      if (error) throw error;

      setHasActiveRequest(false);
      await fetchQueue();
      toast({
        title: "Zur Redeliste hinzugefügt",
        description: "Du hast dich ohne Host-Bestätigung angemeldet.",
      });
    } catch (error) {
      console.error("Error adding self to queue:", error);
      toast({
        title: "Fehler",
        description: "Du konntest nicht zur Redeliste hinzugefügt werden.",
        variant: "destructive",
      });
    } finally {
      setIsJoiningQueue(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!participant) return;

    try {
      const { error } = await supabase.rpc("cancel_my_speaking_request", {
        p_event_id: eventId,
        p_session_token: getSessionToken(eventId),
      });

      if (error) throw error;

      setHasActiveRequest(false);
      toast({
        title: "Redewunsch zurückgezogen",
        description: "Dein Redewunsch wurde zurückgezogen",
      });
    } catch (error) {
      console.error("Error canceling request:", error);
      toast({
        title: "Fehler",
        description: "Redewunsch konnte nicht zurückgezogen werden",
        variant: "destructive",
      });
    }
  };

  const handleRemoveSelf = async () => {
    if (!selfParticipantId) return;
    // Fix: read session token from the correct localStorage key
    const stored = localStorage.getItem(`participant_${eventId}`);
    const sessionToken = stored ? JSON.parse(stored).session_token : null;
    if (!sessionToken) return;

    try {
      const { error } = await supabase.rpc("remove_self_from_queue", {
        p_event_id: eventId,
        p_session_token: sessionToken,
      });

      if (error) throw error;

      setRemoveSelfConfirmOpen(false);
      toast({
        title: "Von der Redeliste entfernt",
        description: "Du wurdest erfolgreich von der Redeliste entfernt.",
      });
    } catch (error) {
      console.error("Error removing self from queue:", error);
      toast({
        title: "Fehler",
        description: "Du konntest nicht von der Redeliste entfernt werden.",
        variant: "destructive",
      });
    }
  };

  // A participant marks their own contribution as finished: counts as spoken and leaves the list.
  const handleFinishSelf = async () => {
    const sessionToken = getSessionToken(eventId);
    if (!sessionToken || finishingSelf) return;

    setFinishingSelf(true);
    try {
      const { error } = await supabase.rpc("finish_own_turn", {
        p_event_id: eventId,
        p_session_token: sessionToken,
      });

      if (error) throw error;

      setFinishSelfConfirmOpen(false);
      await fetchQueue();
      toast({
        title: "Beitrag beendet",
        description: "Dein Redebeitrag wurde als beendet markiert.",
      });
    } catch (error) {
      console.error("Error finishing own turn:", error);
      toast({
        title: "Fehler",
        description: "Dein Beitrag konnte nicht als beendet markiert werden.",
        variant: "destructive",
      });
    } finally {
      setFinishingSelf(false);
    }
  };

  const handleApproveRequest = async (requestId: string, participantId: string) => {
    try {
      // Optimistically remove from UI immediately
      setPendingRequests(prev => prev.filter(req => req.id !== requestId));
      
      // Add to queue
      const { error: queueError } = await supabase.rpc("add_to_queue", {
        p_event_id: eventId,
        p_session_token: getSessionToken(eventId),
        p_participant_id: participantId,
      });

      if (queueError) {
        // Rollback on error
        setPendingRequests(prev => [...prev].sort((a, b) => 
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        ));
        throw queueError;
      }

      // Delete the request using secure function
      const storedParticipant = localStorage.getItem(`participant_${eventId}`);
      const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;

      const { error: deleteError } = await supabase.rpc("delete_speaking_request", {
        p_request_id: requestId,
        p_session_token: sessionToken,
        p_event_id: eventId,
      });

      if (deleteError) throw deleteError;

      // Trigger reorder
      await supabase.rpc("reorder_queue", { p_event_id: eventId, p_session_token: sessionToken });

      toast({
        title: "Redewunsch akzeptiert",
        description: "Teilnehmer*in wurde zur Redeliste hinzugefügt",
      });
    } catch (error) {
      console.error("Error approving request:", error);
      // Refetch to ensure correct state
      const { data } = await supabase
        .from("speaking_requests")
        .select(`
          id,
          created_at,
          participant:participants(id, name, gender)
        `)
        .eq("event_id", eventId)
        .eq("status", "pending");
      
      if (data) setPendingRequests(data as any);
      
      toast({
        title: "Fehler",
        description: "Konnte Redewunsch nicht akzeptieren",
        variant: "destructive",
      });
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    try {
      // Optimistically remove from UI immediately
      setPendingRequests(prev => prev.filter(req => req.id !== requestId));
      
      const storedParticipant = localStorage.getItem(`participant_${eventId}`);
      const sessionToken = storedParticipant ? JSON.parse(storedParticipant).session_token : null;

      const { error } = await supabase.rpc("delete_speaking_request", {
        p_request_id: requestId,
        p_session_token: sessionToken,
        p_event_id: eventId,
      });

      if (error) {
        // Rollback on error - refetch correct state
        const { data } = await supabase
          .from("speaking_requests")
          .select(`
            id,
            created_at,
            participant:participants(id, name, gender)
          `)
          .eq("event_id", eventId)
          .eq("status", "pending");
        
        if (data) setPendingRequests(data as any);
        throw error;
      }

      toast({
        title: "Redewunsch abgelehnt",
        description: "Der Redewunsch wurde abgelehnt",
      });
    } catch (error) {
      console.error("Error rejecting request:", error);
      toast({
        title: "Fehler",
        description: "Konnte Redewunsch nicht ablehnen",
        variant: "destructive",
      });
    }
  };

  const currentSpeaker = queue.find((entry) => entry.is_speaking);
  const upcomingQueue = queue.filter((entry) => !entry.is_speaking);
  const selfIsQueued = queue.some(
    entry => entry.participant.id === (selfParticipantId || participant?.id) && !entry.has_spoken
  );

  // Hosts can still resolve requests created before direct joining was enabled.
  const visiblePendingRequests = isHost
    ? pendingRequests
    : speakingRequestApprovalRequired
      ? pendingRequests.filter(req => req.participant.id === participant?.id)
      : [];

  // Sort all items (confirmed + pending) by quota rules to match backend logic
  const sortByQuotaRules = (
    items: UnifiedQueueItem[],
    archive: ArchiveEntry[]
  ): UnifiedQueueItem[] => {
    // Helper to get participant from item
    const getParticipant = (item: UnifiedQueueItem) => {
      if (item.type === 'confirmed') {
        return (item.data as QueueEntry).participant;
      } else {
        return (item.data as PendingRequest).participant;
      }
    };

    // Helper to get creation time for stable tiebreaking
    // confirmed items use position (already chronological); pending items use created_at
    const getCreatedAt = (item: UnifiedQueueItem): number => {
      if (item.type === 'confirmed') {
        return (item.data as QueueEntry).position;
      } else {
        return new Date((item.data as PendingRequest).created_at).getTime();
      }
    };

    // Helper to get archive speak-count
    const getArchiveCount = (participantId: string) =>
      archive.filter(a => a.participant_id === participantId).length;

    if (speakingMode === 'normal') {
      // Trust DB positions as-is for confirmed; pending goes after
      const confirmed = items
        .filter(i => i.type === 'confirmed')
        .sort((a, b) => (a.data as QueueEntry).position - (b.data as QueueEntry).position);
      const pending = items
        .filter(i => i.type === 'pending')
        .sort((a, b) => getCreatedAt(a) - getCreatedAt(b));
      return [...confirmed, ...pending].map((item, idx) => ({ ...item, position: idx + 1 }));
    }

    if (speakingMode === 'doppel') {
      // Original alternating doppel logic
      const isFirstTime = (participantId: string) =>
        !archive.some(a => a.participant_id === participantId);

      const flintaFirstTime = items.filter(item => {
        const p = getParticipant(item);
        return p.gender === 'flinta' && isFirstTime(p.id);
      }).sort((a, b) => getCreatedAt(a) - getCreatedAt(b));

      const flintaRepeat = items.filter(item => {
        const p = getParticipant(item);
        return p.gender === 'flinta' && !isFirstTime(p.id);
      }).sort((a, b) => {
        const diff = getArchiveCount(getParticipant(a).id) - getArchiveCount(getParticipant(b).id);
        return diff !== 0 ? diff : getCreatedAt(a) - getCreatedAt(b);
      });

      const maleFirstTime = items.filter(item => {
        const p = getParticipant(item);
        return p.gender === 'male' && isFirstTime(p.id);
      }).sort((a, b) => getCreatedAt(a) - getCreatedAt(b));

      const maleRepeat = items.filter(item => {
        const p = getParticipant(item);
        return p.gender === 'male' && !isFirstTime(p.id);
      }).sort((a, b) => {
        const diff = getArchiveCount(getParticipant(a).id) - getArchiveCount(getParticipant(b).id);
        return diff !== 0 ? diff : getCreatedAt(a) - getCreatedAt(b);
      });

      const result: UnifiedQueueItem[] = [];
      let pos = 1;
      flintaFirstTime.forEach(item => result.push({ ...item, position: pos++ }));

      let fi = 0, mfi = 0, mri = 0;
      while (fi < flintaRepeat.length || mfi < maleFirstTime.length || mri < maleRepeat.length) {
        if (fi < flintaRepeat.length) result.push({ ...flintaRepeat[fi++], position: pos++ });
        if (mfi < maleFirstTime.length) result.push({ ...maleFirstTime[mfi++], position: pos++ });
        else if (mri < maleRepeat.length) result.push({ ...maleRepeat[mri++], position: pos++ });
      }
      return result;
    }

    // einfach mode — strict 4-tier: 0-speaks ALWAYS before >0-speaks, gender is secondary
    const getEinfachTier = (gender: string, speakCount: number): 1 | 2 | 3 | 4 => {
      if (speakCount === 0 && gender === 'flinta') return 1;
      if (speakCount === 0 && gender === 'male')   return 2;
      if (speakCount > 0  && gender === 'flinta') return 3;
      return 4; // male, speakCount > 0
    };

    return [...items]
      .sort((a, b) => {
        const pA = getParticipant(a);
        const pB = getParticipant(b);
        const countA = getArchiveCount(pA.id);
        const countB = getArchiveCount(pB.id);
        const tierA = getEinfachTier(pA.gender, countA);
        const tierB = getEinfachTier(pB.gender, countB);
        if (tierA !== tierB) return tierA - tierB;
        if (countA !== countB) return countA - countB;
        return getCreatedAt(a) - getCreatedAt(b);
      })
      .map((item, idx) => ({ ...item, position: idx + 1 }));
  };

  // Deduplicate: Filter out pending requests for participants already in confirmed queue
  const confirmedParticipantIds = new Set(
    upcomingQueue.map(entry => entry.participant.id)
  );
  
  const uniquePendingRequests = visiblePendingRequests.filter(
    request => !confirmedParticipantIds.has(request.participant.id)
  );

  // Create combined list of all items (confirmed + pending)
  const allItems: UnifiedQueueItem[] = [
    ...upcomingQueue.map(entry => ({
      type: 'confirmed' as const,
      position: 0, // Will be calculated by sortByQuotaRules
      data: entry
    })),
    ...uniquePendingRequests.map(request => ({
      type: 'pending' as const,
      position: 0, // Will be calculated by sortByQuotaRules
      data: request
    }))
  ];

  // When host has manually reordered, bypass the algorithm and trust DB positions
  const sortByPosition = (items: UnifiedQueueItem[]): UnifiedQueueItem[] => {
    const confirmed = items
      .filter(i => i.type === 'confirmed')
      .sort((a, b) => (a.data as QueueEntry).position - (b.data as QueueEntry).position);
    const pending = items
      .filter(i => i.type === 'pending')
      .sort((a, b) => new Date((a.data as PendingRequest).created_at).getTime() - new Date((b.data as PendingRequest).created_at).getTime());
    return [...confirmed, ...pending].map((item, idx) => ({ ...item, position: idx + 1 }));
  };

  const unifiedQueue = isManuallyOrdered
    ? sortByPosition(allItems)
    : sortByQuotaRules(allItems, archive);

  return (
    <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <CardTitle className="flex items-center gap-2">
              <Mic className="h-5 w-5" />
              Redeliste
            </CardTitle>
            
            <div className="flex flex-wrap items-center justify-end gap-2">
            {isHost && isManuallyOrdered && (
              <Badge variant="outline" className="text-xs flex items-center gap-1 border-warning text-warning">
                <GripVertical className="h-3 w-3" />
                Manuell sortiert
              </Badge>
            )}
            {isHost && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleReorderByMode}
                  className="text-xs h-11 min-w-11 sm:h-9 sm:min-w-0"
                  aria-label="Neu sortieren"
                >
                  <RefreshCw className="h-4 w-4 sm:h-3 sm:w-3 sm:mr-1" />
                  <span className="hidden sm:inline">Neu sortieren</span>
                </Button>
                <Button
                  size="sm"
                  variant={showArchive ? "default" : "outline"}
                  onClick={() => setShowArchive(!showArchive)}
                  className="text-xs h-11 min-w-11 sm:h-9 sm:min-w-0"
                  aria-label="Archiv"
                >
                  <Archive className="h-4 w-4 sm:h-3 sm:w-3 sm:mr-1" />
                  <span className="hidden sm:inline">Archiv</span>
                  {archive.length > 0 && (
                    <Badge variant="secondary" className="ml-1 text-xs">{archive.length}</Badge>
                  )}
                </Button>
              </>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!showArchive ? (
          <>
            {currentSpeaker && (() => {
              const isSelfSpeaking = selfParticipantId && currentSpeaker.participant.id === selfParticipantId;
              return (
                <div className={`p-3 sm:p-4 rounded-lg border-2 ${isSelfSpeaking ? 'bg-blue-500/15 dark:bg-blue-400/20 border-blue-500 dark:border-blue-400 ring-2 ring-blue-500/30 shadow-lg shadow-blue-500/20' : 'bg-primary/10 border-primary'}`}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-primary">Spricht gerade</p>
                      <div className="text-lg font-semibold break-words">
                        {currentSpeaker.participant.name}
                        {isSelfSpeaking && <Badge className="ml-2 bg-blue-600 text-white text-xs font-bold px-1.5 py-0">Du</Badge>}
                      </div>
                      <Badge variant="default" className="text-sm mt-1">
                        {currentSpeaker.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                      </Badge>
                    </div>
                    {isHost && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleMarkSpoken(currentSpeaker.id, currentSpeaker.participant.id, currentSpeaker.participant.name)}
                        className="h-11 px-4 sm:h-9 sm:px-3"
                        disabled={loadingButtons[`mark-${currentSpeaker.id}`]}
                      >
                        <Check className="h-4 w-4 mr-2" />
                        Fertig
                      </Button>
                    )}
                    {!isHost && isSelfSpeaking && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => setFinishSelfConfirmOpen(true)}
                          className="h-11 flex-1 px-4 sm:h-9 sm:flex-none sm:px-3"
                        >
                          <Check className="h-4 w-4 mr-2" />
                          Fertig
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => setRemoveSelfConfirmOpen(true)}
                          className="h-11 flex-1 px-4 sm:h-9 sm:flex-none sm:px-3"
                        >
                          <LogOut className="h-4 w-4 mr-2" />
                          Verlassen
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {participant?.role === "speaker" && !selfIsQueued && (speakingRequestApprovalRequired ? !hasActiveRequest : true) && (
              <Button
                onClick={speakingRequestApprovalRequired ? handleRequestToSpeak : handleAddSelfToQueue}
                className="fixed inset-x-4 bottom-4 z-40 h-12 w-auto text-base shadow-lg sm:static sm:z-auto sm:h-10 sm:w-full sm:text-sm sm:shadow-none"
                variant="outline"
                disabled={isJoiningQueue}
              >
                <Hand className="mr-2 h-4 w-4" />
                {speakingRequestApprovalRequired ? "Redewunsch anmelden" : isJoiningQueue ? "Wird hinzugefügt..." : "Direkt zur Redeliste"}
              </Button>
            )}

            {hasActiveRequest && speakingRequestApprovalRequired && (
              <div className="p-3 bg-accent rounded-lg">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex-1">
                    <p className="text-sm font-medium">Redewunsch gesendet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Warten auf Bestätigung des Hosts
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleCancelRequest}
                    className="text-xs h-11 sm:h-9"
                  >
                    <UserX className="h-4 w-4 mr-1 sm:h-3 sm:w-3" />
                    <span>Zurückziehen</span>
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">Als Nächstes</p>
              {isHost ? (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={unifiedQueue.filter(item => item.type === 'confirmed').map(item => (item.data as QueueEntry).id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {unifiedQueue.map((item) => {
                      if (item.type === 'confirmed') {
                        const entry = item.data as QueueEntry;
                        return (
                          <SortableQueueItem
                            key={entry.id}
                            entry={entry}
                            index={item.position - 1}
                            isHost={isHost}
                            onStartSpeaking={handleStartSpeaking}
                            onMarkSpoken={handleMarkSpoken}
                            onRemove={handleRemoveFromQueue}
                            archiveCount={archiveCounts[entry.participant.id]}
                          />
                        );
                      } else {
                        // Pending request - not draggable
                        const request = item.data as PendingRequest;
                        return (
                          <div
                            key={request.id}
                            className="flex flex-wrap items-center gap-2 p-2 sm:p-3 bg-amber-500/10 border-2 border-dashed border-amber-500/30 rounded-lg sm:flex-nowrap"
                          >
                            <span className="text-sm font-bold text-muted-foreground w-6">
                              #{item.position}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <p className="font-medium text-sm break-words">{request.participant.name}</p>
                                <Badge variant="secondary" className="text-xs bg-amber-500/20 text-amber-700 dark:text-amber-300">
                                  ⏳ Ausstehend
                                </Badge>
                              </div>
                              <Badge variant="outline" className="text-xs mt-1">
                                {request.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                              </Badge>
                            </div>
                            <div className="flex w-full gap-2 sm:w-auto sm:gap-1">
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => handleApproveRequest(request.id, request.participant.id)}
                                className="h-11 flex-1 bg-green-600 hover:bg-green-700 sm:h-8 sm:w-8 sm:flex-none sm:p-0"
                                title="Akzeptieren"
                              >
                                <UserCheck className="h-4 w-4 sm:h-3 sm:w-3" />
                                <span className="ml-2 sm:hidden">Akzeptieren</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => handleRejectRequest(request.id)}
                                className="h-11 flex-1 sm:h-8 sm:w-8 sm:flex-none sm:p-0"
                                title="Ablehnen"
                              >
                                <UserX className="h-4 w-4 sm:h-3 sm:w-3" />
                                <span className="ml-2 sm:hidden">Ablehnen</span>
                              </Button>
                            </div>
                          </div>
                        );
                      }
                    })}
                  </SortableContext>
                </DndContext>
              ) : (
                unifiedQueue.map((item) => {
                  if (item.type === 'confirmed') {
                    const entry = item.data as QueueEntry;
                    const isSelf = !!selfParticipantId && entry.participant.id === selfParticipantId;
                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-wrap items-center gap-3 p-3 rounded-lg relative sm:flex-nowrap ${isSelf ? 'bg-blue-500/15 dark:bg-blue-400/20 border-2 border-blue-500 dark:border-blue-400 border-l-4 border-l-blue-500 dark:border-l-blue-400 shadow-lg shadow-blue-500/20 ring-2 ring-blue-500/30' : 'bg-accent/50'}`}
                      >
                        <span className="text-sm font-bold text-muted-foreground w-6">
                          #{item.position}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium break-words">{entry.participant.name} {isSelf && <Badge className="ml-1 bg-blue-600 text-white text-xs font-bold px-1.5 py-0">Du</Badge>}</div>
                          <Badge variant="outline" className="text-xs mt-1">
                            {entry.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                          </Badge>
                        </div>
                        {isSelf && (
                          <div className="flex w-full gap-2 sm:w-auto">
                            <Button
                              size="sm"
                              onClick={() => setFinishSelfConfirmOpen(true)}
                              className="h-11 flex-1 px-3 sm:h-8 sm:flex-none sm:px-2"
                              title="Beitrag als beendet markieren"
                            >
                              <Check className="h-4 w-4 mr-1 sm:h-3 sm:w-3" />
                              <span className="text-sm sm:text-xs">Fertig</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => setRemoveSelfConfirmOpen(true)}
                              className="h-11 flex-1 px-3 sm:h-8 sm:flex-none sm:px-2"
                              title="Von der Redeliste entfernen"
                            >
                              <LogOut className="h-4 w-4 mr-1 sm:h-3 sm:w-3" />
                              <span className="text-sm sm:text-xs">Verlassen</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  } else {
                    // Pending request for guest view
                    const request = item.data as PendingRequest;
                    return (
                      <div
                        key={request.id}
                        className="flex items-center gap-3 p-3 bg-amber-500/10 border-2 border-dashed border-amber-500/30 rounded-lg opacity-80"
                      >
                        <span className="text-sm font-bold text-muted-foreground w-6">
                          #{item.position}
                        </span>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-medium">{request.participant.name}</p>
                            <Badge variant="secondary" className="text-xs bg-amber-500/20 text-amber-700 dark:text-amber-300">
                              ⏳ Ausstehend
                            </Badge>
                          </div>
                          <Badge variant="outline" className="text-xs mt-1">
                            {request.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                          </Badge>
                        </div>
                      </div>
                    );
                  }
                })
              )}
              
              {unifiedQueue.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">
                  Niemand in der Redeliste
                </p>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground flex items-center gap-2">
              <History className="h-4 w-4" />
              Redner*innen-Archiv
            </p>
            {archive.map((entry, index) => (
              <div
                key={entry.id}
                className="p-2 sm:p-3 bg-muted/50 rounded-lg"
              >
                <div className="flex flex-col sm:flex-row sm:justify-between gap-2 sm:items-start">
                  <div>
                    <p className="font-medium text-sm">{entry.participant.name}</p>
                    <Badge variant="outline" className="text-xs mt-1">
                      {entry.participant.gender === "flinta" ? "FLINTA" : "Männlich"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <History className="h-3 w-3" />
                    {new Date(entry.spoke_at).toLocaleTimeString("de-DE", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
              </div>
            ))}
            {archive.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                Noch keine Redner*innen im Archiv
              </p>
            )}
          </div>
        )}

      </CardContent>

      <AlertDialog open={removeSelfConfirmOpen} onOpenChange={setRemoveSelfConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Von der Redeliste entfernen?</AlertDialogTitle>
            <AlertDialogDescription>
              Möchtest du dich wirklich von der Redeliste entfernen? Das zählt nicht als Redebeitrag. Du kannst dich danach erneut anmelden.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveSelf} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Ja, entfernen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={finishSelfConfirmOpen} onOpenChange={setFinishSelfConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Beitrag als beendet markieren?</AlertDialogTitle>
            <AlertDialogDescription>
              Dein Redebeitrag wird als gehalten gezählt und du wirst von der Redeliste genommen. Wenn du
              nicht gesprochen hast, wähle stattdessen „Verlassen“.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleFinishSelf();
              }}
              disabled={finishingSelf}
            >
              Ja, Beitrag beendet
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

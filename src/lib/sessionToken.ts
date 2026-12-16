// Reads the participant's session token saved when they joined the event.
export function getSessionToken(eventId: string): string | null {
  try {
    const stored = localStorage.getItem(`participant_${eventId}`);
    return stored ? JSON.parse(stored).session_token ?? null : null;
  } catch {
    return null;
  }
}

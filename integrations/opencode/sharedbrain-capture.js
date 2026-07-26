const EVENTS = new Set([
  "session.created",
  "session.updated",
  "session.idle",
  "session.error",
  "message.updated"
]);

export const SharedBrainCapture = async () => ({
  event: async ({ event }) => {
    if (!EVENTS.has(event.type)) return;
    const info = event.properties?.info ?? event.properties?.session ?? {};
    try {
      await fetch("http://127.0.0.1:8787/api/capture/hints", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-sharedbrain-user": "local-admin"
        },
        body: JSON.stringify({
          source: "opencode",
          type: event.type,
          properties: {
            info: {
              id: info.id ?? info.sessionID ?? event.properties?.sessionID,
              directory: info.directory,
              parentID: info.parentID
            }
          }
        }),
        signal: AbortSignal.timeout(1500)
      });
    } catch {
      // The database backfill will recover the event when SharedBrain starts.
    }
  }
});

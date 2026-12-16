/**
 * extras/studio3d/yieldTask.ts
 *
 * Lets the page paint between slices of long work (batch exports, scale reports, diagnostics). A MessageChannel task
 * instead of setTimeout: browsers throttle timers in background tabs and hidden frames (down to one per minute after a
 * while), while posted messages keep running, so a long export does not stall when you switch tabs.
 */
export function yieldTask(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { ch.port1.close(); resolve(); };
    ch.port2.postMessage(0);
  });
}

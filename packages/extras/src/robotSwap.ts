/**
 * extras/robotSwap.ts
 *
 * The 3D Studio lets you pick another robot for any Extras tool ("Use as the robot of …"). The choice lives in
 * localStorage (opendevv.extras.robots = { toolId: robotId }). When an Extras page loads, this sets
 * window.OPENDEVV_ROBOT_SWAP = { <the tool's default robot>: <your robot> }, and the mascot scheduler
 * (src/opendevv/mascot/scheduler.ts) draws your robot wherever the page shows its default one.
 */
import { FEATURES } from './registry';

const KEY = 'opendevv.extras.robots';

/** The tool this page belongs to, from its file name (the .dc.html page or its standalone .html copy). */
export function currentToolId(): string {
  const file = decodeURIComponent((location.pathname.split('/').pop() || '').trim());
  const f = FEATURES.find((x) => x.file === file || x.file.replace(/\.dc\.html$/, '.html') === file);
  return f ? f.id : '';
}

/** Installs the swap for the current page. Safe to call more than once. */
export function applyRobotSwap(): void {
  let map: Record<string, string> = {};
  try {
    map = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    return;
  }
  const id = currentToolId();
  const f = FEATURES.find((x) => x.id === id);
  const w = window as any;
  if (f && map[id] && map[id] !== f.robot) w.OPENDEVV_ROBOT_SWAP = { ...(w.OPENDEVV_ROBOT_SWAP || {}), [f.robot]: map[id] };
}

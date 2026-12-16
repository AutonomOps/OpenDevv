/**
 * types/globals.d.ts
 *
 * Globals the runtime reads from window: the built-in Claude helper, the desktop bridge, the skills catalog and the
 * 3D renderer (assets/3d/*.js). Everything is optional because each one may be missing (no desktop app, catalog
 * still loading, renderer not on this page).
 */
import type { ClaudeHelperRequest, NativeBridge, SkillsCatalog } from './domain';

declare global {
  /** TSX renders through window.React (see shared/react.ts); element props are checked by React at runtime. */
  namespace JSX {
    interface IntrinsicElements {
      [element: string]: any;
    }
  }
  interface Window {
    /** Built-in Claude helper available in the design preview (test mode). */
    claude?: { complete(req: string | ClaudeHelperRequest): Promise<string> };
    /** Desktop bridge exposed by electron/preload.js. */
    opendevvNative?: NativeBridge;
    /** Skills catalog loaded from assets/data/skills.js. */
    OPENDEVV_SKILLS?: SkillsCatalog;
    /** App-level reduced-motion switch (Settings → Appearance). */
    OPENDEVV_REDUCED_MOTION?: boolean;
    /** Glossy 3D renderer (assets/3d/explainer-gl.js). */
    X3G?: any;
    /** React component that draws a 3D object (src/opendevv/mascot). */
    OpenDevvMascot?: any;
    /** The runtime bundle (dist/opendevv.js). */
    OpenDevvModules?: { app: any; v0: any; extras?: any; graph?: any; version: string };
    /** Shared OpenDevv services for the Extras pages. */
    OpenDevv?: any;
    /** Brand logos (assets/logos/logos.js) and the 3D asset index (assets/3d/opendevv-gl-*.js). */
    OPENDEVV_LOGOS?: Record<string, any>;
    OPENDEVV_3D?: any;
    /** In-flight load of the skills catalog, shared by every caller. */
    __opendevvSkillsP?: Promise<unknown>;
    /** Console access for support and automated checks. */
    __opendevv?: any;
    showDirectoryPicker?(o?: { mode?: 'read' | 'readwrite' }): Promise<FileSystemDirectoryHandle>;
    webkitSpeechRecognition?: any;
    SpeechRecognition?: any;
  }
  /** File System Access API pieces not yet in lib.dom for every TypeScript version. */
  interface FileSystemDirectoryHandle {
    values(): AsyncIterableIterator<FileSystemHandle>;
    entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
    queryPermission?(o?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
    requestPermission?(o?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  }
}

export {};

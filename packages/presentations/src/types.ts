/**
 * present/types.ts
 *
 * Shapes shared by Quick PPT and Quick PDF. Both turn a conversation (Ask Code or Experts Chat) into an artefact:
 *   - a deck of AIMinds slide specs, rendered by the AIMinds visual runtime (visuals/runtime/browser.js) and exported
 *     by AIM_EXPORT (app/aiminds-export.js), or
 *   - a designed multi-page summary, rendered by SummaryPage.tsx and captured into a PDF by pdf.ts.
 */

/** One turn of the conversation being presented. */
export interface PresentMessage {
  role: 'user' | 'assistant';
  text: string;
}

/** A chat visual the conversation already showed (graph widgets, AIMinds library cards). */
export interface PresentVisual {
  name: string;
  spec: any;
}

/** What a host page hands to the panel. */
export interface PresentSource {
  kind: 'askcode' | 'experts';
  /** The topic: usually the first question. */
  title: string;
  /** Repository the answers are grounded in (Ask Code, or Experts Chat with the code graph attached). */
  repo?: string;
  /** Expert persona (Experts Chat). */
  who?: string;
  messages: PresentMessage[];
  visuals?: PresentVisual[];
  /** path:line references the answers cite. */
  evidence?: string[];
}

/** An AIMinds slide spec: `type` is one of the slide.* archetypes (see deck.ts SLIDE_TYPES). */
export interface SlideSpec {
  type: string;
  title?: string;
  subtitle?: string;
  eyebrow?: string;
  theme?: string;
  voice?: string;
  data?: any;
  [key: string]: any;
}

export interface Deck {
  title: string;
  slides: SlideSpec[];
}

/** A theme / design-system choice: the object AIMinds' Theme Gallery hands out. */
export interface DesignSel {
  preset?: string;
  ds?: string;
  anim?: string;
  layout?: string;
}

/** One section of the structured summary the model writes for the PDF. */
export interface SummarySection {
  heading: string;
  paragraphs: string[];
  bullets: string[];
  table: { columns: string[]; rows: string[][] } | null;
  callout: { label: string; text: string } | null;
  code: { lang: string; text: string } | null;
  cites: string[];
}

export interface SummaryDoc {
  title: string;
  subtitle: string;
  audience: string;
  abstract: string;
  keyFacts: { label: string; value: string; note: string }[];
  sections: SummarySection[];
  risks: string[];
  nextSteps: string[];
}

/** One block on a PDF page (pagination works on these). */
export type PageBlock =
  | { t: 'h'; text: string; n: number }
  | { t: 'p'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'table'; columns: string[]; rows: string[][] }
  | { t: 'callout'; label: string; text: string }
  | { t: 'code'; lang: string; text: string }
  | { t: 'cites'; items: string[] }
  | { t: 'visual'; name: string; spec: any }
  | { t: 'list'; title: string; items: string[]; tone: 'risk' | 'next' };

export interface PageModel {
  kind: 'cover' | 'body';
  blocks: PageBlock[];
}

/** One step of the wizard the panel shows while it works. */
export interface Step {
  id: string;
  label: string;
  detail: string;
  status: 'todo' | 'run' | 'done' | 'error' | 'skip';
  /** Milliseconds the step took (0 while it runs). */
  ms: number;
}

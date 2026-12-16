/**
 * extras/voice.ts
 *
 * VoiceInput: dictation for Extras text boxes through the browser's Web Speech API (Chrome, Edge, Safari; the
 * desktop app uses Chromium). Interim words are shown live; each final phrase is handed to the caller, which
 * appends it to the text. Recognition stops by itself after a pause; pressing the button again stops it at once.
 * Browsers without the API report `supported = false` and the page hides the microphone.
 */

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

/** Sentence case and a closing full stop for dictated text ("add tests for the cart" → "Add tests for the cart."). */
export function punctuate(text: string): string {
  const t = text.trim().replace(/\s+([,.!?])/g, '$1');
  if (!t) return t;
  const s = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?…:]$/.test(s) ? s : s + '.';
}

export class VoiceInput {
  /** Dictation language (BCP 47, e.g. "de-DE"); empty uses the browser's language. Set by the Studio voice menu. */
  static lang = '';
  /** Adds sentence case and full stops to dictated text. */
  static punctuate = true;
  /** Called 1.6 s after the last final phrase (Studio: run "Make it clear" on a pause, when that option is on). */
  static onPause: (() => void) | null = null;
  static pauseTimer: ReturnType<typeof setTimeout> | undefined;
  readonly supported: boolean;
  listening = false;
  interim = '';
  error = '';
  private rec: Recognition | null = null;

  constructor(private changed: () => void) {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    this.supported = !!(w.SpeechRecognition || w.webkitSpeechRecognition);
  }

  toggle(onFinal: (text: string) => void): void {
    if (this.listening) return this.stop();
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = VoiceInput.lang || navigator.language || 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { const said = r[0].transcript.trim(); onFinal(VoiceInput.punctuate ? punctuate(said) : said); if (VoiceInput.onPause) { clearTimeout(VoiceInput.pauseTimer); VoiceInput.pauseTimer = setTimeout(() => VoiceInput.onPause && VoiceInput.onPause(), 1600); } }
        else interim += r[0].transcript;
      }
      this.interim = interim;
      this.changed();
    };
    rec.onerror = (e) => {
      this.error = e.error === 'not-allowed' ? 'Microphone access was blocked. Allow it in the browser to dictate.' : e.error === 'no-speech' ? '' : `Dictation stopped (${e.error}).`;
      this.changed();
    };
    rec.onend = () => { this.listening = false; this.interim = ''; this.rec = null; this.changed(); };
    this.rec = rec;
    this.error = '';
    this.listening = true;
    try { rec.start(); } catch { this.listening = false; }
    this.changed();
  }

  stop(): void {
    this.rec?.stop();
  }
}

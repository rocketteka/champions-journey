/**
 * Voice in and out through the browser (Web Speech API) — no paid speech service.
 * Recognition only exists in Chromium-based browsers, so every entry point here
 * degrades to text instead of throwing.
 */

interface SpeechResultAlternative {
  transcript: string;
}
interface SpeechResult {
  0: SpeechResultAlternative;
  length: number;
}
interface SpeechResultList {
  0: SpeechResult;
  length: number;
}
interface SpeechRecognitionEventLike {
  results: SpeechResultList;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface SpeechWindow extends Window {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
}

const LANG = 'ru-RU';
const LISTEN_TIMEOUT_MS = 12_000;

function recognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as SpeechWindow;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function micSupported(): boolean {
  return recognitionCtor() !== null;
}

export function speechSupported(): boolean {
  return typeof window.speechSynthesis !== 'undefined';
}

let active: SpeechRecognitionLike | null = null;

/** Listens for one phrase. Resolves with '' when nothing was recognised. */
export function listenOnce(): Promise<string> {
  const Ctor = recognitionCtor();
  if (!Ctor) return Promise.resolve('');
  stopListening();

  return new Promise((resolve) => {
    const rec = new Ctor();
    active = rec;
    rec.lang = LANG;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    let done = false;
    const finish = (text: string) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (active === rec) active = null;
      resolve(text.trim());
    };
    const timer = window.setTimeout(() => {
      rec.abort();
      finish('');
    }, LISTEN_TIMEOUT_MS);

    rec.onresult = (event) => finish(event.results[0]?.[0]?.transcript ?? '');
    rec.onerror = () => finish('');
    rec.onend = () => finish('');
    try {
      rec.start();
    } catch {
      finish('');
    }
  });
}

export function stopListening(): void {
  try {
    active?.abort();
  } catch {
    /* ignore */
  }
  active = null;
}

/** Reads the answer aloud, preferring a Russian voice when the system has one. */
export function speak(text: string): void {
  if (!speechSupported() || !text) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = LANG;
  utterance.rate = 0.95;
  const voice = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith('ru'));
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}

export function stopSpeaking(): void {
  if (speechSupported()) window.speechSynthesis.cancel();
}

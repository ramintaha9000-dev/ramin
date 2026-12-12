import { Capacitor } from '@capacitor/core';
import { QueueStrategy, TextToSpeech } from '@capacitor-community/text-to-speech';
import { preparePersianSpeechText } from '../utils/persianNumbers';

export type PersianVoiceStatus = 'checking' | 'ready' | 'missing' | 'unsupported';

export interface TtsCheckResult {
  status: PersianVoiceStatus;
  detectedLang: string | null;
  isNativeAndroid: boolean;
  reason?: string;
}

export interface SpeechQueueState {
  status: 'idle' | 'speaking' | 'paused';
  sentences: string[];
  currentIndex: number;
  currentText: string;
}

export interface SpeechSettings {
  rate: number;   // 0.75 | 0.95 | 1.2
  volume: number; // 0.3 .. 1.0
}

function isPersianTag(tag: string | undefined | null): boolean {
  if (!tag) return false;
  const norm = tag.trim().toLowerCase().replace('_', '-');
  return norm === 'fa' || norm.startsWith('fa-');
}

export async function checkPersianTtsSupport(): Promise<TtsCheckResult> {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      const [{ supported }, { languages }, { voices }] = await Promise.all([
        TextToSpeech.isLanguageSupported({ lang: 'fa-IR' }).catch(() => ({ supported: false })),
        TextToSpeech.getSupportedLanguages().catch(() => ({ languages: [] })),
        TextToSpeech.getSupportedVoices().catch(() => ({ voices: [] })),
      ]);

      const matchedLang =
        languages.find((l) => l.toLowerCase().replace('_', '-') === 'fa-ir') ??
        languages.find((l) => isPersianTag(l)) ??
        voices.find((v) => isPersianTag(v.lang))?.lang ??
        (supported ? 'fa-IR' : null);

      if (supported || matchedLang !== null) {
        return {
          status: 'ready',
          detectedLang: matchedLang ?? 'fa-IR',
          isNativeAndroid: true,
        };
      }

      if (languages.length === 0 && voices.length === 0) {
        return {
          status: 'unsupported',
          detectedLang: null,
          isNativeAndroid: true,
          reason: 'موتور تبدیل متن به گفتار روی این گوشی فعال نیست یا هیچ زبانی نصب ندارد.',
        };
      }

      return {
        status: 'missing',
        detectedLang: null,
        isNativeAndroid: true,
        reason: 'صدای فارسی روی موتور گفتار گوشی نصب نیست.',
      };
    } catch {
      return {
        status: 'unsupported',
        detectedLang: null,
        isNativeAndroid: true,
        reason: 'امکان ارتباط با موتور صوتی گوشی وجود ندارد.',
      };
    }
  }

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return {
      status: 'unsupported',
      detectedLang: null,
      isNativeAndroid: false,
      reason: 'مرورگر فعلی از پخش صوتی متن پشتیبانی نمی‌کند.',
    };
  }

  const voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const initial = window.speechSynthesis.getVoices();
    if (initial.length > 0) {
      resolve(initial);
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(window.speechSynthesis.getVoices());
      }
    }, 650);
    window.speechSynthesis.onvoiceschanged = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(window.speechSynthesis.getVoices());
      }
    };
  });

  const faVoice =
    voices.find((v) => v.lang.toLowerCase().replace('_', '-') === 'fa-ir') ??
    voices.find((v) => isPersianTag(v.lang));

  return {
    status: faVoice ? 'ready' : 'missing',
    detectedLang: faVoice?.lang ?? null,
    isNativeAndroid: false,
    reason: faVoice ? undefined : 'صدای فارسی در مرورگر یا سیستم‌عامل نصب نیست.',
  };
}

export async function openAndroidTtsInstallSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return false;
  }
  try {
    await TextToSpeech.openInstall();
    return true;
  } catch {
    return false;
  }
}

export function splitIntoSpeechSentences(text: string): string[] {
  const cleaned = text.replace(/\r/g, '\n').trim();
  if (!cleaned) return [];

  const chunks = cleaned
    .split(/(?<=[.!؟؛\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  return chunks.length > 0 ? chunks : [cleaned];
}

class PersianSpeechController {
  private sessionCounter = 0;
  private state: SpeechQueueState = {
    status: 'idle',
    sentences: [],
    currentIndex: 0,
    currentText: '',
  };
  private settings: SpeechSettings = {
    rate: 0.95,
    volume: 1.0,
  };
  private listeners = new Set<(state: SpeechQueueState) => void>();

  subscribe(listener: (state: SpeechQueueState) => void): () => void {
    this.listeners.add(listener);
    listener({ ...this.state });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = { ...this.state, sentences: [...this.state.sentences] };
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  getSettings(): SpeechSettings {
    return { ...this.settings };
  }

  setSettings(next: Partial<SpeechSettings>): void {
    this.settings = {
      rate: next.rate ?? this.settings.rate,
      volume: next.volume ?? this.settings.volume,
    };
  }

  getState(): SpeechQueueState {
    return { ...this.state, sentences: [...this.state.sentences] };
  }

  private async cancelNativeEngine(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop().catch(() => {});
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  async stop(): Promise<void> {
    this.sessionCounter++;
    await this.cancelNativeEngine();
    this.state = {
      status: 'idle',
      sentences: this.state.sentences,
      currentIndex: 0,
      currentText: '',
    };
    this.emit();
  }

  async pause(): Promise<void> {
    if (this.state.status !== 'speaking') return;
    this.sessionCounter++;
    await this.cancelNativeEngine();
    this.state = {
      ...this.state,
      status: 'paused',
    };
    this.emit();
  }

  async resume(): Promise<{ ok: boolean; missingVoice?: boolean; error?: string }> {
    if (this.state.sentences.length === 0) {
      return { ok: false, error: 'متنی برای ادامه خواندن وجود ندارد.' };
    }
    const startIdx = Math.min(
      Math.max(0, this.state.currentIndex),
      this.state.sentences.length - 1
    );
    return this.playQueue(this.state.sentences, startIdx);
  }

  async repeat(): Promise<{ ok: boolean; missingVoice?: boolean; error?: string }> {
    if (this.state.sentences.length === 0) {
      return { ok: false, error: 'متنی برای تکرار وجود ندارد.' };
    }
    return this.playQueue(this.state.sentences, 0);
  }

  async speakSingle(text: string): Promise<{ ok: boolean; missingVoice?: boolean; error?: string }> {
    const sentences = splitIntoSpeechSentences(text);
    if (sentences.length === 0) {
      return { ok: false, error: 'متن خالی است.' };
    }
    return this.playQueue(sentences, 0);
  }

  async speakSentences(
    sentences: string[],
    startIndex = 0
  ): Promise<{ ok: boolean; missingVoice?: boolean; error?: string }> {
    const clean = sentences.map((s) => s.trim()).filter(Boolean);
    if (clean.length === 0) {
      return { ok: false, error: 'متن خالی است.' };
    }
    return this.playQueue(clean, startIndex);
  }

  private async playQueue(
    sentences: string[],
    startIndex: number
  ): Promise<{ ok: boolean; missingVoice?: boolean; error?: string }> {
    const check = await checkPersianTtsSupport();
    if (check.status !== 'ready') {
      // Never pretend speech worked when Persian TTS is missing or unsupported
      this.sessionCounter++;
      await this.cancelNativeEngine();
      this.state = {
        status: 'idle',
        sentences,
        currentIndex: startIndex,
        currentText: '',
      };
      this.emit();
      return {
        ok: false,
        missingVoice: check.status === 'missing',
        error: check.reason || 'صدای فارسی در دسترس نیست.',
      };
    }

    const sessionId = ++this.sessionCounter;
    await this.cancelNativeEngine();
    if (sessionId !== this.sessionCounter) {
      return { ok: false };
    }

    const targetLang = check.detectedLang || 'fa-IR';

    for (let idx = startIndex; idx < sentences.length; idx++) {
      if (sessionId !== this.sessionCounter) {
        return { ok: false };
      }

      const sentenceRaw = sentences[idx];
      const spokenSentence = preparePersianSpeechText(sentenceRaw);

      this.state = {
        status: 'speaking',
        sentences,
        currentIndex: idx,
        currentText: sentenceRaw,
      };
      this.emit();

      const ok = await this.speakOneUtterance(spokenSentence, targetLang, sessionId);
      if (!ok) {
        if (sessionId === this.sessionCounter) {
          this.state = {
            ...this.state,
            status: 'idle',
            currentText: '',
          };
          this.emit();
        }
        return {
          ok: false,
          error: 'پخش صدا توسط دستگاه متوقف یا مسدود شد.',
        };
      }
    }

    if (sessionId === this.sessionCounter) {
      this.state = {
        status: 'idle',
        sentences,
        currentIndex: 0,
        currentText: '',
      };
      this.emit();
    }

    return { ok: true };
  }

  private async speakOneUtterance(
    text: string,
    lang: string,
    sessionId: number
  ): Promise<boolean> {
    if (sessionId !== this.sessionCounter) return false;

    if (Capacitor.isNativePlatform()) {
      try {
        await TextToSpeech.speak({
          text,
          lang,
          rate: this.settings.rate,
          pitch: 1.0,
          volume: this.settings.volume,
          queueStrategy: QueueStrategy.Flush,
        });
        return sessionId === this.sessionCounter;
      } catch {
        return false;
      }
    }

    // Browser Web Speech API with honest playback verification (never fake success if blocked)
    return new Promise<boolean>((resolve) => {
      try {
        const voices = window.speechSynthesis.getVoices();
        const faVoice =
          voices.find((v) => v.lang.toLowerCase().replace('_', '-') === 'fa-ir') ??
          voices.find((v) => isPersianTag(v.lang));

        if (!faVoice) {
          resolve(false);
          return;
        }

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = faVoice;
        utterance.lang = faVoice.lang;
        utterance.rate = this.settings.rate;
        utterance.volume = this.settings.volume;
        utterance.pitch = 1.0;

        let started = false;
        let finished = false;

        const startWatchdog = window.setTimeout(() => {
          if (!started && !finished) {
            finished = true;
            window.speechSynthesis.cancel();
            resolve(false);
          }
        }, 1200);

        utterance.onstart = () => {
          started = true;
          window.clearTimeout(startWatchdog);
        };

        utterance.onend = () => {
          if (!finished) {
            finished = true;
            window.clearTimeout(startWatchdog);
            resolve(started && sessionId === this.sessionCounter);
          }
        };

        utterance.onerror = () => {
          if (!finished) {
            finished = true;
            window.clearTimeout(startWatchdog);
            resolve(false);
          }
        };

        window.speechSynthesis.speak(utterance);
      } catch {
        resolve(false);
      }
    });
  }
}

export const speechController = new PersianSpeechController();

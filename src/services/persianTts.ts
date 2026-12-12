import { Capacitor } from '@capacitor/core';
import { QueueStrategy, TextToSpeech } from '@capacitor-community/text-to-speech';

export type PersianVoiceStatus = 'checking' | 'ready' | 'missing';

export interface TtsCheckResult {
  status: PersianVoiceStatus;
  detectedLang: string | null;
  isNativeAndroid: boolean;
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

      const isReady = supported || matchedLang !== null;
      return {
        status: isReady ? 'ready' : 'missing',
        detectedLang: matchedLang ?? null,
        isNativeAndroid: true,
      };
    } catch {
      return {
        status: 'missing',
        detectedLang: null,
        isNativeAndroid: true,
      };
    }
  }

  // Web browser check (never fall back to English voice!)
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return {
      status: 'missing',
      detectedLang: null,
      isNativeAndroid: false,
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
    }, 600);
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

export async function stopPersianSpeech(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await TextToSpeech.stop();
    } catch {
      // Ignore stop errors if already idle
    }
    return;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function speakPersianText(
  text: string,
  options?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  }
): Promise<boolean> {
  const check = await checkPersianTtsSupport();
  if (check.status !== 'ready') {
    // CRITICAL RULE: Never speak Persian text with an English or non-Persian voice!
    options?.onError?.();
    return false;
  }

  const targetLang = check.detectedLang || 'fa-IR';

  if (Capacitor.isNativePlatform()) {
    try {
      await TextToSpeech.stop().catch(() => {});
      options?.onStart?.();
      await TextToSpeech.speak({
        text,
        lang: targetLang,
        rate: 0.92,
        pitch: 1.0,
        volume: 1.0,
        queueStrategy: QueueStrategy.Flush,
      });
      options?.onEnd?.();
      return true;
    } catch {
      options?.onError?.();
      return false;
    }
  }

  // Web Speech API (Persian voice verified above)
  return new Promise<boolean>((resolve) => {
    try {
      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices();
      const faVoice =
        voices.find((v) => v.lang.toLowerCase().replace('_', '-') === 'fa-ir') ??
        voices.find((v) => isPersianTag(v.lang));

      if (!faVoice) {
        options?.onError?.();
        resolve(false);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = faVoice;
      utterance.lang = faVoice.lang;
      utterance.rate = 0.95;
      utterance.pitch = 1.0;

      utterance.onstart = () => options?.onStart?.();
      utterance.onend = () => {
        options?.onEnd?.();
        resolve(true);
      };
      utterance.onerror = () => {
        options?.onError?.();
        resolve(false);
      };

      options?.onStart?.();
      window.speechSynthesis.speak(utterance);
    } catch {
      options?.onError?.();
      resolve(false);
    }
  });
}

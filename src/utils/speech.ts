import * as Speech from 'expo-speech';

import { isEmbedded, postToHost } from '../embed/host';

/**
 * Reading text aloud. On a phone and in a browser this is expo-speech; inside the app's web view
 * (the Open School) the host app speaks instead, because Android's web view has no speech engine.
 */
export function speak(text: string, options?: { language?: string; rate?: number }): void {
  if (isEmbedded()) {
    postToHost({ type: 'speak', text, language: options?.language, rate: options?.rate });
    return;
  }
  Speech.speak(text, options);
}

export function stopSpeaking(): Promise<void> {
  if (isEmbedded()) {
    postToHost({ type: 'stopSpeech' });
    return Promise.resolve();
  }
  return Speech.stop();
}

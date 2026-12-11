import { useEffect, useMemo, useReducer, useRef } from 'react';
import { useSettings } from '../../stores/settings';
import { browserSpeechEngine, type SpeechEngine } from './engine';
import { initialReader, readerReducer, type ReaderAction, type ReaderState } from './reader';

let sharedEngine: SpeechEngine | null = null;
export function getSpeechEngine(): SpeechEngine {
  sharedEngine ??= browserSpeechEngine();
  return sharedEngine;
}

export interface ReadAloud {
  state: ReaderState;
  supported: boolean;
  dispatch: (action: ReaderAction) => void;
}

/** Reads `sections` aloud in order with the user's rate and voice. */
export function useReadAloud(sections: string[], engine = getSpeechEngine()): ReadAloud {
  const [state, dispatch] = useReducer(readerReducer, sections.length, initialReader);
  const rate = useSettings((s) => s.speechRate);
  const voiceURI = useSettings((s) => s.voiceURI);
  const sectionsKey = sections.join('\u0000');
  const sectionsRef = useRef(sections);

  useEffect(() => {
    sectionsRef.current = sections;
  });

  useEffect(() => {
    dispatch({ type: 'resize', count: sectionsRef.current.length });
  }, [sectionsKey]);

  // Start speaking whenever the section being played changes (or playback starts).
  const { status, index } = state;
  const playing = status !== 'idle';
  useEffect(() => {
    if (!playing || index === null) return;
    const text = sectionsRef.current[index];
    if (text === undefined) return;
    engine.speak(text, {
      rate,
      voiceURI,
      onEnd: () => {
        dispatch({ type: 'ended' });
      },
      onError: (message) => {
        dispatch({ type: 'error', message });
      },
    });
  }, [engine, playing, index, rate, voiceURI]);

  useEffect(() => {
    if (status === 'paused') engine.pause();
    if (status === 'playing') engine.resume();
    if (status === 'idle') engine.cancel();
  }, [engine, status]);

  useEffect(
    () => () => {
      engine.cancel();
    },
    [engine],
  );

  return useMemo(() => ({ state, supported: engine.supported, dispatch }), [state, engine]);
}

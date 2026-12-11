import { useMemo } from 'react';
import { useConnectivity } from '../../stores/network';
import { useProfile } from '../../stores/settings';
import {
  decideSupports,
  forContext,
  isOn,
  lessonViewFor,
  type AloInput,
  type Context,
  type Support,
  type SupportId,
} from '.';

/** What this device can do, read once per render from browser features. */
export function deviceCapabilities(win: Window = window): AloInput['device'] {
  return {
    speechSynthesis: 'speechSynthesis' in win,
    speechRecognition: 'SpeechRecognition' in win || 'webkitSpeechRecognition' in win,
    reducedMotion: win.matchMedia('(prefers-reduced-motion: reduce)').matches,
    narrowScreen: win.innerWidth < 480,
  };
}

export interface Supports {
  all: Support[];
  inContext: Support[];
  on: (id: SupportId) => boolean;
  lessonView: ReturnType<typeof lessonViewFor>;
}

/** ALO's decisions for the current learner, network and device. */
export function useSupports(context: Context, mastery: AloInput['mastery'] = null): Supports {
  const pathways = useProfile((s) => s.pathways);
  const overrides = useProfile((s) => s.overrides);
  const { internet, server } = useConnectivity();
  const device = deviceCapabilities();
  const deviceKey = JSON.stringify(device);
  const masteryKey = JSON.stringify(mastery);

  return useMemo(() => {
    const all = decideSupports({
      pathways,
      mastery,
      connectivity: { internet, server },
      device,
      overrides,
    });
    return {
      all,
      inContext: forContext(all, context),
      on: (id: SupportId) => isOn(all, id),
      lessonView: lessonViewFor(all),
    };
    // device and mastery are compared by value through their keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathways, overrides, internet, server, deviceKey, masteryKey, context]);
}

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** The demo network switch. It simulates conditions inside the app; real loss still applies. */
export type DemoNetwork = 'online' | 'lan' | 'offline';

export interface NetworkState {
  demo: DemoNetwork;
  /** navigator.onLine: false means this device has no network at all. */
  browserOnline: boolean;
  /** Whether the last request to the school server got an answer. */
  serverReachable: boolean;
}

export interface Connectivity {
  level: DemoNetwork;
  /** The school server can be used (on the LAN). */
  server: boolean;
  /** Internet services can be used. */
  internet: boolean;
}

/** The worse of the demo switch and what the device actually sees. */
export function connectivity({ demo, browserOnline, serverReachable }: NetworkState): Connectivity {
  const server = demo !== 'offline' && browserOnline && serverReachable;
  const internet = server && demo === 'online';
  return { level: internet ? 'online' : server ? 'lan' : 'offline', server, internet };
}

interface NetworkStore extends NetworkState {
  setDemo: (demo: DemoNetwork) => void;
  setBrowserOnline: (online: boolean) => void;
  setServerReachable: (reachable: boolean) => void;
}

export const useNetwork = create<NetworkStore>()(
  persist(
    (set) => ({
      demo: 'online',
      browserOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
      serverReachable: true,
      setDemo: (demo) => {
        set({ demo });
      },
      setBrowserOnline: (browserOnline) => {
        set({ browserOnline });
      },
      setServerReachable: (serverReachable) => {
        set((s) => (s.serverReachable === serverReachable ? s : { serverReachable }));
      },
    }),
    // Only the switch persists; the real conditions are re-measured on every load.
    { name: 'saha.network', version: 1, partialize: ({ demo }) => ({ demo }) },
  ),
);

export function useConnectivity(): Connectivity {
  const demo = useNetwork((s) => s.demo);
  const browserOnline = useNetwork((s) => s.browserOnline);
  const serverReachable = useNetwork((s) => s.serverReachable);
  return connectivity({ demo, browserOnline, serverReachable });
}

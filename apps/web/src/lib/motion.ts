/**
 * True when motion should be avoided: the system asks for reduced motion, or ALO's "No motion"
 * support is on (the shell mirrors it to <html data-motion="reduced">).
 */
export function reducedMotion(): boolean {
  return (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.dataset.motion === 'reduced'
  );
}

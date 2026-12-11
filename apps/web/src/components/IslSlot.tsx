/** Space for pre-recorded Indian Sign Language clips. SAHA never generates sign language. */
export function IslSlot() {
  return (
    <section className="isl" aria-label="Indian Sign Language clip">
      <p className="isl__title">ISL clip</p>
      <p className="field__hint">
        No ISL clip has been recorded for this lesson. Schools can add pre-recorded clips; SAHA does
        not generate sign language.
      </p>
    </section>
  );
}

## Information architecture (student-first)
- Default role = Student. Two top-level sections: Classroom (live, during class) and Self-Learning (chapters, after class).
- Five pathways, labelled by need with the disability named underneath:
  - Non-visual (blind)
  - Low vision
  - Deaf & hard of hearing
  - Reading (dyslexia)
  - Focus & sensory (ADHD, autism)
- Chosen at first visit (combinable, changeable anytime, never a diagnosis); stored in the LearnerProfile.
- A pathway is a mode applied to BOTH sections, plus a hub page per pathway (/pathways/:id) listing its tools in Classroom and Self-Learning.
- ALO (pure rules) turns pathways + mastery + connectivity into enabled supports, with reasons shown in "Why this is on".
- Teacher area is secondary: upload chapter, start class (QR + joined devices).
## Motion
- Library: `motion` (motion.dev) for React + the View Transitions API for page changes.
- Tokens: durations 120 / 200 / 320 / 480 ms; ease-out for enter, ease-in for exit; one spring (stiffness 380, damping 30).
- Global setting Motion: Full / Reduced / Off. Off when prefers-reduced-motion or the Focus & sensory pathway is on (the student can override).
- Reduced = fades only; Off = instant. No flashing, no shimmer, no confetti, nothing looping faster than 2 s.

## Servers
- Student server (:8000, open on the LAN): student app + read/join/quiz-attempt APIs only.
- Teacher server (:8001): separate teacher console app + write APIs (upload, sessions, diagram verification, class insights). PIN login set on first run (argon2 hash, httpOnly session cookie, CSRF token, rate-limited login).
- Both use the same SQLite database in WAL mode via a shared volume; teacher endpoints don't exist on the student server.
import type { Chunk, TutorPack } from '@saha/shared';
import answerFile from '../../../../fixtures/tutor/electric-circuits.json';

/** The sample PDF's text as the server chunks it (one paragraph per chunk here). */
const PAGES: string[][] = [
  [
    'Electric circuits Electricity powers the lights, fans and pumps we use every day. In this chapter we look at what an electric current is and what it needs in order to flow.',
    'An electric current is a flow of electric charge. In metal wires the charge is carried by electrons. Current is measured in amperes (A) with an ammeter, which is always connected in series with the part of the circuit being measured.',
    'Charge flows only when there is a closed, unbroken path from one terminal of the cell to the other. This path is called an electric circuit. A switch opens or closes the path. When the switch is open, no current flows anywhere in a series circuit.',
  ],
  [
    'Potential difference and resistance A cell pushes charge around a circuit. The size of this push between two points is the potential difference, measured in volts (V) with a voltmeter. A voltmeter is connected in parallel across the component.',
    'Every component opposes the flow of current to some extent. This opposition is its resistance, measured in ohms. A long, thin wire has more resistance than a short, thick wire of the same metal.',
    "Ohm's law states that, at a constant temperature, the current through a conductor is proportional to the potential difference across it: V = IR. If R stays the same and V doubles, the current I doubles.",
  ],
  [
    'Series and parallel circuits In a series circuit the components are joined end to end, so the same current flows through each one. The total resistance is the sum of the individual resistances: R = R1 + R2 + R3.',
    'In a parallel circuit each component has its own branch across the same potential difference. The total resistance is less than the smallest branch resistance, and if one branch is broken the others keep working. Homes are wired in parallel for this reason.',
    'Questions: 1. A 6 V cell is connected to a 3 ohm resistor. What current flows? 2. Two 4 ohm resistors are joined in series. What is their total resistance?',
  ],
];

export const sampleChunks: Chunk[] = PAGES.flatMap((paragraphs, p) =>
  paragraphs.map((text, i) => ({
    id: (p + 1) * 100 + i,
    source: 'pdf' as const,
    page: p + 1,
    text,
  })),
);

export const samplePack: TutorPack = {
  provider: { kind: 'tutor', name: 'Cached answers', simulated: true },
  answers: answerFile.answers,
};

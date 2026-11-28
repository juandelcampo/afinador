// Los patrones de rasgueo y de arpegio: los de Escuchar en el Afinador y los de la vuelta (Armonía y
// Escalas). Cada paso es una corchea.

export type PlayStyle = 'arp' | 'strum';

export interface ArpPattern {
  id: string;
  name: string;
  /** Cuerdas por paso, numeradas como en la guitarra (6 grave, 1 aguda). */
  steps: number[][];
}

export interface StrumPattern {
  id: string;
  name: string;
  /** Segundos entre cuerda y cuerda de un mismo rasguido. */
  spread: number;
  steps: Array<'down' | 'up' | null>;
}

export const ARP_PATTERNS: ArpPattern[] = [
  { id: 'up', name: 'Ascendente', steps: [[6], [5], [4], [3], [2], [1]] },
  { id: 'updown', name: 'Sube y baja', steps: [[6], [5], [4], [3], [2], [1], [2], [3], [4], [5]] },
  { id: 'travis', name: 'Pulgar alternado', steps: [[6], [2], [4], [3], [5], [2], [4], [3]] },
  { id: 'pinch', name: 'Bajo y agudas', steps: [[6, 1], [3], [2], [3], [5, 1], [3], [2], [3]] },
];

export const STRUM_PATTERNS: StrumPattern[] = [
  { id: 'single', name: 'Una bajada', spread: 0.03, steps: ['down', null, null, null] },
  {
    id: 'slow',
    name: 'Bajada lenta',
    spread: 0.11,
    steps: ['down', null, null, null, null, null, null, null],
  },
  { id: 'folk', name: 'Folk', spread: 0.02, steps: ['down', null, 'down', 'up', null, 'up', 'down', 'up'] },
  { id: 'waltz', name: 'Vals', spread: 0.024, steps: ['down', null, 'down', 'up', 'down', 'up'] },
];

/** Lo guardado puede nombrar un patrón que ya no existe: entonces vale el primero. */
export function knownPattern(style: PlayStyle, id: string) {
  const list = style === 'arp' ? ARP_PATTERNS : STRUM_PATTERNS;
  return list.some((item) => item.id === id) ? id : list[0]!.id;
}

// La vuelta: los de Escuchar y dos más que son solo suyos, un rasguido por pulso y uno solo por acorde.

/** Un patrón de la vuelta. Los patrones se cuentan desde que entra cada acorde. */
export type VueltaPattern =
  | (StrumPattern & { style: 'strum'; /** Suena una vez, al entrar el acorde. */ once?: boolean })
  | (ArpPattern & { style: 'arp' });

export const VUELTA_PATTERNS: VueltaPattern[] = [
  { style: 'strum', id: 'pulso', name: 'Por pulso', spread: 0.022, steps: ['down', null] },
  { style: 'strum', id: 'acorde', name: 'Un golpe', spread: 0.03, steps: ['down'], once: true },
  ...STRUM_PATTERNS.map((pattern) => ({ ...pattern, style: 'strum' as const })),
  ...ARP_PATTERNS.map((pattern) => ({ ...pattern, style: 'arp' as const })),
];

export type Feel = string;
export const DEFAULT_FEEL: Feel = 'pulso';

export const vueltaPattern = (id: Feel): VueltaPattern =>
  VUELTA_PATTERNS.find((pattern) => pattern.id === id) ?? VUELTA_PATTERNS[0]!;

/** Lo que suena en una corchea: cada cuerda con su nota, cuándo entra (en cuerdas de rasguido) y su fuerza. */
export interface Hit {
  stringIndex: number;
  midi: number;
  /** Segundos desde la corchea: en un rasguido, las cuerdas entran de a una. */
  delay: number;
  velocity: number;
}

/**
 * La corchea `count` de un acorde (0 es la que entra). Al entrar va más fuerte; en el rasgueo, la subida
 * más suave que la bajada. Las cuerdas van de la grave (0) a la aguda (5); `null` es una cuerda que no suena.
 */
export function hitsAt(voicing: readonly (number | null)[], pattern: VueltaPattern, count: number): Hit[] {
  const sounding = voicing.flatMap((midi, stringIndex) => (midi === null ? [] : [{ midi, stringIndex }]));
  if (!sounding.length) return [];
  if (pattern.style === 'strum') {
    if (pattern.once && count > 0) return [];
    const direction = pattern.steps[count % pattern.steps.length];
    if (!direction) return [];
    const order = direction === 'up' ? [...sounding].reverse() : sounding;
    const velocity = count === 0 ? 0.9 : direction === 'up' ? 0.5 : 0.65;
    return order.map((note, position) => ({ ...note, delay: position * pattern.spread, velocity }));
  }
  const strings = pattern.steps[count % pattern.steps.length]!;
  const velocity = count === 0 ? 0.9 : 0.6;
  const picked = new Set(strings.map((string) => vueltaString(sounding, string)));
  return [...picked].map((note) => ({ ...note, delay: 0, velocity }));
}

/**
 * Qué cuerda de la figura toca un paso de arpegio, que nombra las seis cuerdas. El pulgar (6, 5 y 4) arranca
 * en el bajo de la figura y no pasa de la cuarta: en un Do que no usa la sexta, el 6 es la quinta y el 5 la
 * cuarta, como se toca. Los dedos (3, 2 y 1) se cuentan desde la cuerda más aguda que suena.
 */
function vueltaString<T extends { stringIndex: number }>(sounding: T[], string: number): T {
  const low = sounding[0]!.stringIndex;
  if (string >= 4) {
    const target = Math.min(low + (6 - string), Math.max(low, 2));
    return sounding.find((note) => note.stringIndex >= target) ?? sounding[sounding.length - 1]!;
  }
  return sounding[Math.max(0, sounding.length - string)]!;
}

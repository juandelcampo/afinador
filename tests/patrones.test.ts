import { describe, expect, it } from 'vitest';
import { hitsAt, vueltaPattern } from '~/core/patrones';

// Do abierto (×32010) y Re (××0232): de la grave a la aguda, null es una cuerda que no suena.
const DO = [null, 48, 52, 55, 60, 64];
const RE = [null, null, 50, 57, 62, 66];
const cuerdas = (voicing: (number | null)[], feel: string, count: number) =>
  hitsAt(voicing, vueltaPattern(feel), count).map((hit) => hit.stringIndex);

describe('los patrones de la vuelta', () => {
  it('por pulso rasguea en cada negra, de la grave a la aguda, y más fuerte al entrar el acorde', () => {
    expect(cuerdas(DO, 'pulso', 0)).toEqual([1, 2, 3, 4, 5]);
    expect(cuerdas(DO, 'pulso', 1)).toEqual([]);
    expect(hitsAt(DO, vueltaPattern('pulso'), 0)[0]!.velocity).toBeGreaterThan(
      hitsAt(DO, vueltaPattern('pulso'), 2)[0]!.velocity,
    );
  });

  it('un golpe suena solo al entrar el acorde', () => {
    expect(cuerdas(DO, 'acorde', 0)).toHaveLength(5);
    expect(cuerdas(DO, 'acorde', 2)).toEqual([]);
  });

  it('en el folk la subida va de la aguda a la grave', () => {
    expect(cuerdas(DO, 'folk', 3)).toEqual([5, 4, 3, 2, 1]);
    expect(cuerdas(DO, 'folk', 4)).toEqual([]);
  });

  it('el pulgar arranca en el bajo de la figura y alterna como se toca', () => {
    // Pulgar alternado: 6 2 4 3 5 2 4 3. En Do el bajo es la quinta y alterna con la cuarta.
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((count) => cuerdas(DO, 'travis', count)[0])).toEqual([
      1, 4, 2, 3, 2, 4, 2, 3,
    ]);
    // En Re el pulgar se queda en la cuarta.
    expect(cuerdas(RE, 'travis', 0)).toEqual([2]);
    expect(cuerdas(RE, 'travis', 4)).toEqual([2]);
  });

  it('con la figura entera, el arpegio toca las cuerdas que dice', () => {
    const MI = [40, 47, 52, 56, 59, 64];
    expect([0, 1, 2, 3, 4, 5].map((count) => cuerdas(MI, 'up', count)[0])).toEqual([0, 1, 2, 3, 4, 5]);
    expect(cuerdas(MI, 'pinch', 0)).toEqual([0, 5]);
  });

  it('un patrón que no existe vale como por pulso', () => {
    expect(vueltaPattern('arpegio').id).toBe('pulso');
  });
});

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams, type MetaFunction } from 'react-router';
import { drone } from '~/audio/drone';
import { getAudio } from '~/audio/engine';
import { pluckString, stopInstrument } from '~/audio/instrument';
import { DEFAULT_DRONE, droneVoices } from '~/core/drone';
import { chordClasses, chordName, chordToken, findScale, pitchName, type Chord } from '~/core/harmony';
import { romanChord } from '~/core/progressions';
import { readVuelta, voicingOf, fingerOf, vueltaSteps } from '~/core/vuelta';
import { VUELTA_GROUPS, VUELTAS } from '~/data/vueltas';
import { fondoFromParam, fondoToParam } from '~/shared/RitmoDeFondo';
import { useAcompanamiento } from '~/shared/useAcompanamiento';
import { DEFAULT_FEEL, type Feel } from '~/core/patrones';
import { noteToMidi } from '~/core/notes';
import {
  ALL_SCALES,
  colorNotes,
  degreeName,
  FAMILY_NAMES,
  findScaleInfo,
  homeKey,
  octaveOf,
  positionsOf,
  REFERENCE_STEPS,
  spellScaleNote,
  tonicToTonic,
  type ScaleFamily,
  type ScaleNote,
} from '~/core/scales';
import { TUNINGS } from '~/data/tunings';
import { Diapason } from '~/shared/Diapason';
import { useSettings } from '~/shared/settings';
import { FretLabelsToggle } from '~/shared/FretLabels';
import { TuneLink, TuningField } from '~/shared/TuningField';
import { Icon } from '~/shared/ui/Icon';
import { Picker } from '~/shared/ui/Picker';
import { Sheet } from '~/shared/ui/Sheet';
import { Browse, Button, Field, PageTitle, Setup, Slab, SplitButton, Toggle } from '~/shared/ui/ui';
import ui from '~/shared/ui/ui.module.css';
import { useHydrated } from '~/shared/useHydrated';
import { DronePanel } from './DronePanel';
import { VueltaPanel } from './VueltaPanel';
import styles from './escalas.module.css';

export const meta: MetaFunction = () => [
  { title: 'Escalas en el mástil de la guitarra · Afinador' },
  {
    name: 'description',
    content:
      'Dónde cae cada nota de una escala en tu afinación: mayores, menores, modos, pentatónicas, blues, exóticas, de jazz y simétricas, con un drone para tocar encima.',
  },
];

const DEFAULT_TUNING = 'estandar';
const EMPTY = new URLSearchParams();
/** Las familias en el desplegable de la escala, como los grupos del de la afinación. */
const FAMILIES: ScaleFamily[] = ['tonal', 'modo', 'pentatonica', 'exotica', 'jazz', 'simetrica'];
/** Segundos entre nota y nota al escuchar la escala. */
const NOTE_GAP = 0.3;
const REFERENCE_NAME = { mayor: 'la mayor', natural: 'la menor natural' } as const;

const mod12 = (value: number) => ((value % 12) + 12) % 12;

export default function EscalasRoute() {
  const hydrated = useHydrated();
  const [searchParams, setSearchParams] = useSearchParams();
  // La página estática no conoce la URL: hasta hidratar vale lo de siempre.
  const params = hydrated ? searchParams : EMPTY;
  const notation = useSettings((s) => s.notation);
  const a4 = useSettings((s) => s.a4);
  const droneSound = useSettings((s) => s.drone);
  const setSettings = useSettings((s) => s.set);

  // Los mismos parámetros que Armonía: el link de una abre la otra en la misma tonalidad.
  const tuning =
    TUNINGS.find((item) => item.id === params.get('afinacion')) ??
    TUNINGS.find((item) => item.id === DEFAULT_TUNING)!;
  const home = homeKey(tuning.notes);
  const scale = findScaleInfo(params.get('escala')) ?? findScaleInfo(home.scale)!;
  const tonicParam = Number(params.get('tono'));
  const tonic =
    params.has('tono') && Number.isInteger(tonicParam) && tonicParam >= 0 && tonicParam < 12
      ? tonicParam
      : home.tonic;

  const open = useMemo(() => tuning.notes.map(noteToMidi), [tuning.notes]);
  const positions = useMemo(() => positionsOf(open, tonic, scale.steps), [open, tonic, scale.steps]);
  const color = colorNotes(scale);

  /** Qué caja se ve: -1 es todo el mástil. Vuelve a todo el mástil si cambia la escala o la afinación. */
  const viewKey = `${tuning.id}|${tonic}|${scale.id}`;
  const [view, setView] = useState({ key: viewKey, position: -1 });
  const positionIndex = view.key === viewKey ? Math.min(view.position, positions.length - 1) : -1;
  const position = positionIndex >= 0 ? positions[positionIndex]! : null;
  const labels = useSettings((s) => s.fretLabels);
  const [droneOn, setDroneOn] = useState(false);
  /** El modal del fondo: el drone o la vuelta. */
  const [droneSheet, setDroneSheet] = useState(false);
  const [feel, setFeel] = useState<Feel>(DEFAULT_FEEL);
  /** La nota que está sonando en el recorrido, para iluminarla. */
  const [lit, setLit] = useState<ScaleNote | null>(null);
  const [litStep, setLitStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const stopRun = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setLit(null);
    setLitStep(null);
    setPlaying(false);
  };
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  // La tónica grave y lo que se le apila (sin elegir nada, la quinta si la escala la tiene): suena hasta
  // que se apaga o te vas.
  const droneNotes = droneVoices(tonic, droneSound.stack, scale.steps);
  const droneKey = droneNotes.join();
  useEffect(() => {
    if (!droneOn) {
      drone.stop();
      return;
    }
    drone.play(droneKey.split(',').map(Number), a4, droneSound);
  }, [droneOn, droneKey, a4, droneSound]);
  useEffect(() => () => drone.stop(), []);

  // Dos toques seguidos no esperan a que la URL se actualice: cada cambio parte del último pedido.
  const pending = useRef<string | null>(null);
  useEffect(() => {
    if (pending.current === searchParams.toString()) pending.current = null;
  }, [searchParams]);
  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(pending.current ?? searchParams);
    for (const [param, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(param);
      else next.set(param, value);
    }
    pending.current = next.toString();
    stopRun();
    setSearchParams(next, { replace: true, preventScrollReset: true });
  };

  const name = (pc: number) => pitchName(spellScaleNote(pc, tonic, scale), notation).replace(/b$/, '♭');

  // El fondo puede ser una vuelta en vez del drone: la misma de Armonía (`v=`), con su ritmo (`ritmo=`).
  const vueltaParam = params.get('v') ?? '';
  const vuelta = useMemo(() => readVuelta(vueltaParam), [vueltaParam]);
  const ritmoParam = params.get('ritmo');
  const ritmo = useMemo(() => fondoFromParam(ritmoParam), [ritmoParam]);
  const conVuelta = params.get('fondo') === 'vuelta' && vuelta.length > 0;
  const acomp = useAcompanamiento({
    steps: vueltaSteps(tuning.notes, vuelta),
    a4,
    feel,
    fondo: ritmo,
    writeFondo: (config) => update({ ritmo: config && fondoToParam(config) }),
  });
  /** Los acordes se nombran como en Armonía: en la mayor o la menor que tiene más cerca esta escala. */
  const mode = color.reference === 'natural' ? 'menor' : 'mayor';
  const chordKey = {
    tonic,
    scale: findScale(scale.id) ?? findScale(mode === 'menor' ? 'natural' : 'mayor')!,
  };
  const chordLabel = (chord: Chord) => chordName(chord, chordKey, notation);
  /** Unas vueltas de siempre en esta tónica: las primeras del grupo de su modo. */
  const startGroup = VUELTA_GROUPS.find((group) => group.mode === mode)!;
  const starters = VUELTAS.filter((item) => item.group === startGroup.id)
    .slice(0, 4)
    .map((item) => {
      const chords = item.degrees.map((token) => romanChord(token, tonic, mode));
      return { id: item.id, chords, names: chords.map(chordLabel) };
    });
  /** El acorde que suena: sus notas quedan fuertes en el diapasón, las demás se apagan un poco. */
  const sounding = conVuelta && acomp.running && acomp.current !== null ? vuelta[acomp.current] : null;
  const chordPcs = sounding ? new Set(chordClasses(sounding)) : null;
  const quiet = (step: number) => chordPcs !== null && !chordPcs.has(mod12(tonic + step));

  const setFondoKind = (kind: 'drone' | 'vuelta') => {
    if (kind === 'vuelta') {
      setDroneOn(false);
      // Sin vuelta, arranca con la primera de las de siempre.
      update({
        fondo: 'vuelta',
        ...(vuelta.length ? {} : { v: starters[0]!.chords.map(chordToken).join('_') }),
      });
    } else {
      acomp.stop();
      update({ fondo: null });
    }
  };
  const toggleFondo = () => {
    if (!conVuelta) return setDroneOn((on) => !on);
    if (acomp.running) return acomp.stop();
    setDroneOn(false);
    acomp.play();
  };
  const stepAt = (stringIndex: number, fret: number) => mod12(open[stringIndex]! + fret - tonic);
  const inScale = (stringIndex: number, fret: number) => scale.steps.includes(stepAt(stringIndex, fret));

  /** La tónica en el registro del medio de la guitarra, para escuchar la escala sin mástil. */
  const middle = 52 + mod12(tonic - 4);
  const pluck = (midi: number, index: number) => pluckString(index % 6, midi, { a4 });

  /** Programa notas una detrás de otra y va iluminando cada una. */
  const schedule = (notes: Array<{ midi: number; stringIndex: number; on?: ScaleNote }>) => {
    stopRun();
    // Con la vuelta sonando de fondo, la escala suena encima: no se corta la guitarra.
    if (!acomp.running) stopInstrument();
    const { ctx } = getAudio();
    const start = ctx.currentTime + 0.05;
    setPlaying(true);
    notes.forEach((note, index) => {
      pluckString(note.stringIndex, note.midi, { a4, when: start + index * NOTE_GAP });
      timers.current.push(
        setTimeout(
          () => {
            setLit(note.on ?? null);
            setLitStep(mod12(note.midi - tonic));
          },
          (0.05 + index * NOTE_GAP) * 1000,
        ),
      );
    });
    timers.current.push(setTimeout(stopRun, (0.05 + notes.length * NOTE_GAP + 0.4) * 1000));
  };

  /** La caja elegida (o la primera), de tónica a tónica, subiendo y bajando. */
  const playRun = () => {
    if (playing) {
      stopRun();
      if (!acomp.running) stopInstrument();
      return;
    }
    const box = position ?? positions[0];
    if (!box) return;
    const up = tonicToTonic(box.run, tonic);
    const path = [...up, ...up.slice(0, -1).reverse()];
    schedule(path.map((note) => ({ midi: note.midi, stringIndex: note.stringIndex, on: note })));
  };

  /** Primero la de siempre y después esta: así se oye qué cambia. */
  const compare = () => {
    if (!color.reference) return;
    const before = octaveOf(middle, REFERENCE_STEPS[color.reference]);
    const after = octaveOf(middle, scale.steps);
    schedule([...before, ...after].map((midi, index) => ({ midi, stringIndex: index % 6 })));
  };

  const step = (delta: number) => {
    stopRun();
    // -1 (todo el mástil) entra en la vuelta: después de la última caja viene el mástil entero.
    const total = positions.length + 1;
    const next = ((positionIndex + 1 + delta + total) % total) - 1;
    setView({ key: viewKey, position: next });
  };

  const armoniaLink = `/armonia?${new URLSearchParams({
    ...(tuning.id === DEFAULT_TUNING ? {} : { afinacion: tuning.id }),
    tono: String(tonic),
    escala: scale.id,
    ...(vuelta.length ? { v: vueltaParam } : {}),
    ...(ritmoParam ? { ritmo: ritmoParam } : {}),
  })}`;

  /** La tónica como se escribe en esta escala: C#, Db. */
  const tonicName = (pc: number) => pitchName(spellScaleNote(pc, pc, scale), notation).replace(/b$/, '♭');

  return (
    <div className={`${styles.page} ${ui.frame}`}>
      <Slab>
        <PageTitle eyebrow="Todas las notas en el mástil" title="Escalas" toolName>
          <p>Elegí una escala y mirá dónde cae cada nota en tu afinación. Prendé el drone y tocá encima.</p>
        </PageTitle>
        <Setup summary={`${tuning.name} · ${scale.name}`}>
          <TuningField
            tuning={tuning}
            // La tónica vuelve a la que mejor cae sobre las cuerdas al aire de la nueva afinación.
            onChange={(id) => update({ afinacion: id === DEFAULT_TUNING ? null : id, tono: null })}
          />
          <Picker
            id="escala"
            label="Escala"
            value={scale.id}
            groups={FAMILIES.map((family) => ({
              id: family,
              name: FAMILY_NAMES[family],
              options: ALL_SCALES.filter((item) => item.family === family).map((item) => ({
                value: item.id,
                label: item.name,
                detail: item.character,
              })),
            }))}
            onChange={(value) => update({ escala: value })}
          />
          <TuneLink tuning={tuning} />
          <Link className={ui.bridge} to={armoniaLink}>
            Sus acordes en Armonía <Icon name="right" />
          </Link>
        </Setup>
      </Slab>

      <Slab>
        {/* Lo que elige la escala ocupa lo mismo que el acorde en Inversiones: el diapasón queda en el
            mismo lugar en las tres. */}
        <div className={styles.lead}>
          <div className={styles.roots} role="group" aria-label="Tónica">
            {Array.from({ length: 12 }, (_, pc) => (
              <button
                key={pc}
                type="button"
                aria-pressed={pc === tonic}
                onClick={() => update({ tono: String(pc) })}
              >
                {tonicName(pc)}
              </button>
            ))}
          </div>
          <div className={styles.notes} role="group" aria-label="Notas de la escala">
            {scale.steps.map((item, index) => (
              <button
                key={item}
                type="button"
                data-tonic={item === 0 || undefined}
                data-color={color.steps.includes(item) || undefined}
                data-lit={litStep === item || undefined}
                data-quiet={quiet(item) || undefined}
                aria-label={`Escuchar ${name(tonic + item)}, ${degreeName(item, scale.steps)}`}
                onClick={() => pluck(middle + item, index)}
              >
                <strong>{name(tonic + item)}</strong>
                <small>{degreeName(item, scale.steps)}</small>
              </button>
            ))}
          </div>
        </div>

        <Diapason
          notes={tuning.notes}
          voicing={null}
          notation={notation}
          listen
          focus={position?.from ?? 0}
          toneAt={(stringIndex, fret) => {
            const item = stepAt(stringIndex, fret);
            return labels === 'grados' ? degreeName(item, scale.steps) : name(tonic + item);
          }}
          canPlace={inScale}
          mark={(stringIndex, fret) => {
            const item = stepAt(stringIndex, fret);
            return {
              tonic: item === 0,
              color: color.steps.includes(item),
              dim: position !== null && (fret < position.from || fret > position.to),
              lit: lit?.stringIndex === stringIndex && lit.fret === fret,
              quiet: quiet(item),
            };
          }}
          onToggle={(stringIndex, fret) => pluckString(stringIndex, open[stringIndex]! + fret, { a4 })}
        />

        {/* Las posiciones y lo que suena en una sola fila: así entra todo sin bajar. */}
        <div className={styles.play}>
          <Browse
            className={styles.browse}
            countTestId="position-counter"
            count={position ? `Posición ${positionIndex + 1} de ${positions.length}` : 'Todo el mástil'}
            main={
              position
                ? position.from === 0
                  ? `Del aire al ${position.to}`
                  : `Trastes ${position.from} al ${position.to}`
                : `${positions.length} posiciones`
            }
            currentLabel={
              position
                ? `Escuchar la posición ${positionIndex + 1}, trastes ${position.from} a ${position.to}`
                : 'Escuchar la escala en la primera posición'
            }
            prevLabel="Posición anterior, más cerca de la cejuela"
            nextLabel="Posición siguiente, más arriba en el mástil"
            disabled={positions.length === 0}
            onStep={step}
            onCurrent={playRun}
          />
          <Button variant="primary" on={playing} onClick={playRun}>
            {playing ? '■ Parar' : '▶ Escuchar'}
          </Button>
          <SplitButton
            className={styles.droneButton}
            on={conVuelta ? acomp.running : droneOn}
            playLabel={
              conVuelta
                ? acomp.running
                  ? 'Parar la vuelta'
                  : 'Tocar la vuelta'
                : droneOn
                  ? `Apagar el drone en ${name(tonic)}`
                  : `Prender el drone en ${name(tonic)}`
            }
            onPlay={toggleFondo}
            openLabel={conVuelta ? 'Elegir la vuelta y cómo suena' : 'Elegir cómo suena el drone'}
            onOpen={() => setDroneSheet(true)}
          >
            {conVuelta ? (
              // Los acordes de la vuelta, con el que suena subrayado: el texto no cambia de largo.
              <span className={styles.vueltaNames}>
                {vuelta.map((chord, index) => (
                  <Fragment key={index}>
                    {index > 0 && ' · '}
                    <span data-now={(acomp.running && acomp.current === index) || undefined}>
                      {chordLabel(chord)}
                    </span>
                  </Fragment>
                ))}
              </span>
            ) : (
              <>Drone en {name(tonic)}</>
            )}
          </SplitButton>
          <FretLabelsToggle degrees="1 ♭3 5" />
        </div>

        <p className={styles.why}>
          <strong>
            {name(tonic)} {scale.name.toLowerCase()}
            {scale.alias && ` (${scale.alias.toLowerCase()})`}.
          </strong>{' '}
          {scale.character}{' '}
          {color.reference === null
            ? 'Sin tercera: no es mayor ni menor.'
            : color.steps.length === 0
              ? `No tiene notas de afuera de ${REFERENCE_NAME[color.reference]}.`
              : `Con ★ y aro blanco, lo que la distingue de ${REFERENCE_NAME[color.reference]}.`}
          {color.reference && color.steps.length > 0 && (
            <>
              {' '}
              <button type="button" className={styles.compare} onClick={compare}>
                ▶ Comparar
              </button>
            </>
          )}
        </p>
      </Slab>

      <Sheet
        open={droneSheet}
        title="Fondo"
        onClose={() => setDroneSheet(false)}
        testId="drone"
        fixed
        tools={
          !conVuelta && (
            <Button
              variant="mini"
              ariaLabel="Volver al sonido de siempre"
              title="Volver al sonido de siempre"
              onClick={() => setSettings({ drone: { ...DEFAULT_DRONE } })}
            >
              <Icon name="reset" />
            </Button>
          )
        }
      >
        <Field label="Qué suena de fondo" as="div" className={styles.fondoKind}>
          <Toggle
            label="Fondo"
            value={conVuelta ? 'vuelta' : 'drone'}
            options={[
              { value: 'drone', label: `Drone en ${name(tonic)}` },
              { value: 'vuelta', label: 'Una vuelta' },
            ]}
            onChange={setFondoKind}
          />
        </Field>
        {conVuelta ? (
          <VueltaPanel
            chords={vuelta.map(chordLabel)}
            current={acomp.running ? acomp.current : null}
            onListen={(index) =>
              acomp.strum(voicingOf(tuning.notes, vuelta[index]!, fingerOf(tuning.notes, vuelta[index]!)))
            }
            tempo={acomp.tempo}
            onTempo={acomp.setTempo}
            fondo={ritmo}
            onFondo={acomp.chooseFondo}
            feel={feel}
            onFeel={setFeel}
            starters={starters}
            onStarter={(chords) => update({ v: chords.map(chordToken).join('_') })}
            armoniaHref={armoniaLink}
          />
        ) : (
          <DronePanel
            on={droneOn}
            onToggle={() => setDroneOn((on) => !on)}
            sound={droneSound}
            onChange={(drone) => setSettings({ drone })}
            voices={droneNotes.map((midi) => name(mod12(midi)))}
            scaleSteps={scale.steps}
            name={name}
            tonic={tonic}
          />
        )}
      </Sheet>
    </div>
  );
}

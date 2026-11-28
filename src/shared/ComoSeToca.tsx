// Cómo suena la vuelta, en Armonía y en Escalas: rasgueo o arpegio, y el patrón. Los mismos patrones que
// Escuchar en el Afinador, más un rasguido por pulso y uno solo por acorde. Todo en un renglón.
import { useRef } from 'react';
import { DEFAULT_FEEL, VUELTA_PATTERNS, vueltaPattern, type Feel, type PlayStyle } from '~/core/patrones';
import styles from './comoSeToca.module.css';
import { Field, Toggle } from './ui/ui';

export function ComoSeToca({
  value,
  onChange,
  className,
}: {
  value: Feel;
  onChange: (feel: Feel) => void;
  className?: string;
}) {
  const current = vueltaPattern(value);
  // Al volver a rasgueo o a arpegio queda el patrón que tenía.
  const last = useRef<Record<PlayStyle, Feel>>({ strum: DEFAULT_FEEL, arp: 'travis' });
  const options = VUELTA_PATTERNS.filter((pattern) => pattern.style === current.style);
  return (
    <Field label="Cómo se toca" as="div" className={className}>
      <div className={styles.row}>
        <Toggle
          label="Cómo se toca"
          value={current.style}
          options={[
            { value: 'strum', label: 'Rasgueo' },
            { value: 'arp', label: 'Arpegio' },
          ]}
          onChange={(style) => {
            last.current[current.style] = current.id;
            onChange(last.current[style]);
          }}
        />
        <select aria-label="Patrón" value={current.id} onChange={(event) => onChange(event.target.value)}>
          {options.map((pattern) => (
            <option key={pattern.id} value={pattern.id}>
              {pattern.name}
            </option>
          ))}
        </select>
      </div>
    </Field>
  );
}

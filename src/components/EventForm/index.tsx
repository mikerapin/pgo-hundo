import { useState } from 'preact/hooks';
import { EventMetadataSchema } from '../../data/schema';
import type { EventData } from '../../types/EventData';
import { PokemonRow, emptyPokemonDraft } from '../PokemonRow';
import type { PokemonDraft, RowError } from '../PokemonRow';
import './style.css';

type FieldErrors = Partial<Record<'name' | 'startDate' | 'endDate', string>>;

const fromDatetimeLocal = (val: string) => val.replace('T', ' ') + ':00';

type Props = { onAdd: (event: EventData) => void };

export const EventForm = ({ onAdd }: Props) => {
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [raidEvent, setRaidEvent] = useState(false);
  const [dmaxEvent, setDmaxEvent] = useState(false);
  const [gmaxEvent, setGmaxEvent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  const [pokemonRows, setPokemonRows] = useState<PokemonDraft[]>([]);
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [pokemonError, setPokemonError] = useState('');

  const addRow = () => setPokemonRows((prev) => [...prev, emptyPokemonDraft()]);

  const updateRow = (index: number, value: PokemonDraft) =>
    setPokemonRows((prev) => prev.map((r, i) => (i === index ? value : r)));

  const removeRow = (index: number) => {
    setPokemonRows((prev) => prev.filter((_, i) => i !== index));
    setRowErrors((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: Event) => {
    e.preventDefault();

    const metaResult = EventMetadataSchema.safeParse({
      name,
      startDate: startDate ? fromDatetimeLocal(startDate) : '',
      endDate: endDate ? fromDatetimeLocal(endDate) : '',
      raidEvent,
      dmaxEvent,
      gmaxEvent,
    });

    if (!metaResult.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of metaResult.error.issues) {
        const key = issue.path[0] as keyof FieldErrors;
        if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    if (pokemonRows.length === 0) {
      setPokemonError('Add at least one Pokémon');
      return;
    }

    const rowErrs = pokemonRows.map((row) => {
      const errs: RowError = {};
      const id = parseInt(row.id, 10);
      const rh = parseInt(row.regularHundo, 10);
      if (!row.id || isNaN(id) || id <= 0) errs.id = 'Required';
      if (!row.regularHundo || isNaN(rh) || rh <= 0) errs.regularHundo = 'Required';
      return errs;
    });

    if (rowErrs.some((e) => Object.keys(e).length > 0)) {
      setRowErrors(rowErrs);
      return;
    }

    setErrors({});
    setRowErrors([]);
    setPokemonError('');

    onAdd({
      ...metaResult.data,
      pokemon: pokemonRows.map((row) => ({
        id: parseInt(row.id, 10),
        ...(row.searchKey && { searchKey: row.searchKey }),
        regularHundo: parseInt(row.regularHundo, 10),
        weatherHundo: parseInt(row.weatherHundo, 10) || 0,
        canBeShiny: row.canBeShiny,
        ...(row.shadow && { shadow: true }),
        ...(row.primal && { primal: true }),
        ...(row.origin && { origin: true }),
        weather: row.weather,
      })),
    });

    setName('');
    setStartDate('');
    setEndDate('');
    setRaidEvent(false);
    setDmaxEvent(false);
    setGmaxEvent(false);
    setPokemonRows([]);
  };

  return (
    <form class="event-form" onSubmit={handleSubmit} aria-label="New event">
      <h2>New Event</h2>
      <div class="event-form-field">
        <label for="ef-name">Name</label>
        <input
          id="ef-name"
          type="text"
          value={name}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
          aria-invalid={!!errors.name}
        />
        {errors.name && <span class="event-form-error" role="alert">{errors.name}</span>}
      </div>
      <div class="event-form-row">
        <div class="event-form-field">
          <label for="ef-start">Start</label>
          <input
            id="ef-start"
            type="datetime-local"
            value={startDate}
            onInput={(e) => setStartDate((e.target as HTMLInputElement).value)}
            aria-invalid={!!errors.startDate}
          />
          {errors.startDate && <span class="event-form-error" role="alert">{errors.startDate}</span>}
        </div>
        <div class="event-form-field">
          <label for="ef-end">End</label>
          <input
            id="ef-end"
            type="datetime-local"
            value={endDate}
            onInput={(e) => setEndDate((e.target as HTMLInputElement).value)}
            aria-invalid={!!errors.endDate}
          />
          {errors.endDate && <span class="event-form-error" role="alert">{errors.endDate}</span>}
        </div>
      </div>
      <div class="event-form-checks">
        <label>
          <input type="checkbox" checked={raidEvent} onChange={(e) => setRaidEvent((e.target as HTMLInputElement).checked)} />
          Raid
        </label>
        <label>
          <input type="checkbox" checked={dmaxEvent} onChange={(e) => setDmaxEvent((e.target as HTMLInputElement).checked)} />
          Dmax
        </label>
        <label>
          <input type="checkbox" checked={gmaxEvent} onChange={(e) => setGmaxEvent((e.target as HTMLInputElement).checked)} />
          Gmax
        </label>
      </div>
      <div class="event-form-pokemon">
        <div class="event-form-pokemon-header">
          <h3>Pokémon</h3>
          <button type="button" onClick={addRow}>+ Add Pokémon</button>
        </div>
        {pokemonError && <span class="event-form-error" role="alert">{pokemonError}</span>}
        {pokemonRows.map((row, i) => (
          <PokemonRow
            key={i}
            index={i}
            value={row}
            errors={rowErrors[i]}
            onChange={updateRow}
            onRemove={removeRow}
          />
        ))}
      </div>
      <button type="submit">Add Event</button>
    </form>
  );
};

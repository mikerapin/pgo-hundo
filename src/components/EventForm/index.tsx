import { useState } from 'preact/hooks';
import { EventMetadataSchema } from '../../data/schema';
import type { EventData, EventPokemon } from '../../types/EventData';
import { PokemonRow, emptyPokemonDraft } from '../PokemonRow';
import type { PokemonDraft, RowError } from '../PokemonRow';
import './style.css';

type FieldErrors = Partial<Record<'name' | 'startDate' | 'endDate', string>>;

const fromDatetimeLocal = (val: string) => val.replace('T', ' ') + ':00';
const toDatetimeLocal = (val: string) => val.slice(0, 16).replace(' ', 'T');

const pokemonToDraft = (p: EventPokemon): PokemonDraft => ({
  rowId: crypto.randomUUID(),
  id: String(p.id),
  name: '',
  searchKey: p.searchKey ?? '',
  spriteUrl: '',
  regularHundo: String(p.regularHundo),
  weatherHundo: String(p.weatherHundo ?? 0),
  canBeShiny: p.canBeShiny,
  shadow: p.shadow ?? false,
  primal: p.primal ?? false,
  origin: p.origin ?? false,
  weather: p.weather,
});

type Props = {
  onAdd: (event: EventData) => void;
  initialValues?: EventData;
  onSave?: (event: EventData) => void;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoFillError?: () => void;
};

export const EventForm = ({ onAdd, initialValues, onSave, onCancel, onDirtyChange, onAutoFillError }: Props) => {
  const editMode = !!initialValues;
  const [name, setName] = useState(initialValues?.name ?? '');
  const [startDate, setStartDate] = useState(initialValues ? toDatetimeLocal(initialValues.startDate) : '');
  const [endDate, setEndDate] = useState(initialValues ? toDatetimeLocal(initialValues.endDate) : '');
  const [raidEvent, setRaidEvent] = useState(initialValues?.raidEvent ?? false);
  const [dmaxEvent, setDmaxEvent] = useState(initialValues?.dmaxEvent ?? false);
  const [gmaxEvent, setGmaxEvent] = useState(initialValues?.gmaxEvent ?? false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isDirty, setIsDirty] = useState(false);

  const [pokemonRows, setPokemonRows] = useState<PokemonDraft[]>(
    initialValues?.pokemon.map(pokemonToDraft) ?? []
  );
  const [rowErrors, setRowErrors] = useState<RowError[]>([]);
  const [pokemonError, setPokemonError] = useState('');

  const markDirty = () => {
    if (isDirty) return;
    setIsDirty(true);
    onDirtyChange?.(true);
  };

  const markClean = () => {
    setIsDirty(false);
    onDirtyChange?.(false);
  };

  const addRow = () => { setPokemonRows((prev) => [...prev, emptyPokemonDraft()]); markDirty(); };

  const updateRow = (index: number, value: PokemonDraft) => {
    setPokemonRows((prev) => prev.map((r, i) => (i === index ? value : r)));
    markDirty();
  };

  const removeRow = (index: number) => {
    setPokemonRows((prev) => prev.filter((_, i) => i !== index));
    setRowErrors((prev) => prev.filter((_, i) => i !== index));
    markDirty();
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

    if (metaResult.data.endDate <= metaResult.data.startDate) {
      setErrors({ endDate: 'End must be after start' });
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

    const eventData: EventData = {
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
    };

    markClean();

    if (editMode) {
      onSave?.(eventData);
    } else {
      onAdd(eventData);
      setName('');
      setStartDate('');
      setEndDate('');
      setRaidEvent(false);
      setDmaxEvent(false);
      setGmaxEvent(false);
      setPokemonRows([]);
    }
  };

  return (
    <form class="event-form" onSubmit={handleSubmit} aria-label="New event">
      <h2>{editMode ? 'Edit Event' : 'New Event'}</h2>
      <div class="event-form-field">
        <label for="ef-name">Name</label>
        <input
          id="ef-name"
          type="text"
          value={name}
          onInput={(e) => { setName((e.target as HTMLInputElement).value); markDirty(); }}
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
            onInput={(e) => { setStartDate((e.target as HTMLInputElement).value); markDirty(); }}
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
            onInput={(e) => { setEndDate((e.target as HTMLInputElement).value); markDirty(); }}
            aria-invalid={!!errors.endDate}
          />
          {errors.endDate && <span class="event-form-error" role="alert">{errors.endDate}</span>}
        </div>
      </div>
      <div class="event-form-checks">
        <label>
          <input type="checkbox" checked={raidEvent} onChange={(e) => { setRaidEvent((e.target as HTMLInputElement).checked); markDirty(); }} />
          Raid
        </label>
        <label>
          <input type="checkbox" checked={dmaxEvent} onChange={(e) => { setDmaxEvent((e.target as HTMLInputElement).checked); markDirty(); }} />
          Dmax
        </label>
        <label>
          <input type="checkbox" checked={gmaxEvent} onChange={(e) => { setGmaxEvent((e.target as HTMLInputElement).checked); markDirty(); }} />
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
            key={row.rowId}
            index={i}
            value={row}
            errors={rowErrors[i]}
            onChange={updateRow}
            onRemove={removeRow}
            onAutoFillError={onAutoFillError}
          />
        ))}
      </div>
      <div class="event-form-actions">
        <button type="submit">{editMode ? 'Save Changes' : 'Add Event'}</button>
        {editMode && <button type="button" onClick={() => { markClean(); onCancel?.(); }}>Cancel</button>}
      </div>
    </form>
  );
};

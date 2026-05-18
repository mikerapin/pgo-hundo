import { useState } from 'preact/hooks';
import { EventMetadataSchema } from '../../data/schema';
import type { EventData } from '../../types/EventData';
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

  const handleSubmit = (e: Event) => {
    e.preventDefault();
    const result = EventMetadataSchema.safeParse({
      name,
      startDate: startDate ? fromDatetimeLocal(startDate) : '',
      endDate: endDate ? fromDatetimeLocal(endDate) : '',
      raidEvent,
      dmaxEvent,
      gmaxEvent,
    });

    if (!result.success) {
      const fieldErrors: FieldErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof FieldErrors;
        if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    onAdd({ ...result.data, pokemon: [] });
    setName('');
    setStartDate('');
    setEndDate('');
    setRaidEvent(false);
    setDmaxEvent(false);
    setGmaxEvent(false);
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
      <button type="submit">Add Event</button>
    </form>
  );
};

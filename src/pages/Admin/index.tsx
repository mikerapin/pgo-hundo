import { useState } from 'preact/hooks';
import { EventForm } from '../../components/EventForm';
import { EventDataObjectSchema } from '../../data/schema';
import { getEvents } from '../../hooks/getEvents';
import type { EventData } from '../../types/EventData';
import { downloadJson } from '../../util/download';
import './style.css';

const formatDate = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('en-US', { dateStyle: 'medium' });

const eventType = (event: EventData) =>
  [event.raidEvent && 'Raid', event.dmaxEvent && 'Dmax', event.gmaxEvent && 'Gmax']
    .filter(Boolean)
    .join(', ') || '—';

export const Admin = () => {
  const { lastUpdate, events: initial } = getEvents();
  const [events, setEvents] = useState<EventData[]>(initial);
  const [exportError, setExportError] = useState('');
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const handleAdd = (event: EventData) => setEvents((prev) => [...prev, event]);

  const handleSave = (updated: EventData) => {
    setEvents((prev) => prev.map((e, i) => (i === editIndex ? updated : e)));
    setEditIndex(null);
  };

  const handleDeleteConfirm = () => {
    setEvents((prev) => prev.filter((_, i) => i !== deleteIndex));
    if (editIndex === deleteIndex) setEditIndex(null);
    setDeleteIndex(null);
  };

  const handleExport = () => {
    const today = new Date().toISOString().split('T')[0];
    const result = EventDataObjectSchema.safeParse({ lastUpdate: today, events });
    if (!result.success) {
      setExportError('Cannot export: one or more events are missing required data.');
      return;
    }
    setExportError('');
    downloadJson(result.data, 'events.json');
  };

  return (
    <div class="admin">
      <div class="admin-header">
        <h1>Event Admin</h1>
        <button onClick={handleExport}>Export events.json ↓</button>
      </div>
      <p class="admin-meta">Last update: {lastUpdate} · {events.length} events</p>
      {exportError && <p class="event-form-error" role="alert">{exportError}</p>}
      <EventForm
        key={editIndex ?? 'new'}
        onAdd={handleAdd}
        initialValues={editIndex !== null ? events[editIndex] : undefined}
        onSave={handleSave}
        onCancel={() => setEditIndex(null)}
      />
      <table class="admin-events">
        <thead>
          <tr>
            <th>Name</th>
            <th>Start</th>
            <th>End</th>
            <th>Type</th>
            <th>Pokémon</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event, i) => (
            <tr
              key={event.name + event.startDate}
              onClick={() => setEditIndex(i)}
              class={editIndex === i ? 'admin-row-editing' : undefined}
            >
              <td>{event.name}</td>
              <td>{formatDate(event.startDate)}</td>
              <td>{formatDate(event.endDate)}</td>
              <td>{eventType(event)}</td>
              <td>{event.pokemon.length}</td>
              <td class="admin-actions-cell" onClick={(e) => e.stopPropagation()}>
                {deleteIndex === i ? (
                  <>
                    <span class="admin-confirm-label">Sure?</span>
                    <button class="admin-confirm-yes" onClick={handleDeleteConfirm}>Yes</button>
                    <button onClick={() => setDeleteIndex(null)}>No</button>
                  </>
                ) : (
                  <button class="admin-delete-btn" onClick={() => setDeleteIndex(i)}>Delete</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

import { useRef, useState } from 'preact/hooks';
import { EventForm } from '../../components/EventForm';
import { Toast } from '../../components/Toast';
import { EventDataObjectSchema } from '../../data/schema';
import { getEvents } from '../../hooks/getEvents';
import type { EventData, EventDataObject } from '../../types/EventData';

type EventRow = EventData & { _rowId: string };
const withId = (e: EventData): EventRow => ({ ...e, _rowId: crypto.randomUUID() });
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
  const [events, setEvents] = useState<EventRow[]>(initial.map(withId));
  const [exportError, setExportError] = useState('');
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);
  const [importError, setImportError] = useState('');
  const [importPending, setImportPending] = useState<EventDataObject | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAdd = (event: EventData) => setEvents((prev) => [...prev, withId(event)]);

  const handleDuplicate = (i: number) => {
    setEvents((prev) => [...prev.slice(0, i + 1), withId(prev[i]), ...prev.slice(i + 1)]);
  };

  const moveEvent = (i: number, dir: -1 | 1) => {
    setEvents((prev) => {
      const next = [...prev];
      [next[i], next[i + dir]] = [next[i + dir], next[i]];
      return next;
    });
    setEditIndex((prev) => {
      if (prev === i) return i + dir;
      if (prev === i + dir) return i;
      return prev;
    });
  };

  const handleSave = (updated: EventData) => {
    setEvents((prev) => prev.map((e, i) => (i === editIndex ? { ...updated, _rowId: e._rowId } : e)));
    setEditIndex(null);
  };

  const handleImport = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const result = EventDataObjectSchema.safeParse(json);
      if (!result.success) {
        setImportError('Invalid events.json: check required fields.');
        return;
      }
      setImportError('');
      setImportPending(result.data);
    } catch {
      setImportError('Could not read or parse file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImportConfirm = () => {
    if (!importPending) return;
    setEvents(importPending.events.map(withId));
    setEditIndex(null);
    setFormDirty(false);
    setImportPending(null);
  };

  const handleDeleteConfirm = () => {
    setEvents((prev) => prev.filter((_, i) => i !== deleteIndex));
    setEditIndex((prev) => {
      if (prev === null || prev === deleteIndex) return null;
      if (deleteIndex !== null && prev > deleteIndex) return prev - 1;
      return prev;
    });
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

  const handleAutoFillError = () => {
    setToastMessage("Couldn't load Pokémon data from pogoapi.net — CP and shiny fields need manual entry.");
    setTimeout(() => setToastMessage(''), 4000);
  };

  return (
    <div class="admin">
      <div class="admin-header">
        <h1>Event Admin</h1>
        <div class="admin-header-actions">
          <button onClick={() => fileInputRef.current?.click()}>Import events.json ↑</button>
          <input ref={fileInputRef} type="file" accept=".json" style="display:none" onChange={handleImport} />
          <button onClick={handleExport}>Export events.json ↓</button>
        </div>
      </div>
      <p class="admin-meta">Last update: {lastUpdate} · {events.length} events</p>
      {importPending && (
        <div class="admin-import-confirm" role="alert">
          Replace {events.length} event{events.length !== 1 ? 's' : ''} with {importPending.events.length} from file?
          <button onClick={handleImportConfirm}>Yes, replace</button>
          <button onClick={() => setImportPending(null)}>Cancel</button>
        </div>
      )}
      {importError && <p class="event-form-error" role="alert">{importError}</p>}
      {exportError && <p class="event-form-error" role="alert">{exportError}</p>}
      <EventForm
        key={editIndex ?? 'new'}
        onAdd={handleAdd}
        initialValues={editIndex !== null ? events[editIndex] : undefined}
        onSave={handleSave}
        onCancel={() => setEditIndex(null)}
        onDirtyChange={setFormDirty}
        onAutoFillError={handleAutoFillError}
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
              key={event._rowId}
              onClick={() => {
                if (editIndex !== null && editIndex !== i && formDirty) {
                  if (!window.confirm('Discard unsaved changes?')) return;
                  setFormDirty(false);
                }
                setEditIndex(i);
              }}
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
                  <>
                    <button title="Move up" disabled={i === 0} onClick={() => moveEvent(i, -1)}>↑</button>
                    <button title="Move down" disabled={i === events.length - 1} onClick={() => moveEvent(i, 1)}>↓</button>
                    <button title="Duplicate" onClick={() => handleDuplicate(i)}>⧉</button>
                    <button class="admin-delete-btn" onClick={() => setDeleteIndex(i)}>Delete</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {toastMessage && (
        <Toast message={toastMessage} onDismiss={() => setToastMessage('')} />
      )}
    </div>
  );
};

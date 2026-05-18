import type { EventData } from '../../types/EventData';
import { getEvents } from '../../hooks/getEvents';
import './style.css';

const formatDate = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('en-US', { dateStyle: 'medium' });

const eventType = (event: EventData) =>
  [event.raidEvent && 'Raid', event.dmaxEvent && 'Dmax', event.gmaxEvent && 'Gmax']
    .filter(Boolean)
    .join(', ') || '—';

export const Admin = () => {
  const { events, lastUpdate } = getEvents();

  return (
    <div class="admin">
      <h1>Event Admin</h1>
      <p class="admin-meta">Last update: {lastUpdate} · {events.length} events</p>
      <table class="admin-events">
        <thead>
          <tr>
            <th>Name</th>
            <th>Start</th>
            <th>End</th>
            <th>Type</th>
            <th>Pokémon</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.name + event.startDate}>
              <td>{event.name}</td>
              <td>{formatDate(event.startDate)}</td>
              <td>{formatDate(event.endDate)}</td>
              <td>{eventType(event)}</td>
              <td>{event.pokemon.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

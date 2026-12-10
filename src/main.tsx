import { render } from 'preact';
import { App, Boundary, LoadError } from './App';
import { route } from './route';
import './style.css';

const root = document.getElementById('app')!;

if (route(location.pathname) === 'edit') {
  // The edit page loads on demand, so the home page doesn't download it.
  import('./edit/EditApp').then(
    ({ EditApp }) => render(<Boundary><EditApp /></Boundary>, root),
    (e) => {
      console.error('Edit page failed to load', e);
      render(<div class="app"><LoadError /></div>, root);
    },
  );
} else {
  render(
    <Boundary>
      <App />
    </Boundary>,
    root,
  );
}

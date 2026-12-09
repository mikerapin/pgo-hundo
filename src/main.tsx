import { render } from 'preact';
import { App, Boundary } from './App';
import './style.css';

render(
  <Boundary>
    <App />
  </Boundary>,
  document.getElementById('app')!,
);

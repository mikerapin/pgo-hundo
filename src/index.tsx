import { hydrate, LocationProvider, prerender as ssr, Route, Router } from 'preact-iso';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { CurrentEventProvider } from './context/EventContext';
import { NotFound } from './pages/_404.jsx';

import { AdminAuth } from './components/AdminAuth/index.jsx';
import { Admin } from './pages/Admin/index.jsx';
import { Home } from './pages/Home/index.jsx';
import './style.css';

export function App() {
  return (
    <LocationProvider>
      <CurrentEventProvider>
        <main class="container">
          <Router>
            <Route path={`${import.meta.env.BASE_URL}/`} component={Home} />
            <Route path={`${import.meta.env.BASE_URL}/admin`} component={() => <AdminAuth><Admin /></AdminAuth>} />
            <Route default component={NotFound} />
          </Router>
          <Footer />
        </main>
      </CurrentEventProvider>
    </LocationProvider>
  );
}

if (typeof window !== 'undefined') {
  hydrate(<App />, document.getElementById('app')!);
}

export async function prerender(data: Record<string, unknown>) {
  return await ssr(<App {...data} />);
}

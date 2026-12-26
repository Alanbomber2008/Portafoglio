import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { Layout } from './components/Layout';
import { Notice, Page } from './components/ui';
import { Dashboard } from './pages/Dashboard';
import { useRoute } from './utils/router';

const page = <K extends string>(load: () => Promise<Record<K, ComponentType<{ id?: string }>>>, name: K) => lazy(() => load().then((m) => ({ default: m[name] })));
const PAGES: Record<string, ComponentType<{ id?: string }>> = {
  '': Dashboard,
  holdings: page(() => import('./pages/Holdings'), 'Holdings'),
  pillars: page(() => import('./pages/Pillars'), 'Pillars'),
  performance: page(() => import('./pages/Performance'), 'Performance'),
  allocation: page(() => import('./pages/Allocation'), 'Allocation'),
  optimizer: page(() => import('./pages/Optimizer'), 'Optimizer'),
  scenarios: page(() => import('./pages/ScenarioLab'), 'ScenarioLab'),
  risk: page(() => import('./pages/Risk'), 'Risk'),
  correlation: page(() => import('./pages/Correlation'), 'Correlation'),
  stress: page(() => import('./pages/Stress'), 'Stress'),
  'monte-carlo': page(() => import('./pages/MonteCarlo'), 'MonteCarlo'),
  quantum: page(() => import('./pages/Quantum'), 'Quantum'),
  'black-swan': page(() => import('./pages/BlackSwan'), 'BlackSwan'),
  research: page(() => import('./pages/Research'), 'Research'),
  reports: page(() => import('./pages/Reports'), 'Reports'),
  data: page(() => import('./pages/Data'), 'Data'),
};

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <Page title="Questa pagina si è bloccata"><Notice tone="error">Ricarica la pagina per continuare. Gli scenari salvati restano in questo browser. <button type="button" className="btn ml-3" onClick={() => location.reload()}>Ricarica</button></Notice></Page>
      : this.props.children;
  }
}

export function App() {
  const route = useRoute();
  const [section, id] = route.split('/');
  const P = PAGES[section];
  return (
    <Layout route={route}>
      <Boundary key={section}>
        <Suspense fallback={<p className="p-10 text-muted" role="status">Caricamento…</p>}>
          {P ? <P id={id} /> : <Page title="Pagina non trovata"><Notice>A questo indirizzo non c’è nulla. <a href="#/">Vai alla pagina iniziale</a>.</Notice></Page>}
        </Suspense>
      </Boundary>
    </Layout>
  );
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell, type NavTab } from './components/AppShell';
import { EdificiosView } from './screens/EdificiosView';
import { EdificioDetalleView } from './screens/EdificioDetalleView';
import { PorteroEditorView } from './screens/PorteroEditorView';
import { PredicarView } from './screens/PredicarView';
import { HistorialView } from './screens/HistorialView';
import { AjustesView } from './screens/AjustesView';

type RouteState =
  | { name: 'edificios' }
  | { name: 'edificio'; id: string }
  | { name: 'portero'; id: string }
  | { name: 'predicar'; porteroId: string }
  | { name: 'historial' }
  | { name: 'admin' };

function parseRouteFromLocation(): RouteState {
  const path = window.location.pathname || '/';
  if (path.startsWith('/edificio/')) {
    const id = decodeURIComponent(path.slice('/edificio/'.length));
    if (id) return { name: 'edificio', id };
  }
  if (path.startsWith('/portero/')) {
    const id = decodeURIComponent(path.slice('/portero/'.length));
    if (id) return { name: 'portero', id };
  }
  if (path.startsWith('/predicar/')) {
    const porteroId = decodeURIComponent(path.slice('/predicar/'.length));
    if (porteroId) return { name: 'predicar', porteroId };
  }
  if (path === '/historial') return { name: 'historial' };
  if (path === '/admin' || path === '/ajustes') return { name: 'admin' };
  return { name: 'edificios' };
}

function routeToPath(route: RouteState): string {
  switch (route.name) {
    case 'edificios':
      return '/';
    case 'edificio':
      return `/edificio/${encodeURIComponent(route.id)}`;
    case 'portero':
      return `/portero/${encodeURIComponent(route.id)}`;
    case 'predicar':
      return `/predicar/${encodeURIComponent(route.porteroId)}`;
    case 'historial':
      return '/historial';
    case 'admin':
      return '/admin';
  }
}

const RouterContent: React.FC = () => {
  const { loading, snapshot } = useApp();
  const [route, setRoute] = useState<RouteState>(() => parseRouteFromLocation());

  const navigate = (next: RouteState) => {
    const targetPath = routeToPath(next);
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
    setRoute(next);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const onPop = () => {
      setRoute(parseRouteFromLocation());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const activeTab: NavTab =
    route.name === 'historial'
      ? 'historial'
      : route.name === 'admin'
        ? 'ajustes'
        : 'edificios';

  const handleNavigateTab = (tab: NavTab) => {
    if (tab === 'edificios') navigate({ name: 'edificios' });
    else if (tab === 'historial') navigate({ name: 'historial' });
    else navigate({ name: 'admin' });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex items-center justify-center">
        <p className="font-label text-label-lg text-slate-muted">Cargando tablero...</p>
      </div>
    );
  }

  const getEdificioIdForPortero = (porteroId: string): string | null => {
    return snapshot.porteros.find((p) => p.id === porteroId)?.edificio_id ?? null;
  };

  return (
    <AppShell activeTab={activeTab} onNavigateTab={handleNavigateTab}>
      {route.name === 'edificios' && (
        <EdificiosView onOpenEdificio={(id) => navigate({ name: 'edificio', id })} />
      )}
      {route.name === 'edificio' && (
        <EdificioDetalleView
          edificioId={route.id}
          onBack={() => navigate({ name: 'edificios' })}
          onOpenPorteroEditor={(porteroId) => navigate({ name: 'portero', id: porteroId })}
          onOpenPredicar={(porteroId) => navigate({ name: 'predicar', porteroId })}
        />
      )}
      {route.name === 'portero' && (
        <PorteroEditorView
          porteroId={route.id}
          onBack={() => {
            const edId = getEdificioIdForPortero(route.id);
            if (edId) navigate({ name: 'edificio', id: edId });
            else navigate({ name: 'edificios' });
          }}
          onOpenPredicar={(porteroId) => navigate({ name: 'predicar', porteroId })}
        />
      )}
      {route.name === 'predicar' && (
        <PredicarView
          porteroId={route.porteroId}
          onBack={() => {
            const edId = getEdificioIdForPortero(route.porteroId);
            if (edId) navigate({ name: 'edificio', id: edId });
            else navigate({ name: 'edificios' });
          }}
        />
      )}
      {route.name === 'historial' && <HistorialView />}
      {route.name === 'admin' && <AjustesView />}
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <RouterContent />
      </AppProvider>
    </ErrorBoundary>
  );
}

import React from 'react';
import { useApp } from '../context/AppContext';
import { EditorAuthModal } from './EditorAuthModal';

export type NavTab = 'edificios' | 'historial' | 'ajustes';

interface AppShellProps {
  activeTab: NavTab;
  onNavigateTab: (tab: NavTab) => void;
  hideBottomNav?: boolean;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onNavigateTab,
  hideBottomNav = false,
  children,
}) => {
  const {
    snapshot,
    isOnline,
    pendingSyncCount,
    syncing,
    syncNow,
    user,
    activeEditor,
    logoutEditor,
    toastMessage,
  } = useApp();

  const navItems: Array<{ id: NavTab; label: string; icon: string }> = [
    { id: 'edificios', label: 'Edificios', icon: 'apartment' },
    { id: 'historial', label: 'Historial', icon: 'history' },
    { id: 'ajustes', label: 'Ajustes', icon: 'tune' },
  ];

  return (
    <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body flex flex-col md:flex-row">
      {/* Desktop Left Sidebar Navigation (md+) */}
      <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col md:justify-between bg-light-surface-card dark:bg-dark-surface-card border-r border-light-outline dark:border-dark-outline p-gutter-lg sticky top-0 h-screen">
        <div className="flex flex-col gap-gutter-xl">
          <div className="flex flex-col gap-gutter-xs px-gutter-sm pt-gutter-sm">
            <span className="font-label text-section-label uppercase text-slate-muted select-none">
              {snapshot.configuracion.ciudad || 'Territorio'}
            </span>
            <span className="font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface select-none">
              {snapshot.configuracion.nombre_app || 'Predicación en Edificios'}
            </span>
          </div>

          <nav aria-label="Navegación principal" className="flex flex-col gap-gutter-xs">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-touch-min px-gutter-md py-gutter-sm rounded-md flex items-center gap-gutter-md font-label text-label-lg select-none transition-colors duration-100 whitespace-nowrap ${
                    active
                      ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-primary dark:text-dark-primary'
                      : 'text-slate-muted hover:bg-light-surface-muted dark:hover:bg-dark-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[22px]"
                    style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-gutter-sm border-t border-light-outline dark:border-dark-outline pt-gutter-md">
          {activeEditor && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container">
              <div className="flex flex-col min-w-0">
                <span className="font-label text-[11px] uppercase opacity-80">Editor activo</span>
                <span className="font-label text-label-md truncate">{activeEditor.nombre}</span>
              </div>
              <button
                type="button"
                onClick={logoutEditor}
                className="px-2 py-1 rounded bg-light-surface-card/80 dark:bg-dark-surface/60 font-label text-[11px] shrink-0"
              >
                Salir
              </button>
            </div>
          )}
          <div className="flex items-center justify-between px-gutter-sm text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            <span className="font-label text-label-md">
              {isOnline ? 'En línea' : 'Sin conexión'}
            </span>
            <span className="font-label text-label-md tabular-nums">
              {pendingSyncCount > 0 ? `${pendingSyncCount} pend.` : user ? 'Sincronizado' : 'Local'}
            </span>
          </div>
          {pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={syncNow}
              disabled={syncing}
              className="min-h-touch-min px-gutter-md rounded-md bg-light-accent-container dark:bg-dark-accent-container border border-signal-orange text-light-on-accent-container dark:text-dark-on-accent-container font-label text-label-md flex items-center justify-center gap-gutter-xs select-none"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">sync</span>
              <span>{syncing ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={`flex-1 min-w-0 flex flex-col ${hideBottomNav ? 'pb-8' : 'pb-24'} md:pb-10`}>
        <div className="w-full max-w-md md:max-w-4xl lg:max-w-5xl mx-auto flex-1 flex flex-col">
          {activeEditor && (
            <div className="md:hidden mx-page-margin mt-gutter-md px-3 py-2 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-between gap-2">
              <span className="font-label text-label-md truncate">
                Editor: {activeEditor.nombre}
              </span>
              <button
                type="button"
                onClick={logoutEditor}
                className="px-2.5 py-1 rounded bg-light-surface-card/80 dark:bg-dark-surface/60 font-label text-[12px] shrink-0"
              >
                Cerrar editor
              </button>
            </div>
          )}
          {children}
        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation (3 sections, < md) */}
      {!hideBottomNav && (
        <nav
          aria-label="Navegación principal móvil"
          className="md:hidden fixed bottom-0 left-0 right-0 z-20 bg-light-surface-card dark:bg-dark-surface-card border-t border-light-outline dark:border-dark-outline"
        >
          <div className="max-w-md mx-auto grid grid-cols-3 h-16">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-gutter-xs font-label text-label-md select-none transition-colors duration-100 ${
                    active
                      ? 'text-light-primary dark:text-dark-primary'
                      : 'text-slate-muted hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <span
                    className="material-symbols-outlined text-[22px]"
                    style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Toast feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[calc(100%-2rem)] bg-light-on-surface dark:bg-dark-surface-card text-white dark:text-dark-on-surface border border-light-outline/20 dark:border-dark-outline rounded-lg px-4 py-3 shadow-lg font-label text-label-md text-center"
        >
          {toastMessage}
        </div>
      )}

      <EditorAuthModal />
    </div>
  );
};

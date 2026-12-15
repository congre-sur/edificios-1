import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatShortDateTime, normalizeAddress } from '../lib/utils';
import type { Edificio, EstadoEdificio } from '../types/models';

interface EdificiosViewProps {
  onOpenEdificio: (id: string) => void;
}

const ESTADO_META: Record<
  EstadoEdificio,
  { label: string; badgeClass: string; barClass: string; textClass: string }
> = {
  en_proceso: {
    label: 'En proceso',
    badgeClass:
      'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container',
    barClass: 'bg-light-primary dark:bg-dark-primary',
    textClass: 'text-light-primary dark:text-dark-primary',
  },
  pendiente: {
    label: 'Pendiente',
    badgeClass:
      'bg-light-accent-container dark:bg-dark-accent-container text-light-on-accent-container dark:text-dark-on-accent-container',
    barClass: 'bg-signal-orange',
    textClass: 'text-light-on-accent-container dark:text-dark-accent',
  },
  revisado: {
    label: 'Revisado',
    badgeClass:
      'bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container',
    barClass: 'bg-light-success dark:bg-dark-success',
    textClass: 'text-light-success dark:text-dark-success',
  },
  sin_revisar: {
    label: 'Sin revisar',
    badgeClass:
      'bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface-muted dark:text-dark-on-surface-muted',
    barClass: 'bg-slate-subtle',
    textClass: 'text-slate-muted',
  },
  tareas_pendientes: {
    label: 'Tareas pendientes',
    badgeClass:
      'bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container',
    barClass: 'bg-status-red',
    textClass: 'text-light-error dark:text-dark-error',
  },
};

export const EdificiosView: React.FC<EdificiosViewProps> = ({ onOpenEdificio }) => {
  const {
    snapshot,
    isAdmin,
    pendingSyncCount,
    syncing,
    syncNow,
    createEdificio,
    showToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const [direccion, setDireccion] = useState('');
  const [nombre, setNombre] = useState('');
  const [ciudad, setCiudad] = useState(snapshot.configuracion.ciudad || 'Santa Rosa');
  const [comentarios, setComentarios] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredEdificios = useMemo(() => {
    const q = normalizeAddress(search);
    return snapshot.edificios.filter((ed) => {
      if (!q) return true;
      return (
        normalizeAddress(ed.nombre).includes(q) ||
        normalizeAddress(ed.direccion).includes(q) ||
        normalizeAddress(ed.ciudad).includes(q)
      );
    });
  }, [snapshot.edificios, search]);

  const handleOpenCreate = () => {
    if (!isAdmin) return;
    setCiudad(snapshot.configuracion.ciudad || 'Santa Rosa');
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!direccion.trim() && !nombre.trim()) return;
    setSubmitting(true);
    try {
      const created = await createEdificio({
        nombre: nombre.trim() || direccion.trim(),
        direccion: direccion.trim() || nombre.trim(),
        ciudad: ciudad.trim(),
        comentarios,
      });
      setDireccion('');
      setNombre('');
      setComentarios('');
      setCreateOpen(false);
      showToast('Edificio creado');
      onOpenEdificio(created.id);
    } finally {
      setSubmitting(false);
    }
  };

  const getEdificioStats = (ed: Edificio) => {
    const porterosCount = snapshot.porteros.filter((p) => p.edificio_id === ed.id).length;
    const activeBells = snapshot.departamentos.filter(
      (d) => d.edificio_id === ed.id && d.activo && d.estado !== 'no_llamar'
    );
    const contacted = activeBells.filter((d) => d.estado !== 'pendiente').length;
    return {
      porterosCount,
      totalTimbres: activeBells.length,
      contactados: contacted,
      pct: activeBells.length > 0 ? Math.round((contacted / activeBells.length) * 100) : 0,
    };
  };

  return (
    <div className="flex flex-col flex-1">
      {/* Encabezado */}
      <header className="px-page-margin pt-gutter-xl pb-gutter-md flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-section-label uppercase text-slate-muted select-none">
            {snapshot.configuracion.nombre_app || 'PREDICACIÓN EN EDIFICIOS'}
          </span>
          <h1 className="font-display text-display-md-mobile text-light-on-surface dark:text-dark-on-surface select-none">
            Congregación Sur
          </h1>
        </div>
        <div className="px-gutter-md py-gutter-xs rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center gap-gutter-xs select-none">
          <span className="material-symbols-outlined text-[16px] text-light-success dark:text-dark-success" aria-hidden="true">
            location_on
          </span>
          <span className="font-label text-label-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {snapshot.configuracion.ciudad || 'Santa Rosa'}
          </span>
        </div>
      </header>

      <main className="flex-1 px-page-margin flex flex-col gap-gutter-lg">
        {/* Banner offline / registros pendientes */}
        {pendingSyncCount > 0 && (
          <section
            aria-label="Estado de sincronización"
            className="bg-light-accent-container dark:bg-dark-accent-container border border-signal-orange rounded-lg p-gutter-md flex items-center justify-between gap-gutter-md"
          >
            <div className="flex items-center gap-gutter-md min-w-0">
              <span
                className="material-symbols-outlined text-[22px] text-light-accent dark:text-dark-accent shrink-0"
                aria-hidden="true"
              >
                cloud_off
              </span>
              <div className="flex flex-col min-w-0">
                <span className="font-label text-label-md text-light-on-accent-container dark:text-dark-on-accent-container select-none tabular-nums">
                  {pendingSyncCount} {pendingSyncCount === 1 ? 'registro sin enviar' : 'registros sin enviar'}
                </span>
                <span className="font-body text-body-md text-light-on-accent-container dark:text-dark-on-accent-container opacity-90 select-text">
                  Guardadas en el dispositivo
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={syncNow}
              disabled={syncing}
              className="min-h-touch-min px-gutter-md rounded-md bg-light-surface-card dark:bg-dark-surface-card text-light-primary dark:text-dark-primary border border-light-outline dark:border-dark-outline font-label text-label-md select-none shrink-0 inline-flex items-center gap-gutter-xs transition-colors duration-100 active:scale-95 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                sync
              </span>
              <span>{syncing ? 'Enviando...' : 'Sincronizar'}</span>
            </button>
          </section>
        )}

        {/* Buscador instantáneo */}
        <div className="relative">
          <label htmlFor="buscar-edificio" className="sr-only">
            Buscar por dirección o nombre
          </label>
          <span
            className="material-symbols-outlined text-[20px] text-slate-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          >
            search
          </span>
          <input
            id="buscar-edificio"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por dirección o nombre de edificio..."
            className="w-full min-h-touch-min pl-11 pr-gutter-lg rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface placeholder:text-slate-muted font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
          />
        </div>

        {/* Listado de edificios */}
        <section className="flex flex-col gap-gutter-md" aria-label="Listado de edificios">
          <div className="flex items-center justify-between">
            <span className="font-label text-section-label uppercase text-slate-muted select-none tabular-nums">
              EDIFICIOS ({filteredEdificios.length})
            </span>
          </div>

          {filteredEdificios.length === 0 ? (
            <div className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-xl flex flex-col items-center text-center gap-gutter-md shadow-sm">
              <div className="w-12 h-12 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-primary dark:text-dark-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
                  apartment
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs max-w-sm">
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                  {snapshot.edificios.length === 0
                    ? 'Todavía no hay edificios cargados'
                    : 'Sin resultados para este filtro'}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {snapshot.edificios.length === 0
                    ? isAdmin
                      ? 'Crea tu primer edificio, agrega sus porteros y genera el tablero visual de timbres para comenzar.'
                      : 'Solo los administradores pueden agregar edificios. Una vez cargados, podrás buscarlos aquí por dirección o nombre.'
                    : 'Prueba cambiando los términos de búsqueda.'}
                </p>
              </div>
              {isAdmin && snapshot.edificios.length === 0 && (
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="min-h-touch-min px-gutter-xl py-gutter-sm rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg inline-flex items-center gap-gutter-xs select-none"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    add
                  </span>
                  <span>Nuevo edificio</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              {filteredEdificios.map((ed) => {
                const st = ESTADO_META[ed.estado] ?? ESTADO_META.sin_revisar;
                const stats = getEdificioStats(ed);
                const subtitle =
                  stats.porterosCount > 0
                    ? `${ed.nombre !== ed.direccion ? `${ed.nombre} · ` : ''}${stats.porterosCount} ${
                        stats.porterosCount === 1 ? 'portero' : 'porteros'
                      }`
                    : `${ed.nombre !== ed.direccion ? `${ed.nombre} · ` : ''}Sin porteros cargados`;

                return (
                  <button
                    key={ed.id}
                    type="button"
                    onClick={() => onOpenEdificio(ed.id)}
                    className="w-full text-left bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md transition-colors duration-100 hover:border-light-primary dark:hover:border-dark-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                  >
                    <header className="w-full flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs min-w-0">
                        <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface select-none truncate">
                          {ed.direccion || ed.nombre}
                        </h2>
                        <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted select-text truncate">
                          {subtitle}
                        </p>
                      </div>
                      <span
                        className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md shrink-0 select-none ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                    </header>

                    {stats.totalTimbres > 0 && (
                      <div className="w-full flex flex-col gap-gutter-xs">
                        <div className="flex items-center justify-between font-label text-label-md tabular-nums">
                          <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            Ronda #{ed.ronda_numero || 1}
                          </span>
                          <span className={st.textClass}>
                            {stats.contactados} / {stats.totalTimbres} timbres
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${st.barClass}`}
                            style={{ width: `${stats.pct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <footer className="w-full flex items-center justify-between text-slate-muted font-body text-body-md tabular-nums">
                      <span>
                        {ed.ultima_visita
                          ? `Última visita: ${formatShortDateTime(
                              ed.ultima_visita,
                              snapshot.configuracion.zona_horaria
                            )}`
                          : 'Sin visitas registradas'}
                      </span>
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        chevron_right
                      </span>
                    </footer>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Botón flotante Nuevo edificio (solo administradores) */}
      {isAdmin && (
        <div className="fixed bottom-20 md:bottom-8 right-4 md:right-8 z-30">
          <button
            type="button"
            onClick={handleOpenCreate}
            className="min-h-touch-min px-gutter-lg py-gutter-md rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-md select-none inline-flex items-center gap-gutter-sm transition-transform duration-100 active:scale-95 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              add
            </span>
            <span>Nuevo edificio</span>
          </button>
        </div>
      )}

      {/* Modal Nuevo Edificio (solo administradores) */}
      {isAdmin && createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="nuevo-edificio-title"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-t-3xl sm:rounded-xl p-6 flex flex-col gap-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2
                id="nuevo-edificio-title"
                className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface"
              >
                Nuevo edificio
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Cerrar"
                className="min-h-touch-min min-w-[44px] inline-flex items-center justify-center rounded-full text-slate-muted hover:bg-light-surface-muted dark:hover:bg-dark-surface-muted"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ed-direccion"
                  className="font-label text-section-label uppercase text-slate-muted"
                >
                  DIRECCIÓN *
                </label>
                <input
                  id="ed-direccion"
                  type="text"
                  required
                  value={direccion}
                  onChange={(e) => setDireccion(e.target.value)}
                  placeholder="Ej: Av. Belgrano 412"
                  className="w-full min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ed-nombre"
                  className="font-label text-section-label uppercase text-slate-muted"
                >
                  NOMBRE DEL EDIFICIO (OPCIONAL)
                </label>
                <input
                  id="ed-nombre"
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej: Torre Belgrano"
                  className="w-full min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ed-ciudad"
                  className="font-label text-section-label uppercase text-slate-muted"
                >
                  CIUDAD
                </label>
                <input
                  id="ed-ciudad"
                  type="text"
                  value={ciudad}
                  onChange={(e) => setCiudad(e.target.value)}
                  className="w-full min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="ed-comentarios"
                  className="font-label text-section-label uppercase text-slate-muted"
                >
                  COMENTARIOS
                </label>
                <textarea
                  id="ed-comentarios"
                  rows={2}
                  value={comentarios}
                  onChange={(e) => setComentarios(e.target.value)}
                  placeholder="Horarios de ingreso, encargado, observaciones..."
                  className="w-full px-3 py-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="min-h-touch-min px-4 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface font-label text-label-lg select-none"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-touch-min px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg select-none disabled:opacity-60"
                >
                  {submitting ? 'Guardando...' : 'Crear edificio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

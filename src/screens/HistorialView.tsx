import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { exportFilteredVisitsCsv } from '../lib/excelTools';
import {
  formatIsoDateForInput,
  formatShortDateTime,
  getResultadoLabel,
  normalizeAddress,
} from '../lib/utils';
import type { Visita } from '../types/models';

export const HistorialView: React.FC = () => {
  const { snapshot, showToast } = useApp();
  const [tab, setTab] = useState<'cronologica' | 'resumen'>('cronologica');

  const [edificioFilter, setEdificioFilter] = useState('todos');
  const [porteroFilter, setPorteroFilter] = useState('todos');
  const [etiquetaQuery, setEtiquetaQuery] = useState('');
  const [resultadoFilter, setResultadoFilter] = useState('todos');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');

  const porterosForSelect = useMemo(() => {
    if (edificioFilter === 'todos') return snapshot.porteros;
    return snapshot.porteros.filter((p) => p.edificio_id === edificioFilter);
  }, [snapshot.porteros, edificioFilter]);

  const filteredVisits = useMemo(() => {
    const q = normalizeAddress(etiquetaQuery);
    const tz = snapshot.configuracion.zona_horaria;

    return snapshot.visitas
      .filter((v) => {
        if (edificioFilter !== 'todos' && v.edificio_id !== edificioFilter) return false;
        if (porteroFilter !== 'todos' && v.portero_id !== porteroFilter) return false;
        if (resultadoFilter !== 'todos' && v.resultado !== resultadoFilter) return false;
        if (q) {
          const hay = normalizeAddress(
            `${v.departamento_etiqueta} ${v.comentario} ${v.edificio_direccion} ${v.edificio_nombre}`
          );
          if (!hay.includes(q)) return false;
        }
        if (fechaDesde || fechaHasta) {
          const localDate = formatIsoDateForInput(v.fecha_hora, tz);
          if (fechaDesde && localDate < fechaDesde) return false;
          if (fechaHasta && localDate > fechaHasta) return false;
        }
        return true;
      })
      .sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora));
  }, [
    snapshot.visitas,
    snapshot.configuracion.zona_horaria,
    edificioFilter,
    porteroFilter,
    resultadoFilter,
    etiquetaQuery,
    fechaDesde,
    fechaHasta,
  ]);

  const groupedByUid = useMemo(() => {
    const map = new Map<
      string,
      {
        timbreUid: string;
        etiqueta: string;
        edificio: string;
        portero: string;
        total: number;
        atendio: number;
        noAtendio: number;
        ultimo: Visita;
      }
    >();

    for (const v of filteredVisits) {
      const key = v.timbre_uid || v.departamento_id;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          timbreUid: key,
          etiqueta: v.departamento_etiqueta,
          edificio: v.edificio_direccion || v.edificio_nombre,
          portero: v.portero_nombre,
          total: 1,
          atendio: v.resultado === 'atendio' ? 1 : 0,
          noAtendio: v.resultado === 'no_atendio' ? 1 : 0,
          ultimo: v,
        });
      } else {
        existing.total++;
        if (v.resultado === 'atendio') existing.atendio++;
        if (v.resultado === 'no_atendio') existing.noAtendio++;
        if (v.fecha_hora > existing.ultimo.fecha_hora) {
          existing.ultimo = v;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      b.ultimo.fecha_hora.localeCompare(a.ultimo.fecha_hora)
    );
  }, [filteredVisits]);

  const handleExportCsv = () => {
    exportFilteredVisitsCsv(filteredVisits, snapshot.configuracion);
    showToast(`Exportadas ${filteredVisits.length} visitas a CSV`);
  };

  return (
    <div className="flex flex-col flex-1">
      {/* Encabezado */}
      <header className="px-page-margin pt-gutter-xl pb-gutter-md flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-section-label uppercase text-slate-muted select-none">
            REGISTRO HISTÓRICO
          </span>
          <h1 className="font-display text-display-md-mobile text-light-on-surface dark:text-dark-on-surface select-none">
            Historial
          </h1>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="min-h-touch-min px-gutter-md rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary font-label text-label-md inline-flex items-center gap-gutter-xs select-none whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            download
          </span>
          <span>Exportar CSV</span>
        </button>
      </header>

      <main className="flex-1 px-page-margin flex flex-col gap-gutter-lg">
        {/* Filtros combinables */}
        <section
          aria-label="Filtros de historial"
          className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md flex flex-col gap-gutter-sm shadow-sm"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
            <select
              aria-label="Filtrar por edificio"
              value={edificioFilter}
              onChange={(e) => {
                setEdificioFilter(e.target.value);
                setPorteroFilter('todos');
              }}
              className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md"
            >
              <option value="todos">Todos los edificios</option>
              {snapshot.edificios.map((ed) => (
                <option key={ed.id} value={ed.id}>
                  {ed.direccion || ed.nombre}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por portero"
              value={porteroFilter}
              onChange={(e) => setPorteroFilter(e.target.value)}
              className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md"
            >
              <option value="todos">Todos los porteros</option>
              {porterosForSelect.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por resultado"
              value={resultadoFilter}
              onChange={(e) => setResultadoFilter(e.target.value)}
              className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md"
            >
              <option value="todos">Todos los resultados</option>
              {snapshot.configuracion.resultados.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>

            <input
              type="search"
              value={etiquetaQuery}
              onChange={(e) => setEtiquetaQuery(e.target.value)}
              placeholder="Buscar timbre o nota..."
              className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm items-center">
            <div className="flex flex-col gap-0.5">
              <label htmlFor="hist-desde" className="font-label text-section-label uppercase text-slate-muted">
                DESDE
              </label>
              <input
                id="hist-desde"
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <label htmlFor="hist-hasta" className="font-label text-section-label uppercase text-slate-muted">
                HASTA
              </label>
              <input
                id="hist-hasta"
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md"
              />
            </div>
            {(edificioFilter !== 'todos' ||
              porteroFilter !== 'todos' ||
              resultadoFilter !== 'todos' ||
              etiquetaQuery ||
              fechaDesde ||
              fechaHasta) && (
              <button
                type="button"
                onClick={() => {
                  setEdificioFilter('todos');
                  setPorteroFilter('todos');
                  setResultadoFilter('todos');
                  setEtiquetaQuery('');
                  setFechaDesde('');
                  setFechaHasta('');
                }}
                className="col-span-2 sm:col-span-1 sm:self-end min-h-touch-min px-3 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md select-none"
              >
                Limpiar filtros
              </button>
            )}
          </div>
        </section>

        {/* Tabs de vista */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-light-surface-muted dark:bg-dark-surface-muted">
          <button
            type="button"
            onClick={() => setTab('cronologica')}
            className={`min-h-touch-min rounded-md font-label text-label-md select-none transition-colors ${
              tab === 'cronologica'
                ? 'bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface shadow-xs'
                : 'text-slate-muted'
            }`}
          >
            Cronológica ({filteredVisits.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('resumen')}
            className={`min-h-touch-min rounded-md font-label text-label-md select-none transition-colors ${
              tab === 'resumen'
                ? 'bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface shadow-xs'
                : 'text-slate-muted'
            }`}
          >
            Resumen por Timbre ({groupedByUid.length})
          </button>
        </div>

        {/* Contenido */}
        {filteredVisits.length === 0 ? (
          <div className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[32px] text-slate-muted" aria-hidden="true">
              history
            </span>
            <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              No hay visitas registradas que coincidan con los filtros actuales.
            </p>
          </div>
        ) : tab === 'cronologica' ? (
          <div className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg divide-y divide-light-outline dark:divide-dark-outline shadow-sm">
            {filteredVisits.map((v) => (
              <div
                key={v.id}
                className="px-gutter-lg py-gutter-md flex items-start justify-between gap-gutter-md"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      {v.departamento_etiqueta}
                    </span>
                    <span className="text-slate-muted" aria-hidden="true">·</span>
                    <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
                      {getResultadoLabel(v.resultado, snapshot.configuracion)}
                    </span>
                    <span className="text-slate-muted" aria-hidden="true">·</span>
                    <span className="font-body text-body-md text-slate-muted tabular-nums">
                      Ronda #{v.ronda_numero || 1}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
                    {v.edificio_direccion || v.edificio_nombre} · {v.portero_nombre}
                    {v.usuario && v.usuario !== 'modo-libre' ? ` · ${v.usuario}` : ''}
                  </p>
                  {v.comentario && (
                    <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface select-text">
                      “{v.comentario}”
                    </p>
                  )}
                </div>
                <span className="font-label text-label-md text-slate-muted tabular-nums shrink-0">
                  {formatShortDateTime(v.fecha_hora, snapshot.configuracion.zona_horaria)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg divide-y divide-light-outline dark:divide-dark-outline shadow-sm">
            {groupedByUid.map((g) => (
              <div
                key={g.timbreUid}
                className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    {g.etiqueta}
                  </span>
                  <span className="font-body text-body-md text-slate-muted truncate">
                    {g.edificio} · {g.portero}
                  </span>
                  <span className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    Último: {getResultadoLabel(g.ultimo.resultado, snapshot.configuracion)} ·{' '}
                    {formatShortDateTime(g.ultimo.fecha_hora, snapshot.configuracion.zona_horaria)}
                  </span>
                </div>

                <div className="flex items-center gap-gutter-md shrink-0 tabular-nums text-right">
                  <div className="flex flex-col">
                    <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      {g.total}
                    </span>
                    <span className="font-label text-section-label text-slate-muted">INTENTOS</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-headline text-label-lg text-status-green">
                      {g.atendio}
                    </span>
                    <span className="font-label text-section-label text-slate-muted">ATENDIÓ</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="font-headline text-label-lg text-status-red">
                      {g.noAtendio}
                    </span>
                    <span className="font-label text-section-label text-slate-muted">NO ATEND.</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

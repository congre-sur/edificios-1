import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { IntercomGrid } from '../components/IntercomGrid';
import { calcularPrioridad, obtenerOrdenRecomendado } from '../lib/priorityEngine';
import { formatShortDateTime, getResultadoLabel } from '../lib/utils';
import type { Prioridad, ResultadoConfig } from '../types/models';

interface PredicarViewProps {
  porteroId: string;
  onBack: () => void;
}

function getResultButtonClass(color: ResultadoConfig['color']): string {
  switch (color) {
    case 'green':
      return 'bg-light-success-container dark:bg-dark-success-container border-status-green text-light-on-success-container dark:text-dark-on-success-container';
    case 'red':
      return 'bg-light-error-container dark:bg-dark-error-container border-status-red text-light-on-error-container dark:text-dark-on-error-container';
    case 'blue':
      return 'bg-light-primary-container dark:bg-dark-primary-container border-light-primary dark:border-dark-primary text-light-on-primary-container dark:text-dark-on-primary-container';
    case 'orange':
      return 'bg-light-accent-container dark:bg-dark-accent-container border-signal-orange text-light-on-accent-container dark:text-dark-on-accent-container';
    default:
      return 'bg-light-surface-muted dark:bg-dark-surface-muted border-slate-muted text-light-on-surface dark:text-dark-on-surface';
  }
}

function getPriorityDotClass(priority: Prioridad): string {
  if (priority === 'alta') return 'bg-signal-orange';
  if (priority === 'media') return 'bg-brand-blue dark:bg-dark-primary';
  return 'bg-slate-subtle';
}

export const PredicarView: React.FC<PredicarViewProps> = ({ porteroId, onBack }) => {
  const { snapshot, pendingSyncCount, registrarVisita } = useApp();

  const portero = snapshot.porteros.find((p) => p.id === porteroId);
  const edificio = portero
    ? snapshot.edificios.find((e) => e.id === portero.edificio_id)
    : undefined;

  const bells = useMemo(
    () =>
      snapshot.departamentos
        .filter((d) => d.portero_id === porteroId)
        .sort((a, b) => a.orden - b.orden),
    [snapshot.departamentos, porteroId]
  );

  const recommended = useMemo(
    () => obtenerOrdenRecomendado(bells, snapshot.configuracion),
    [bells, snapshot.configuracion]
  );

  const nextRecommended = recommended[0]?.departamento ?? bells[0] ?? null;

  const [selectedId, setSelectedId] = useState<string | null>(nextRecommended?.id ?? null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Required Nombre y Apellido gate before preaching this portero
  const [predicadorNombre, setPredicadorNombre] = useState('');
  const [predicadorApellido, setPredicadorApellido] = useState('');
  const [predicadorActivo, setPredicadorActivo] = useState<string | null>(null);
  const [predicadorError, setPredicadorError] = useState('');

  useEffect(() => {
    setPredicadorActivo(null);
    setPredicadorNombre('');
    setPredicadorApellido('');
    setPredicadorError('');
  }, [porteroId]);

  useEffect(() => {
    if (!selectedId || !bells.some((b) => b.id === selectedId)) {
      setSelectedId(nextRecommended?.id ?? null);
    }
  }, [bells, selectedId, nextRecommended?.id]);

  if (!portero || !edificio) {
    return (
      <div className="p-page-margin flex flex-col gap-gutter-md">
        <button
          type="button"
          onClick={onBack}
          className="min-h-touch-min self-start px-gutter-md rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline inline-flex items-center gap-gutter-xs font-label text-label-md"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
          <span>Volver</span>
        </button>
        <p className="font-body text-body-md text-slate-muted">Portero no encontrado.</p>
      </div>
    );
  }

  const activeBells = bells.filter((b) => b.activo && b.estado !== 'no_llamar');
  const contactedCount = activeBells.filter((b) => b.estado !== 'pendiente').length;
  const pct = activeBells.length > 0 ? Math.round((contactedCount / activeBells.length) * 100) : 0;

  const currentBell = bells.find((b) => b.id === selectedId) ?? nextRecommended;
  const currentPriority = currentBell
    ? calcularPrioridad(currentBell, snapshot.configuracion)
    : 'media';

  const activeResultados = snapshot.configuracion.resultados.filter((r) => r.activo);

  const handleUnlockPreaching = (e: React.FormEvent) => {
    e.preventDefault();
    setPredicadorError('');
    const n = predicadorNombre.trim();
    const a = predicadorApellido.trim();
    if (n.length < 2 || a.length < 2) {
      setPredicadorError('Ingresa tu nombre y apellido completos para desbloquear el portero.');
      return;
    }
    setPredicadorActivo(`${n} ${a}`);
  };

  const handleRecordResult = async (resultadoId: string) => {
    if (!currentBell || submitting || !predicadorActivo) return;
    setSubmitting(true);
    try {
      const visita = await registrarVisita({
        departamentoId: currentBell.id,
        resultado: resultadoId,
        comentario: comment,
        predicador: predicadorActivo,
      });
      if (visita) {
        setComment('');
        // Advance selection to next recommended bell (other than the one just visited if available)
        const nextCandidate = recommended.find((r) => r.departamento.id !== currentBell.id);
        if (nextCandidate) {
          setSelectedId(nextCandidate.departamento.id);
        }
      }
    } finally {
      setTimeout(() => setSubmitting(false), 600);
    }
  };

  const nextLabel = nextRecommended
    ? nextRecommended.etiqueta || nextRecommended.descripcion || 'Sin etiqueta'
    : '—';

  const currentLastText = currentBell?.ultimo_resultado
    ? `${getResultadoLabel(currentBell.ultimo_resultado, snapshot.configuracion)} · ${formatShortDateTime(
        currentBell.fecha_ultima_visita,
        snapshot.configuracion.zona_horaria
      )}${currentBell.comentarios ? ` — "${currentBell.comentarios}"` : ''}`
    : 'Sin visitas previas en este timbre';

  const priorityLabel =
    currentPriority === 'alta'
      ? 'Prioridad alta'
      : currentPriority === 'media'
        ? 'Prioridad media'
        : 'Prioridad baja';

  return (
    <div className="flex flex-col flex-1">
      {/* 1. Encabezado */}
      <header className="px-page-margin pt-gutter-lg pb-gutter-md flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-md min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Volver al edificio"
            className="min-h-touch-min min-w-[44px] p-gutter-sm rounded-full bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface border border-light-outline dark:border-dark-outline select-none inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="flex flex-col min-w-0">
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface select-none truncate">
              {edificio.direccion || edificio.nombre}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted select-none">
              {portero.nombre} · Ronda #{edificio.ronda_numero || 1}
            </p>
          </div>
        </div>

        {pendingSyncCount > 0 && (
          <div
            className="px-gutter-sm py-gutter-xs rounded-full bg-light-accent-container dark:bg-dark-accent-container text-light-on-accent-container dark:text-dark-on-accent-container font-label text-label-md tabular-nums shrink-0 select-none inline-flex items-center gap-gutter-xs"
            title="Registros pendientes offline"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              cloud_off
            </span>
            <span>{pendingSyncCount}</span>
          </div>
        )}
      </header>

      <main className="flex-1 px-page-margin flex flex-col gap-gutter-lg pb-10">
        {!predicadorActivo ? (
          <section
            aria-label="Identificación del publicador"
            className="flex-1 flex items-center justify-center py-6"
          >
            <form
              onSubmit={handleUnlockPreaching}
              className="w-full max-w-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-xl p-6 shadow-sm flex flex-col gap-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                    badge
                  </span>
                </div>
                <div className="flex flex-col">
                  <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                    ¿Quién va a predicar?
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Ingresa tu nombre y apellido para desbloquear este portero.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="predicador-nombre"
                  className="font-label text-section-label uppercase text-slate-muted"
                >
                  NOMBRE *
                </label>
                <input
                  id="predicador-nombre"
                  type="text"
                  required
                  autoFocus
                  value={predicadorNombre}
                  onChange={(e) => setPredicadorNombre(e.target.value)}
                  placeholder="Ej: María"
                  className="w-full min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="predicador-apellido"
                  className="font-label text-section-label uppercase text-slate-muted"
                >
                  APELLIDO *
                </label>
                <input
                  id="predicador-apellido"
                  type="text"
                  required
                  value={predicadorApellido}
                  onChange={(e) => setPredicadorApellido(e.target.value)}
                  placeholder="Ej: González"
                  className="w-full min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </div>

              {predicadorError && (
                <p className="font-label text-label-md text-light-error dark:text-dark-error">
                  {predicadorError}
                </p>
              )}

              <button
                type="submit"
                className="min-h-touch-min w-full px-gutter-lg rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  lock_open
                </span>
                <span>Desbloquear portero y predicar</span>
              </button>
            </form>
          </section>
        ) : (
          <>
            {/* Banner de persona que está predicando */}
            <div className="bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container rounded-lg px-gutter-md py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                  person
                </span>
                <span className="font-label text-label-md truncate">
                  Predicando: {predicadorActivo}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPredicadorActivo(null)}
                className="px-2.5 py-1 rounded bg-light-surface-card/80 dark:bg-dark-surface/60 font-label text-[12px] shrink-0"
              >
                Cambiar
              </button>
            </div>

            {/* 2. Barra de progreso de la ronda */}
        <section
          aria-label="Progreso de la ronda"
          className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-md flex flex-col gap-gutter-sm"
        >
          <div className="flex items-center justify-between font-label text-label-md tabular-nums">
            <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted select-none">
              Progreso de la ronda
            </span>
            <span className="text-light-primary dark:text-dark-primary select-none">
              {contactedCount} / {activeBells.length} contactados
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-light-primary dark:bg-dark-primary transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </section>

        {/* 3. Portero Visual */}
        <section aria-label="Portero del edificio" className="flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <span className="font-label text-section-label uppercase text-slate-muted select-none">
              PORTERO DEL EDIFICIO
            </span>
            <span className="font-body text-body-md text-slate-muted select-none tabular-nums">
              {portero.columnas} cols · {portero.filas} filas
            </span>
          </div>

          <IntercomGrid
            filas={portero.filas}
            columnas={portero.columnas}
            departamentos={bells}
            config={snapshot.configuracion}
            mode="preach"
            selectedId={currentBell?.id ?? null}
            recommendedId={nextRecommended?.id ?? null}
            onSelectBell={(id) => setSelectedId(id)}
            maxHeightClass="max-h-[42vh]"
          />

          {/* Leyenda compacta */}
          <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-xs px-gutter-xs select-none">
            <div className="flex items-center gap-gutter-xs">
              <span className="w-3 h-3 rounded-sm border-2 border-signal-orange inline-block" />
              <span className="font-body text-body-md text-slate-muted">Recomendado</span>
            </div>
            <div className="flex items-center gap-gutter-xs">
              <span className="w-3 h-3 rounded-sm border-2 border-brand-blue dark:border-dark-primary inline-block" />
              <span className="font-body text-body-md text-slate-muted">Elegido</span>
            </div>
            <div className="flex items-center gap-gutter-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-signal-orange inline-block" />
              <span className="font-body text-body-md text-slate-muted">Alta</span>
            </div>
            <div className="flex items-center gap-gutter-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-brand-blue dark:bg-dark-primary inline-block" />
              <span className="font-body text-body-md text-slate-muted">Media</span>
            </div>
            <div className="flex items-center gap-gutter-xs">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-subtle inline-block" />
              <span className="font-body text-body-md text-slate-muted">Baja</span>
            </div>
          </div>
        </section>

        {/* 4. Indicador del siguiente timbre */}
        {nextRecommended && (
          <div className="bg-light-accent-container dark:bg-dark-accent-container border border-signal-orange rounded-md px-gutter-lg py-gutter-md flex items-center gap-gutter-sm select-none">
            <span
              className="material-symbols-outlined text-[20px] text-light-accent dark:text-dark-accent shrink-0"
              aria-hidden="true"
            >
              notifications_active
            </span>
            <span className="font-label text-label-md text-light-on-accent-container dark:text-dark-on-accent-container tabular-nums">
              Siguiente timbre: {nextLabel} · Fila {nextRecommended.fila} · Columna {nextRecommended.columna}
            </span>
          </div>
        )}

        {/* 5. Tarjeta del departamento actual */}
        {currentBell && (
          <article className="bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card border border-light-outline dark:border-dark-outline rounded-xl p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex items-start justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-section-label uppercase text-slate-muted select-none">
                  DEPARTAMENTO ACTUAL
                </span>
                <h2 className="font-display text-display-md-mobile text-light-on-surface dark:text-dark-on-surface select-none">
                  {currentBell.etiqueta || currentBell.descripcion || 'Sin etiqueta'}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums select-none">
                  {currentBell.piso ? `${currentBell.piso} · ` : ''}Fila {currentBell.fila} · Columna {currentBell.columna}
                </p>
              </div>
              <span className="px-gutter-md py-gutter-xs rounded-full bg-light-accent-container dark:bg-dark-accent-container text-light-on-accent-container dark:text-dark-on-accent-container font-label text-label-md shrink-0 select-none">
                {priorityLabel}
              </span>
            </header>

            <div className="bg-light-surface dark:bg-dark-surface rounded-md p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-section-label uppercase text-slate-muted select-none">
                ÚLTIMO RESULTADO
              </span>
              <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface select-text">
                {currentLastText}
              </p>
            </div>

            {/* Botones grandes de resultado (>= 48px) */}
            <div className="grid grid-cols-2 gap-gutter-sm">
              {activeResultados.map((res, idx) => {
                const spanFull = activeResultados.length % 2 === 1 && idx === activeResultados.length - 1;
                return (
                  <button
                    key={res.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRecordResult(res.id)}
                    className={`${
                      spanFull ? 'col-span-2' : ''
                    } min-h-[48px] px-gutter-md py-gutter-md rounded-md border font-label text-label-lg select-none flex items-center justify-center gap-gutter-xs active:scale-95 transition-transform duration-100 disabled:opacity-60 ${getResultButtonClass(
                      res.color
                    )}`}
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      {res.icono || 'check_circle'}
                    </span>
                    <span className="truncate">{res.nombre}</span>
                  </button>
                );
              })}
            </div>

            {/* Campo de comentario */}
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="visit-comment"
                className="font-label text-section-label uppercase text-slate-muted select-none"
              >
                COMENTARIO OPCIONAL
              </label>
              <input
                id="visit-comment"
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ej: Pidió pasar después de las 18 hs..."
                className="w-full min-h-touch-min px-gutter-md rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface placeholder:text-slate-muted font-body text-body-md select-text focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </div>
          </article>
        )}

        {/* 6. Listado "Orden recomendado" */}
        <section aria-label="Orden recomendado" className="flex flex-col gap-gutter-sm">
          <span className="font-label text-section-label uppercase text-slate-muted select-none">
            ORDEN RECOMENDADO ({recommended.length})
          </span>
          <div className="flex flex-col gap-gutter-sm">
            {recommended.map(({ departamento: b, prioridadEfectiva, motivo }) => {
              const isSel = b.id === currentBell?.id;
              const lbl = b.etiqueta || b.descripcion || 'Sin etiqueta';
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedId(b.id)}
                  className={`w-full min-h-touch-min bg-light-surface-card dark:bg-dark-surface-card border rounded-md px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md text-left select-none transition-colors duration-100 ${
                    isSel
                      ? 'border-brand-blue dark:border-dark-primary'
                      : 'border-light-outline dark:border-dark-outline'
                  }`}
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${getPriorityDotClass(
                        prioridadEfectiva
                      )}`}
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface truncate">
                        {lbl}
                      </span>
                      <span className="font-body text-body-md text-slate-muted truncate">
                        {motivo}
                      </span>
                    </div>
                  </div>
                  <span className="font-label text-label-md text-slate-muted tabular-nums shrink-0">
                    F{b.fila}·C{b.columna}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
          </>
        )}
      </main>
    </div>
  );
};

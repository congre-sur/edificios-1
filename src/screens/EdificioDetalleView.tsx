import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { formatShortDateTime, getResultadoLabel, normalizeAddress } from '../lib/utils';
import type { EstadoEdificio, TipoNumeracion } from '../types/models';

interface EdificioDetalleViewProps {
  edificioId: string;
  onBack: () => void;
  onOpenPorteroEditor: (porteroId: string) => void;
  onOpenPredicar: (porteroId: string) => void;
}

const ESTADOS: Array<{ value: EstadoEdificio; label: string }> = [
  { value: 'sin_revisar', label: 'Sin revisar' },
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'en_proceso', label: 'En proceso' },
  { value: 'revisado', label: 'Revisado' },
  { value: 'tareas_pendientes', label: 'Tareas pendientes' },
];

export const EdificioDetalleView: React.FC<EdificioDetalleViewProps> = ({
  edificioId,
  onBack,
  onOpenPorteroEditor,
  onOpenPredicar,
}) => {
  const {
    snapshot,
    isAdmin,
    canModify,
    requireEditorAuth,
    updateEdificio,
    deleteEdificio,
    createPortero,
    reiniciarSeguimiento,
    showToast,
  } = useApp();

  const edificio = snapshot.edificios.find((e) => e.id === edificioId);
  const porteros = useMemo(
    () =>
      snapshot.porteros
        .filter((p) => p.edificio_id === edificioId)
        .sort((a, b) => a.orden - b.orden),
    [snapshot.porteros, edificioId]
  );

  const deptosEdificio = useMemo(
    () => snapshot.departamentos.filter((d) => d.edificio_id === edificioId),
    [snapshot.departamentos, edificioId]
  );

  const ultimasVisitas = useMemo(
    () =>
      snapshot.visitas
        .filter((v) => v.edificio_id === edificioId)
        .sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora))
        .slice(0, 5),
    [snapshot.visitas, edificioId]
  );

  const [comentarios, setComentarios] = useState(edificio?.comentarios ?? '');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setComentarios(edificio?.comentarios ?? '');
  }, [edificio?.id, edificio?.comentarios]);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editDireccion, setEditDireccion] = useState('');
  const [editNombre, setEditNombre] = useState('');
  const [editCiudad, setEditCiudad] = useState('');

  const [addPorteroOpen, setAddPorteroOpen] = useState(false);
  const [porteroNombre, setPorteroNombre] = useState('Portero Principal');
  const [tipoNum, setTipoNum] = useState<TipoNumeracion>('piso_departamento');
  const [columnas, setColumnas] = useState(3);
  const [filas, setFilas] = useState(4);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  if (!edificio) {
    return (
      <div className="p-page-margin flex flex-col gap-gutter-md">
        <button
          type="button"
          onClick={onBack}
          className="min-h-touch-min self-start px-gutter-md rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline inline-flex items-center gap-gutter-xs font-label text-label-md"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
          <span>Volver a Edificios</span>
        </button>
        <p className="font-body text-body-md text-slate-muted">No se encontró el edificio solicitado.</p>
      </div>
    );
  }

  const activeBells = deptosEdificio.filter((d) => d.activo && d.estado !== 'no_llamar');
  const contacted = activeBells.filter((d) => d.estado !== 'pendiente').length;
  const pct = activeBells.length > 0 ? Math.round((contacted / activeBells.length) * 100) : 0;

  const handleCommentChange = (val: string) => {
    setComentarios(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateEdificio(edificio.id, { comentarios: val });
    }, 700);
  };

  const handleOpenEdit = () => {
    requireEditorAuth(() => {
      setEditDireccion(edificio.direccion);
      setEditNombre(edificio.nombre);
      setEditCiudad(edificio.ciudad);
      setEditModalOpen(true);
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateEdificio(edificio.id, {
      direccion: editDireccion.trim() || editNombre.trim(),
      direccion_normalizada: normalizeAddress(editDireccion || editNombre),
      nombre: editNombre.trim() || editDireccion.trim(),
      ciudad: editCiudad.trim(),
    });
    setEditModalOpen(false);
    showToast('Edificio actualizado');
  };

  const handleAddPortero = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!porteroNombre.trim()) return;
    const p = await createPortero({
      edificio_id: edificio.id,
      nombre: porteroNombre,
      tipo_numeracion: tipoNum,
      columnas,
      filas,
    });
    setAddPorteroOpen(false);
    showToast('Portero creado');
    onOpenPorteroEditor(p.id);
  };

  return (
    <div className="flex flex-col flex-1">
      {/* Header */}
      <header className="px-page-margin pt-gutter-lg pb-gutter-md flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-md min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Volver a Edificios"
            className="min-h-touch-min min-w-[44px] p-gutter-sm rounded-full bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface border border-light-outline dark:border-dark-outline select-none inline-flex items-center justify-center shrink-0"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="flex flex-col min-w-0">
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface truncate">
              {edificio.direccion || edificio.nombre}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
              {edificio.nombre !== edificio.direccion ? `${edificio.nombre} · ` : ''}
              {edificio.ciudad || 'Sin ciudad'} · Ronda #{edificio.ronda_numero || 1}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenEdit}
          aria-label="Editar edificio"
          className="min-h-touch-min min-w-[44px] px-gutter-md rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md inline-flex items-center gap-gutter-xs shrink-0 select-none"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>
          <span className="hidden sm:inline">Editar</span>
        </button>
      </header>

      <main className="flex-1 px-page-margin flex flex-col gap-gutter-lg pb-8">
        {/* Estado y progreso de ronda */}
        <section className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
            <div className="flex flex-col gap-1">
              <span className="font-label text-section-label uppercase text-slate-muted">
                ESTADO DEL EDIFICIO
              </span>
              <select
                aria-label="Estado del edificio"
                value={edificio.estado}
                onChange={(e) => {
                  const val = e.target.value as EstadoEdificio;
                  requireEditorAuth(() => updateEdificio(edificio.id, { estado: val }));
                }}
                className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-label text-label-md focus:outline-none focus:ring-2 focus:ring-light-primary"
              >
                {ESTADOS.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col sm:items-end gap-1">
              <span className="font-label text-section-label uppercase text-slate-muted">
                PROGRESO RONDA #{edificio.ronda_numero || 1}
              </span>
              <span className="font-headline text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
                {contacted} / {activeBells.length} timbres ({pct}%)
              </span>
            </div>
          </div>

          <div className="w-full h-2.5 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-light-primary dark:bg-dark-primary transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        </section>

        {/* Lista de porteros */}
        <section className="flex flex-col gap-gutter-sm" aria-label="Porteros del edificio">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-section-label uppercase text-slate-muted">
              PORTEROS ({porteros.length})
            </span>
            <button
              type="button"
              onClick={() =>
                requireEditorAuth(() => {
                  setPorteroNombre(porteros.length === 0 ? 'Portero Principal' : `Portero ${porteros.length + 1}`);
                  setAddPorteroOpen(true);
                })
              }
              className="min-h-touch-min px-gutter-md rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md inline-flex items-center gap-gutter-xs select-none whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              <span>Agregar portero</span>
            </button>
          </div>

          {porteros.length === 0 ? (
            <div className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
              <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Este edificio aún no tiene porteros. Agrega un portero y genera sus timbres para empezar a predicar.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              {porteros.map((p) => {
                const bells = deptosEdificio.filter((d) => d.portero_id === p.id);
                const active = bells.filter((d) => d.activo && d.estado !== 'no_llamar');
                const done = active.filter((d) => d.estado !== 'pendiente').length;
                const pPct = active.length > 0 ? Math.round((done / active.length) * 100) : 0;

                return (
                  <article
                    key={p.id}
                    className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-md shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-gutter-xs min-w-0">
                        <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">
                          {p.nombre}
                        </h2>
                        <span className="font-body text-body-md text-slate-muted tabular-nums">
                          {p.columnas} cols × {p.filas} filas · {bells.length} timbres
                        </span>
                      </div>
                      <span className="font-label text-label-md text-light-primary dark:text-dark-primary tabular-nums shrink-0">
                        {done}/{active.length}
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-light-surface-muted dark:bg-dark-surface-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-light-primary dark:bg-dark-primary transition-all duration-200"
                        style={{ width: `${pPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() => requireEditorAuth(() => onOpenPorteroEditor(p.id))}
                        className="min-h-touch-min px-gutter-md rounded-md bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface font-label text-label-md inline-flex items-center justify-center gap-gutter-xs select-none"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">grid_view</span>
                        <span>Editar tablero</span>
                      </button>
                      <button
                        type="button"
                        disabled={bells.length === 0}
                        onClick={() => onOpenPredicar(p.id)}
                        className="min-h-touch-min px-gutter-md rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md inline-flex items-center justify-center gap-gutter-xs select-none disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">notifications_active</span>
                        <span>Predicar</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Comentarios editables con autoguardado */}
        <section className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-xs shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="ed-notas-auto"
              className="font-label text-section-label uppercase text-slate-muted select-none"
            >
              COMENTARIOS DEL EDIFICIO {canModify ? '(AUTOGUARDADO)' : '(SOLO LECTURA)'}
            </label>
            {!canModify && (
              <button
                type="button"
                onClick={() => requireEditorAuth(() => {})}
                className="font-label text-label-md text-light-primary dark:text-dark-primary"
              >
                Desbloquear edición
              </button>
            )}
          </div>
          <textarea
            id="ed-notas-auto"
            rows={3}
            readOnly={!canModify}
            value={comentarios}
            onClick={() => {
              if (!canModify) requireEditorAuth(() => {});
            }}
            onChange={(e) => {
              if (canModify) handleCommentChange(e.target.value);
            }}
            onBlur={() => {
              if (canModify && comentarios !== edificio.comentarios) {
                updateEdificio(edificio.id, { comentarios });
              }
            }}
            placeholder="Agregar notas sobre acceso, encargado o mejores horarios..."
            className="w-full px-3 py-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md select-text focus:outline-none focus:ring-2 focus:ring-light-primary"
          />
        </section>

        {/* Últimas 5 visitas */}
        <section className="flex flex-col gap-gutter-sm" aria-label="Últimas visitas">
          <span className="font-label text-section-label uppercase text-slate-muted">
            ÚLTIMAS 5 VISITAS
          </span>
          {ultimasVisitas.length === 0 ? (
            <p className="font-body text-body-md text-slate-muted">
              Todavía no hay visitas registradas en este edificio.
            </p>
          ) : (
            <div className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg divide-y divide-light-outline dark:divide-dark-outline">
              {ultimasVisitas.map((v) => (
                <div key={v.id} className="px-gutter-lg py-gutter-md flex items-start justify-between gap-gutter-md">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      {v.departamento_etiqueta} · {getResultadoLabel(v.resultado, snapshot.configuracion)}
                    </span>
                    <span className="font-body text-body-md text-slate-muted truncate">
                      {v.portero_nombre}
                      {v.comentario ? ` — "${v.comentario}"` : ''}
                    </span>
                  </div>
                  <span className="font-label text-label-md text-slate-muted tabular-nums shrink-0">
                    {formatShortDateTime(v.fecha_hora, snapshot.configuracion.zona_horaria)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Acciones protegidas */}
        <section className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2' : ''} gap-gutter-sm pt-gutter-sm`}>
          <button
            type="button"
            onClick={() => requireEditorAuth(() => setConfirmResetOpen(true))}
            className="min-h-touch-min px-gutter-lg rounded-md bg-light-accent-container dark:bg-dark-accent-container border border-signal-orange text-light-on-accent-container dark:text-dark-on-accent-container font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs select-none"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">restart_alt</span>
            <span>Reiniciar seguimiento (Nueva Ronda)</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="min-h-touch-min px-gutter-lg rounded-md bg-light-error-container dark:bg-dark-error-container border border-status-red text-light-on-error-container dark:text-dark-on-error-container font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs select-none"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>
              <span>Eliminar edificio</span>
            </button>
          )}
        </section>
      </main>

      {/* Modal Editar Edificio */}
      {editModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-t-3xl sm:rounded-xl p-6 flex flex-col gap-4">
            <h2 className="font-headline text-headline-lg">Editar edificio</h2>
            <form onSubmit={handleSaveEdit} className="flex flex-col gap-3">
              <input
                type="text"
                required
                value={editDireccion}
                onChange={(e) => setEditDireccion(e.target.value)}
                placeholder="Dirección"
                className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
              />
              <input
                type="text"
                value={editNombre}
                onChange={(e) => setEditNombre(e.target.value)}
                placeholder="Nombre"
                className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
              />
              <input
                type="text"
                value={editCiudad}
                onChange={(e) => setEditCiudad(e.target.value)}
                placeholder="Ciudad"
                className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
              />
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={() => setEditModalOpen(false)} className="min-h-touch-min rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-lg">
                  Cancelar
                </button>
                <button type="submit" className="min-h-touch-min rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Agregar Portero */}
      {addPorteroOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-t-3xl sm:rounded-xl p-6 flex flex-col gap-4">
            <h2 className="font-headline text-headline-lg">Agregar portero</h2>
            <form onSubmit={handleAddPortero} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-label text-section-label uppercase text-slate-muted">NOMBRE DEL PORTERO</label>
                <input
                  type="text"
                  required
                  value={porteroNombre}
                  onChange={(e) => setPorteroNombre(e.target.value)}
                  className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-label text-section-label uppercase text-slate-muted">NUMERACIÓN</label>
                <select
                  value={tipoNum}
                  onChange={(e) => setTipoNum(e.target.value as TipoNumeracion)}
                  className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                >
                  <option value="piso_departamento">Piso + Departamento (1A, 1B...)</option>
                  <option value="correlativa">Correlativa (1, 2, 3...)</option>
                  <option value="planta_baja">Con Planta Baja (PB A, 1A...)</option>
                  <option value="letras">Solo Letras (A, B, C...)</option>
                  <option value="personalizada">Personalizada</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="font-label text-section-label uppercase text-slate-muted">COLUMNAS</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={columnas}
                    onChange={(e) => setColumnas(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                    className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-section-label uppercase text-slate-muted">FILAS</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={filas}
                    onChange={(e) => setFilas(Math.max(1, Math.min(40, Number(e.target.value) || 1)))}
                    className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <button type="button" onClick={() => setAddPorteroOpen(false)} className="min-h-touch-min rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-lg">
                  Cancelar
                </button>
                <button type="submit" className="min-h-touch-min rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg">
                  Crear y configurar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmación Nueva Ronda */}
      {confirmResetOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-t-3xl sm:rounded-xl p-6 flex flex-col gap-4">
            <h2 className="font-headline text-headline-lg">¿Iniciar Ronda #{(edificio.ronda_numero || 1) + 1}?</h2>
            <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Se cerrará la ronda actual, los timbres activos volverán a estado Pendiente (respetando los marcados como "No llamar"), se recalcularán sus prioridades y se mezclará aleatoriamente el orden dentro de cada prioridad. El historial de visitas nunca se borra.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmResetOpen(false)} className="min-h-touch-min rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-lg">
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await reiniciarSeguimiento(edificio.id);
                  setConfirmResetOpen(false);
                }}
                className="min-h-touch-min rounded-md bg-signal-orange text-white font-label text-label-lg"
              >
                Confirmar ronda
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación Eliminar Edificio (solo administradores) */}
      {isAdmin && confirmDeleteOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-t-3xl sm:rounded-xl p-6 flex flex-col gap-4">
            <h2 className="font-headline text-headline-lg">¿Eliminar edificio?</h2>
            <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Se eliminará "{edificio.direccion || edificio.nombre}" junto con sus porteros y timbres configurados.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmDeleteOpen(false)} className="min-h-touch-min rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-lg">
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteEdificio(edificio.id);
                  setConfirmDeleteOpen(false);
                  onBack();
                }}
                className="min-h-touch-min rounded-md bg-status-red text-white font-label text-label-lg"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

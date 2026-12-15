import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { IntercomGrid } from '../components/IntercomGrid';
import type { Departamento, Prioridad, TipoNumeracion } from '../types/models';

interface PorteroEditorViewProps {
  porteroId: string;
  onBack: () => void;
  onOpenPredicar: (porteroId: string) => void;
}

export const PorteroEditorView: React.FC<PorteroEditorViewProps> = ({
  porteroId,
  onBack,
  onOpenPredicar,
}) => {
  const {
    snapshot,
    canModify,
    requireEditorAuth,
    bulkGenerateDepartamentos,
    saveIntercomLayout,
    createDepartamento,
    updateDepartamento,
    deleteDepartamento,
    deletePortero,
    showToast,
  } = useApp();

  const portero = snapshot.porteros.find((p) => p.id === porteroId);
  const edificio = portero
    ? snapshot.edificios.find((e) => e.id === portero.edificio_id)
    : undefined;

  const savedBells = useMemo(
    () =>
      snapshot.departamentos
        .filter((d) => d.portero_id === porteroId)
        .sort((a, b) => a.orden - b.orden),
    [snapshot.departamentos, porteroId]
  );

  // Draft layout state
  const [draftFilas, setDraftFilas] = useState(portero?.filas ?? 4);
  const [draftCols, setDraftCols] = useState(portero?.columnas ?? 3);
  const [draftBells, setDraftBells] = useState<Departamento[]>(savedBells);
  const [selectedBellId, setSelectedBellId] = useState<string | null>(null);
  const [placingBellId, setPlacingBellId] = useState<string | null>(null);
  const [layoutDirty, setLayoutDirty] = useState(false);

  useEffect(() => {
    if (!portero) return;
    setDraftFilas(portero.filas);
    setDraftCols(portero.columnas);

    // Auto-distribute bells that lack valid positions
    const cols = Math.max(1, portero.columnas);
    const occupied = new Set<string>();
    const positioned = savedBells.map((b) => ({ ...b }));
    for (const b of positioned) {
      if (b.fila >= 1 && b.columna >= 1 && b.columna <= cols) {
        for (let r = b.fila; r < b.fila + (b.alto || 1); r++) {
          for (let c = b.columna; c < b.columna + (b.ancho || 1); c++) {
            occupied.add(`${r}-${c}`);
          }
        }
      }
    }
    let nextRow = 1;
    let nextCol = 1;
    for (const b of positioned) {
      if (b.fila < 1 || b.columna < 1 || b.columna > cols) {
        while (occupied.has(`${nextRow}-${nextCol}`)) {
          nextCol++;
          if (nextCol > cols) {
            nextCol = 1;
            nextRow++;
          }
        }
        b.fila = nextRow;
        b.columna = nextCol;
        b.ancho = 1;
        b.alto = 1;
        occupied.add(`${nextRow}-${nextCol}`);
      }
    }
    setDraftBells(positioned);
    setLayoutDirty(false);
  }, [portero?.id, portero?.filas, portero?.columnas, savedBells]);

  // Bulk generator state
  const [genOpen, setGenOpen] = useState(savedBells.length === 0);
  const [genTipo, setGenTipo] = useState<TipoNumeracion>(
    portero?.tipo_numeracion ?? 'piso_departamento'
  );
  const [pisosInicio, setPisosInicio] = useState(1);
  const [pisosFin, setPisosFin] = useState(4);
  const [unidadesPorPiso, setUnidadesPorPiso] = useState(3);
  const [usarLetras, setUsarLetras] = useState(true);
  const [incluirPB, setIncluirPB] = useState(false);
  const [unidadesPB, setUnidadesPB] = useState(2);
  const [customText, setCustomText] = useState('PB A, PB B, 1A, 1B, 2A, 2B');

  // Individual bell add & edit
  const [newBellLabel, setNewBellLabel] = useState('');
  const [newBellPiso, setNewBellPiso] = useState('');
  const [editingBellId, setEditingBellId] = useState<string | null>(null);

  const previewLabels = useMemo(() => {
    const out: string[] = [];
    const safeStart = Math.max(1, pisosInicio);
    const safeEnd = Math.max(safeStart, Math.min(40, pisosFin));
    const safeUnits = Math.max(1, Math.min(20, unidadesPorPiso));
    if (genTipo === 'correlativa') {
      const total = (safeEnd - safeStart + 1) * safeUnits;
      for (let i = 1; i <= total; i++) out.push(`${i}`);
    } else if (genTipo === 'letras') {
      const total = (safeEnd - safeStart + 1) * safeUnits;
      for (let i = 0; i < total; i++) {
        out.push(String.fromCharCode(65 + (i % 26)) + (i >= 26 ? `${Math.floor(i / 26)}` : ''));
      }
    } else if (genTipo === 'piso_departamento' || genTipo === 'planta_baja') {
      if (genTipo === 'planta_baja' || incluirPB) {
        for (let u = 0; u < Math.max(1, unidadesPB); u++) {
          out.push(`PB ${usarLetras ? String.fromCharCode(65 + u) : u + 1}`);
        }
      }
      for (let p = safeStart; p <= safeEnd; p++) {
        for (let u = 0; u < safeUnits; u++) {
          out.push(`${p}${usarLetras ? String.fromCharCode(65 + u) : u + 1}`);
        }
      }
    } else {
      customText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => out.push(s));
    }
    return out;
  }, [genTipo, pisosInicio, pisosFin, unidadesPorPiso, usarLetras, incluirPB, unidadesPB, customText]);

  if (!portero) {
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

  if (!canModify) {
    return (
      <div className="p-page-margin flex flex-col gap-gutter-lg">
        <button
          type="button"
          onClick={onBack}
          className="min-h-touch-min self-start px-gutter-md rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline inline-flex items-center gap-gutter-xs font-label text-label-md"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
          <span>Volver al edificio</span>
        </button>
        <div className="max-w-md mx-auto w-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-xl p-6 flex flex-col items-center text-center gap-4 shadow-sm">
          <div className="w-12 h-12 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-primary dark:text-dark-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">lock</span>
          </div>
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-headline-md">Acceso requerido para editar</h2>
            <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Para editar el diseño del portero o sus timbres, ingresa con un perfil autorizado por el administrador.
            </p>
          </div>
          <button
            type="button"
            onClick={() => requireEditorAuth(() => {})}
            className="min-h-touch-min w-full px-gutter-lg rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg"
          >
            Ingresar con usuario y contraseña
          </button>
        </div>
      </div>
    );
  }

  const unplacedBells = draftBells.filter(
    (b) => b.fila < 1 || b.columna < 1 || b.fila > draftFilas || b.columna > draftCols
  );

  const selectedBell = draftBells.find((b) => b.id === selectedBellId) ?? null;

  const canFitBell = (
    bellId: string,
    targetRow: number,
    targetCol: number,
    w: number,
    h: number
  ): boolean => {
    if (targetRow < 1 || targetCol < 1) return false;
    if (targetRow + h - 1 > draftFilas || targetCol + w - 1 > draftCols) return false;
    for (const other of draftBells) {
      if (other.id === bellId || other.fila < 1 || other.columna < 1) continue;
      const oW = other.ancho || 1;
      const oH = other.alto || 1;
      const overlapX = targetCol < other.columna + oW && targetCol + w > other.columna;
      const overlapY = targetRow < other.fila + oH && targetRow + h > other.fila;
      if (overlapX && overlapY) return false;
    }
    return true;
  };

  const moveBellToCell = (bellId: string, fila: number, columna: number) => {
    const target = draftBells.find((b) => b.id === bellId);
    if (!target) return;
    const w = canFitBell(bellId, fila, columna, target.ancho || 1, target.alto || 1)
      ? target.ancho || 1
      : 1;
    const h = canFitBell(bellId, fila, columna, w, target.alto || 1)
      ? target.alto || 1
      : 1;
    if (!canFitBell(bellId, fila, columna, w, h)) {
      showToast('Espacio ocupado por otro timbre');
      return;
    }
    setDraftBells((prev) =>
      prev.map((b) => (b.id === bellId ? { ...b, fila, columna, ancho: w, alto: h } : b))
    );
    setPlacingBellId(null);
    setSelectedBellId(bellId);
    setLayoutDirty(true);
  };

  const handleEmptyCellClick = (fila: number, columna: number) => {
    if (placingBellId) {
      moveBellToCell(placingBellId, fila, columna);
    } else if (selectedBellId) {
      moveBellToCell(selectedBellId, fila, columna);
    }
  };

  const handleResizeSelected = (deltaW: number, deltaH: number) => {
    if (!selectedBell) return;
    const nextW = Math.max(1, Math.min(draftCols, (selectedBell.ancho || 1) + deltaW));
    const nextH = Math.max(1, Math.min(draftFilas, (selectedBell.alto || 1) + deltaH));
    if (!canFitBell(selectedBell.id, selectedBell.fila, selectedBell.columna, nextW, nextH)) {
      showToast('No hay espacio libre para ampliar ese timbre');
      return;
    }
    setDraftBells((prev) =>
      prev.map((b) => (b.id === selectedBell.id ? { ...b, ancho: nextW, alto: nextH } : b))
    );
    setLayoutDirty(true);
  };

  const handleRemoveFromGrid = (bellId: string) => {
    setDraftBells((prev) =>
      prev.map((b) => (b.id === bellId ? { ...b, fila: 0, columna: 0, ancho: 1, alto: 1 } : b))
    );
    setSelectedBellId(null);
    setPlacingBellId(bellId);
    setLayoutDirty(true);
  };

  const handleChangeGridSize = (deltaFilas: number, deltaCols: number) => {
    const nextFilas = Math.max(1, Math.min(40, draftFilas + deltaFilas));
    const nextCols = Math.max(1, Math.min(12, draftCols + deltaCols));

    // Relocate any bells that no longer fit to available spots or unplaced tray (keeping uid!)
    const updated = draftBells.map((b) => {
      if (b.fila < 1 || b.columna < 1) return b;
      const fits =
        b.fila + (b.alto || 1) - 1 <= nextFilas &&
        b.columna + (b.ancho || 1) - 1 <= nextCols;
      if (fits) return b;
      return { ...b, fila: 0, columna: 0, ancho: 1, alto: 1 };
    });

    setDraftFilas(nextFilas);
    setDraftCols(nextCols);
    setDraftBells(updated);
    setLayoutDirty(true);
  };

  const handleSaveLayout = () => {
    requireEditorAuth(async () => {
      await saveIntercomLayout(portero.id, draftFilas, draftCols, draftBells);
      setLayoutDirty(false);
      showToast('Diseño del portero guardado');
    });
  };

  const handleBulkGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    requireEditorAuth(async () => {
      const count = await bulkGenerateDepartamentos({
        porteroId: portero.id,
        tipo: genTipo,
        pisosInicio,
        pisosFin,
        unidadesPorPiso,
        usarLetras,
        incluirPlantaBaja: incluirPB,
        unidadesPB,
        etiquetasPersonalizadas: customText.split(/[\n,]+/),
      });
      showToast(`${count} timbres generados`);
      setGenOpen(false);
    });
  };

  return (
    <div className="flex flex-col flex-1">
      {/* Header */}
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
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface truncate">
              {portero.nombre}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
              {edificio?.direccion || edificio?.nombre || 'Edificio'} · {savedBells.length} timbres
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={savedBells.length === 0}
          onClick={() => onOpenPredicar(portero.id)}
          className="min-h-touch-min px-gutter-md rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md inline-flex items-center gap-gutter-xs shrink-0 select-none disabled:opacity-50 whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            notifications_active
          </span>
          <span>Predicar</span>
        </button>
      </header>

      <main className="flex-1 px-page-margin flex flex-col gap-gutter-lg pb-10">
        {/* Generador en bloque */}
        <section className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
          <button
            type="button"
            onClick={() => setGenOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-gutter-sm text-left select-none"
          >
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                auto_awesome_mosaic
              </span>
              <span className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                Generador masivo de timbres
              </span>
            </div>
            <span className="material-symbols-outlined text-[22px] text-slate-muted" aria-hidden="true">
              {genOpen ? 'expand_less' : 'expand_more'}
            </span>
          </button>

          {genOpen && (
            <form onSubmit={handleBulkGenerate} className="flex flex-col gap-gutter-md pt-gutter-xs border-t border-light-outline dark:border-dark-outline">
              <div className="flex flex-col gap-1">
                <label className="font-label text-section-label uppercase text-slate-muted">
                  FORMATO DE NUMERACIÓN
                </label>
                <select
                  value={genTipo}
                  onChange={(e) => setGenTipo(e.target.value as TipoNumeracion)}
                  className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                >
                  <option value="piso_departamento">Piso + Departamento (1A, 1B, 2A...)</option>
                  <option value="correlativa">Correlativa (1, 2, 3...)</option>
                  <option value="planta_baja">Con Planta Baja (PB A, PB B, 1A...)</option>
                  <option value="letras">Solo Letras (A, B, C...)</option>
                  <option value="personalizada">Personalizada (lista manual)</option>
                </select>
              </div>

              {genTipo === 'personalizada' ? (
                <div className="flex flex-col gap-1">
                  <label className="font-label text-section-label uppercase text-slate-muted">
                    ETIQUETAS SEPARADAS POR COMA O LÍNEA
                  </label>
                  <textarea
                    rows={3}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    className="w-full px-3 py-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-body text-body-md"
                  />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-gutter-sm">
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-section-label uppercase text-slate-muted">PISO DESDE</label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={pisosInicio}
                        onChange={(e) => setPisosInicio(Math.max(1, Number(e.target.value) || 1))}
                        className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-section-label uppercase text-slate-muted">PISO HASTA</label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={pisosFin}
                        onChange={(e) => setPisosFin(Math.max(1, Number(e.target.value) || 1))}
                        className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-label text-section-label uppercase text-slate-muted">POR PISO</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={unidadesPorPiso}
                        onChange={(e) => setUnidadesPorPiso(Math.max(1, Number(e.target.value) || 1))}
                        className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                      />
                    </div>
                  </div>

                  {(genTipo === 'piso_departamento' || genTipo === 'planta_baja') && (
                    <div className="flex flex-wrap items-center gap-gutter-md">
                      <label className="inline-flex items-center gap-2 font-label text-label-md select-none cursor-pointer">
                        <input
                          type="checkbox"
                          checked={usarLetras}
                          onChange={(e) => setUsarLetras(e.target.checked)}
                          className="rounded"
                        />
                        <span>Usar letras (A, B, C)</span>
                      </label>
                      <label className="inline-flex items-center gap-2 font-label text-label-md select-none cursor-pointer">
                        <input
                          type="checkbox"
                          checked={genTipo === 'planta_baja' || incluirPB}
                          disabled={genTipo === 'planta_baja'}
                          onChange={(e) => setIncluirPB(e.target.checked)}
                          className="rounded"
                        />
                        <span>Incluir Planta Baja</span>
                      </label>
                      {(genTipo === 'planta_baja' || incluirPB) && (
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={unidadesPB}
                          onChange={(e) => setUnidadesPB(Math.max(1, Number(e.target.value) || 1))}
                          aria-label="Unidades en Planta Baja"
                          className="w-20 min-h-touch-min px-2 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                        />
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Vista previa en tiempo real */}
              <div className="bg-light-surface dark:bg-dark-surface rounded-md p-gutter-md border border-light-outline dark:border-dark-outline flex flex-col gap-1">
                <span className="font-label text-label-md text-light-primary dark:text-dark-primary tabular-nums">
                  Vista previa: se crearán {previewLabels.length} timbres
                </span>
                <p className="font-body text-body-md text-slate-muted truncate">
                  {previewLabels.slice(0, 12).join(', ')}
                  {previewLabels.length > 12 ? ` ... (+${previewLabels.length - 12} más)` : ''}
                </p>
              </div>

              <button
                type="submit"
                disabled={previewLabels.length === 0}
                className="min-h-touch-min px-gutter-lg rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg select-none disabled:opacity-50"
              >
                Generar {previewLabels.length} timbres
              </button>
            </form>
          )}
        </section>

        {/* Editor de Diseño del Portero */}
        <section className="flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-col">
              <span className="font-label text-section-label uppercase text-slate-muted">
                EDITOR VISUAL DEL PORTERO
              </span>
              <span className="font-body text-body-md text-slate-muted tabular-nums">
                {draftCols} cols × {draftFilas} filas · Toca un timbre para mover o redimensionar
              </span>
            </div>

            <div className="flex items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => handleChangeGridSize(-1, 0)}
                className="min-h-[38px] px-2.5 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-md select-none"
              >
                - Fila
              </button>
              <button
                type="button"
                onClick={() => handleChangeGridSize(1, 0)}
                className="min-h-[38px] px-2.5 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-md select-none"
              >
                + Fila
              </button>
              <button
                type="button"
                onClick={() => handleChangeGridSize(0, -1)}
                className="min-h-[38px] px-2.5 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-md select-none"
              >
                - Col
              </button>
              <button
                type="button"
                onClick={() => handleChangeGridSize(0, 1)}
                className="min-h-[38px] px-2.5 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-md select-none"
              >
                + Col
              </button>
            </div>
          </div>

          {/* Bandeja de timbres sin ubicar */}
          {unplacedBells.length > 0 && (
            <div className="bg-light-accent-container dark:bg-dark-accent-container border border-signal-orange rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
              <span className="font-label text-label-md text-light-on-accent-container dark:text-dark-on-accent-container">
                Timbres sin ubicar ({unplacedBells.length}) — Toca uno y luego toca una casilla vacía:
              </span>
              <div className="flex flex-wrap gap-gutter-xs">
                {unplacedBells.map((b) => {
                  const active = placingBellId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setPlacingBellId(active ? null : b.id);
                        setSelectedBellId(null);
                      }}
                      className={`min-h-[38px] px-3 rounded-md font-label text-label-md select-none border ${
                        active
                          ? 'bg-signal-orange text-white border-signal-orange'
                          : 'bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface border-light-outline dark:border-dark-outline'
                      }`}
                    >
                      {b.etiqueta || b.descripcion || 'Sin etiqueta'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Grilla compartida en modo edición */}
          <IntercomGrid
            filas={draftFilas}
            columnas={draftCols}
            departamentos={draftBells}
            config={snapshot.configuracion}
            mode="edit"
            selectedId={selectedBellId}
            placingBellId={placingBellId}
            onSelectBell={(id) => {
              setSelectedBellId((cur) => (cur === id ? null : id));
              setPlacingBellId(null);
            }}
            onEmptyCellClick={handleEmptyCellClick}
            onDropBellToCell={moveBellToCell}
            maxHeightClass="max-h-[48vh]"
          />

          {/* Controles para el timbre seleccionado */}
          {selectedBell && selectedBell.fila >= 1 && (
            <div className="bg-light-surface-card dark:bg-dark-surface-card border border-brand-blue dark:border-dark-primary rounded-lg p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-col">
                <span className="font-headline text-label-lg">
                  {selectedBell.etiqueta || selectedBell.descripcion || 'Sin etiqueta'}
                </span>
                <span className="font-body text-body-md text-slate-muted tabular-nums">
                  Fila {selectedBell.fila} · Col {selectedBell.columna} · Tamaño {selectedBell.ancho || 1}×{selectedBell.alto || 1}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-gutter-xs">
                <button
                  type="button"
                  onClick={() => handleResizeSelected(-1, 0)}
                  className="min-h-[38px] px-2.5 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md select-none"
                >
                  Ancho -
                </button>
                <button
                  type="button"
                  onClick={() => handleResizeSelected(1, 0)}
                  className="min-h-[38px] px-2.5 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md select-none"
                >
                  Ancho +
                </button>
                <button
                  type="button"
                  onClick={() => handleResizeSelected(0, -1)}
                  className="min-h-[38px] px-2.5 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md select-none"
                >
                  Alto -
                </button>
                <button
                  type="button"
                  onClick={() => handleResizeSelected(0, 1)}
                  className="min-h-[38px] px-2.5 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md select-none"
                >
                  Alto +
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveFromGrid(selectedBell.id)}
                  className="min-h-[38px] px-2.5 rounded-md bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-label text-label-md select-none"
                >
                  Quitar del tablero
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleSaveLayout}
            className={`min-h-touch-min px-gutter-lg rounded-md font-label text-label-lg inline-flex items-center justify-center gap-gutter-xs select-none ${
              layoutDirty
                ? 'bg-signal-orange text-white shadow-sm'
                : 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">save</span>
            <span>{layoutDirty ? 'Guardar Diseño (cambios sin guardar)' : 'Guardar Diseño'}</span>
          </button>
        </section>

        {/* Agregar timbre individual */}
        <section className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
          <span className="font-label text-section-label uppercase text-slate-muted">
            AGREGAR TIMBRE INDIVIDUAL
          </span>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              requireEditorAuth(async () => {
                await createDepartamento({
                  edificio_id: portero.edificio_id,
                  portero_id: portero.id,
                  etiqueta: newBellLabel.trim(),
                  piso: newBellPiso.trim(),
                });
                setNewBellLabel('');
                setNewBellPiso('');
                showToast('Timbre agregado');
              });
            }}
            className="flex flex-col sm:flex-row gap-gutter-sm"
          >
            <input
              type="text"
              value={newBellLabel}
              onChange={(e) => setNewBellLabel(e.target.value)}
              placeholder="Etiqueta (ej: 4C o vacío)"
              className="flex-1 min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
            />
            <input
              type="text"
              value={newBellPiso}
              onChange={(e) => setNewBellPiso(e.target.value)}
              placeholder="Piso (ej: Piso 4)"
              className="sm:w-36 min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
            />
            <button
              type="submit"
              className="min-h-touch-min px-gutter-lg rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md select-none whitespace-nowrap"
            >
              + Agregar
            </button>
          </form>
        </section>

        {/* Lista de gestión individual */}
        <section className="flex flex-col gap-gutter-sm" aria-label="Gestión individual de timbres">
          <span className="font-label text-section-label uppercase text-slate-muted tabular-nums">
            LISTADO DE TIMBRES ({savedBells.length})
          </span>

          {savedBells.length === 0 ? (
            <p className="font-body text-body-md text-slate-muted">
              Usa el generador masivo o agrega un timbre individual para comenzar.
            </p>
          ) : (
            <div className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg divide-y divide-light-outline dark:divide-dark-outline">
              {savedBells.map((b) => {
                const isEditing = editingBellId === b.id;
                return (
                  <div key={b.id} className="p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <div className="flex flex-col min-w-0">
                        <span className="font-headline text-label-lg truncate">
                          {b.etiqueta || b.descripcion || 'Sin etiqueta'}
                          {!b.activo && ' (Inactivo)'}
                        </span>
                        <span className="font-body text-body-md text-slate-muted tabular-nums">
                          {b.piso ? `${b.piso} · ` : ''}F{b.fila}·C{b.columna} · Prioridad {b.prioridad}
                          {b.prioridad_manual ? ' (manual)' : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-gutter-xs shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingBellId(isEditing ? null : b.id)}
                          className="min-h-[38px] px-3 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md select-none"
                        >
                          {isEditing ? 'Cerrar' : 'Editar'}
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="pt-gutter-sm border-t border-light-outline dark:border-dark-outline grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                        <input
                          type="text"
                          value={b.etiqueta}
                          onChange={(e) => updateDepartamento(b.id, { etiqueta: e.target.value })}
                          placeholder="Etiqueta"
                          className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                        />
                        <input
                          type="text"
                          value={b.descripcion}
                          onChange={(e) => updateDepartamento(b.id, { descripcion: e.target.value })}
                          placeholder="Descripción (ej: Portería)"
                          className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                        />
                        <input
                          type="text"
                          value={b.piso}
                          onChange={(e) => updateDepartamento(b.id, { piso: e.target.value })}
                          placeholder="Piso"
                          className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                        />
                        <input
                          type="text"
                          value={b.letra}
                          onChange={(e) => updateDepartamento(b.id, { letra: e.target.value })}
                          placeholder="Letra"
                          className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                        />
                        <div className="flex items-center gap-gutter-md">
                          <label className="inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                            <input
                              type="checkbox"
                              checked={b.activo}
                              onChange={(e) => updateDepartamento(b.id, { activo: e.target.checked })}
                            />
                            <span>Activo</span>
                          </label>
                          <label className="inline-flex items-center gap-2 font-label text-label-md cursor-pointer">
                            <input
                              type="checkbox"
                              checked={b.prioridad_manual}
                              onChange={(e) =>
                                updateDepartamento(b.id, { prioridad_manual: e.target.checked })
                              }
                            />
                            <span>Prioridad manual</span>
                          </label>
                        </div>

                        {b.prioridad_manual && (
                          <select
                            value={b.prioridad}
                            onChange={(e) =>
                              updateDepartamento(b.id, { prioridad: e.target.value as Prioridad })
                            }
                            className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
                          >
                            <option value="alta">Prioridad alta</option>
                            <option value="media">Prioridad media</option>
                            <option value="baja">Prioridad baja</option>
                          </select>
                        )}

                        <input
                          type="text"
                          value={b.notas}
                          onChange={(e) => updateDepartamento(b.id, { notas: e.target.value })}
                          placeholder="Notas internas del timbre..."
                          className="sm:col-span-2 min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline select-text"
                        />

                        <div className="sm:col-span-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              requireEditorAuth(async () => {
                                await deleteDepartamento(b.id);
                                showToast('Timbre eliminado');
                              })
                            }
                            className="min-h-[38px] px-3 rounded-md bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-label text-label-md select-none"
                          >
                            Eliminar timbre
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Eliminar portero */}
        <div className="pt-2">
          <button
            type="button"
            onClick={() =>
              requireEditorAuth(async () => {
                await deletePortero(portero.id);
                showToast('Portero eliminado');
                onBack();
              })
            }
            className="min-h-touch-min px-gutter-lg rounded-md bg-light-error-container dark:bg-dark-error-container border border-status-red text-light-on-error-container dark:text-dark-on-error-container font-label text-label-md select-none"
          >
            Eliminar este portero
          </button>
        </div>
      </main>
    </div>
  );
};

import React, { useEffect, useRef } from 'react';
import type { Configuracion, Departamento, Prioridad } from '../types/models';
import { calcularPrioridad } from '../lib/priorityEngine';

interface IntercomGridProps {
  filas: number;
  columnas: number;
  departamentos: Departamento[];
  config: Configuracion;
  mode: 'preach' | 'edit';
  selectedId?: string | null;
  recommendedId?: string | null;
  placingBellId?: string | null;
  onSelectBell?: (id: string) => void;
  onEmptyCellClick?: (fila: number, columna: number) => void;
  onDropBellToCell?: (bellId: string, fila: number, columna: number) => void;
  maxHeightClass?: string;
}

function getBellStateStyle(depto: Departamento, config: Configuracion) {
  if (!depto.activo) {
    return {
      bg: 'bg-light-surface-muted dark:bg-dark-surface-muted border-dashed border-light-outline-strong dark:border-dark-outline-strong',
      borderOnly: 'border-dashed border-light-outline-strong dark:border-dark-outline-strong',
      icon: 'block',
      text: 'Inactivo',
      textColor: 'text-light-on-surface-muted dark:text-dark-on-surface-muted',
    };
  }

  switch (depto.estado) {
    case 'atendio':
      return {
        bg: 'bg-light-success-container dark:bg-dark-success-container',
        borderOnly: 'border-status-green',
        icon: 'check_circle',
        text: 'Atendió',
        textColor: 'text-light-on-success-container dark:text-dark-on-success-container',
      };
    case 'no_atendio':
      return {
        bg: 'bg-light-error-container dark:bg-dark-error-container',
        borderOnly: 'border-status-red',
        icon: 'cancel',
        text: 'No atendió',
        textColor: 'text-light-on-error-container dark:text-dark-on-error-container',
      };
    case 'no_disponible':
      return {
        bg: 'bg-light-primary-container dark:bg-dark-primary-container',
        borderOnly: 'border-light-primary dark:border-dark-primary',
        icon: 'schedule',
        text: 'No disp.',
        textColor: 'text-light-on-primary-container dark:text-dark-on-primary-container',
      };
    case 'no_llamar':
      return {
        bg: 'bg-light-surface-muted dark:bg-dark-surface-muted',
        borderOnly: 'border-slate-muted',
        icon: 'block',
        text: 'No llamar',
        textColor: 'text-light-on-surface-muted dark:text-dark-on-surface-muted',
      };
    case 'pendiente':
      return {
        bg: 'bg-light-primary-container dark:bg-dark-primary-container',
        borderOnly: 'border-light-outline dark:border-dark-outline',
        icon: 'radio_button_unchecked',
        text: 'Pendiente',
        textColor: 'text-light-on-primary-container dark:text-dark-on-primary-container',
      };
    default: {
      const custom = config.resultados.find((r) => r.id === depto.estado);
      const color = custom?.color ?? 'slate';
      const label = custom?.nombre ?? depto.estado;
      const icon = custom?.icono ?? 'more_horiz';
      if (color === 'green') {
        return {
          bg: 'bg-light-success-container dark:bg-dark-success-container',
          borderOnly: 'border-status-green',
          icon,
          text: label,
          textColor: 'text-light-on-success-container dark:text-dark-on-success-container',
        };
      }
      if (color === 'red') {
        return {
          bg: 'bg-light-error-container dark:bg-dark-error-container',
          borderOnly: 'border-status-red',
          icon,
          text: label,
          textColor: 'text-light-on-error-container dark:text-dark-on-error-container',
        };
      }
      if (color === 'orange') {
        return {
          bg: 'bg-light-accent-container dark:bg-dark-accent-container',
          borderOnly: 'border-signal-orange',
          icon,
          text: label,
          textColor: 'text-light-on-accent-container dark:text-dark-on-accent-container',
        };
      }
      if (color === 'blue') {
        return {
          bg: 'bg-light-primary-container dark:bg-dark-primary-container',
          borderOnly: 'border-light-primary dark:border-dark-primary',
          icon,
          text: label,
          textColor: 'text-light-on-primary-container dark:text-dark-on-primary-container',
        };
      }
      return {
        bg: 'bg-light-surface-muted dark:bg-dark-surface-muted',
        borderOnly: 'border-light-outline-strong dark:border-dark-outline-strong',
        icon,
        text: label,
        textColor: 'text-light-on-surface-muted dark:text-dark-on-surface-muted',
      };
    }
  }
}

function getPriorityDotClass(priority: Prioridad): string {
  if (priority === 'alta') return 'bg-signal-orange';
  if (priority === 'media') return 'bg-brand-blue dark:bg-dark-primary';
  return 'bg-slate-subtle';
}

export const IntercomGrid: React.FC<IntercomGridProps> = ({
  filas,
  columnas,
  departamentos,
  config,
  mode,
  selectedId,
  recommendedId,
  placingBellId,
  onSelectBell,
  onEmptyCellClick,
  onDropBellToCell,
  maxHeightClass = 'max-h-[42vh]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const bellRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (mode !== 'preach') return;
    const targetId = selectedId || recommendedId;
    if (targetId && bellRefs.current[targetId]) {
      bellRefs.current[targetId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'nearest',
      });
    }
  }, [selectedId, recommendedId, mode]);

  const safeRows = Math.max(1, filas);
  const safeCols = Math.max(1, columnas);

  // Build occupancy matrix
  const occupied = new Map<string, Departamento>();
  const placedBells = departamentos.filter(
    (d) =>
      d.fila >= 1 &&
      d.columna >= 1 &&
      d.fila <= safeRows &&
      d.columna <= safeCols
  );

  for (const b of placedBells) {
    const h = Math.max(1, Math.min(b.alto || 1, safeRows - b.fila + 1));
    const w = Math.max(1, Math.min(b.ancho || 1, safeCols - b.columna + 1));
    for (let r = b.fila; r < b.fila + h; r++) {
      for (let c = b.columna; c < b.columna + w; c++) {
        occupied.set(`${r}-${c}`, b);
      }
    }
  }

  const renderedIds = new Set<string>();
  const cells: React.ReactNode[] = [];

  for (let r = 1; r <= safeRows; r++) {
    for (let c = 1; c <= safeCols; c++) {
      const bell = occupied.get(`${r}-${c}`);
      if (!bell) {
        const isInteractiveEmpty = mode === 'edit' && Boolean(onEmptyCellClick);
        cells.push(
          <div
            key={`empty-${r}-${c}`}
            style={{ gridColumn: `${c} / span 1`, gridRow: `${r} / span 1` }}
            onDragOver={
              mode === 'edit'
                ? (e) => {
                    e.preventDefault();
                  }
                : undefined
            }
            onDrop={
              mode === 'edit' && onDropBellToCell
                ? (e) => {
                    e.preventDefault();
                    const bellId = e.dataTransfer.getData('text/plain');
                    if (bellId) onDropBellToCell(bellId, r, c);
                  }
                : undefined
            }
          >
            {isInteractiveEmpty ? (
              <button
                type="button"
                onClick={() => onEmptyCellClick?.(r, c)}
                aria-label={`Casilla vacía Fila ${r} Columna ${c}`}
                className={`w-full h-full min-h-[68px] rounded border border-dashed flex flex-col items-center justify-center text-slate-muted transition-colors select-none ${
                  placingBellId
                    ? 'border-signal-orange bg-light-accent-container/40 dark:bg-dark-accent-container/40 hover:bg-light-accent-container dark:hover:bg-dark-accent-container'
                    : 'border-light-outline dark:border-dark-outline opacity-60 hover:opacity-100 hover:border-light-primary dark:hover:border-dark-primary'
                }`}
              >
                <span className="text-[11px] font-label tabular-nums">
                  {placingBellId ? 'Colocar' : `F${r}·C${c}`}
                </span>
              </button>
            ) : (
              <div
                aria-hidden="true"
                className="w-full h-full min-h-[68px] rounded border border-dashed border-light-outline dark:border-dark-outline opacity-40"
              />
            )}
          </div>
        );
        continue;
      }

      if (renderedIds.has(bell.id)) continue;
      renderedIds.add(bell.id);

      const h = Math.max(1, Math.min(bell.alto || 1, safeRows - bell.fila + 1));
      const w = Math.max(1, Math.min(bell.ancho || 1, safeCols - bell.columna + 1));
      const st = getBellStateStyle(bell, config);
      const isSelected = bell.id === selectedId;
      const isRecommended = mode === 'preach' && bell.id === recommendedId;
      const effPriority = calcularPrioridad(bell, config);
      const displayLabel = bell.etiqueta || bell.descripcion || 'Sin etiqueta';

      const ringClass = isSelected
        ? 'border-2 border-brand-blue dark:border-dark-primary ring-2 ring-brand-blue/20'
        : isRecommended
          ? 'border-2 border-signal-orange'
          : `border ${st.borderOnly}`;

      cells.push(
        <button
          key={bell.id}
          ref={(el) => {
            bellRefs.current[bell.id] = el;
          }}
          type="button"
          draggable={mode === 'edit'}
          onDragStart={
            mode === 'edit'
              ? (e) => {
                  e.dataTransfer.setData('text/plain', bell.id);
                }
              : undefined
          }
          onClick={() => onSelectBell?.(bell.id)}
          style={{
            gridColumn: `${bell.columna} / span ${w}`,
            gridRow: `${bell.fila} / span ${h}`,
          }}
          className={`relative min-h-[68px] rounded p-gutter-sm flex flex-col items-start justify-between text-left select-none transition-colors duration-100 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-orange ${st.bg} ${ringClass}`}
        >
          {isSelected && (
            <span className="absolute top-0 left-0 right-0 h-1 bg-signal-orange" aria-hidden="true" />
          )}
          <div className="w-full flex items-center justify-between gap-gutter-xs">
            <span className={`font-headline text-label-lg truncate ${st.textColor}`}>
              {displayLabel}
            </span>
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${getPriorityDotClass(effPriority)}`}
              title={`Prioridad ${effPriority}`}
            />
          </div>
          <div className={`flex items-center gap-gutter-xs max-w-full ${st.textColor}`}>
            <span className="material-symbols-outlined text-[14px] shrink-0" aria-hidden="true">
              {st.icon}
            </span>
            <span className="font-label text-label-md truncate">
              {mode === 'edit' && (w > 1 || h > 1) ? `${w}×${h} · ${st.text}` : st.text}
            </span>
          </div>
        </button>
      );
    }
  }

  return (
    <div
      ref={containerRef}
      className={`bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-xl p-gutter-md shadow-sm ${maxHeightClass} overflow-auto`}
    >
      <div
        className="grid gap-gutter-sm min-w-[240px]"
        style={{
          gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))`,
        }}
      >
        {cells}
      </div>
    </div>
  );
};

import type {
  Configuracion,
  Departamento,
  Edificio,
  Prioridad,
  Ronda,
} from '../types/models';
import { generateSafeId, getResultadoLabel, nowUtcIso } from './utils';

const PRIORITY_WEIGHT: Record<Prioridad, number> = {
  alta: 1,
  media: 2,
  baja: 3,
};

/**
 * Calcula la prioridad automática de un timbre según las reglas de negocio:
 * - Si prioridad_manual === true, respeta siempre la prioridad fijada manualmente.
 * - Si no es manual:
 *   - no_llamar -> baja
 *   - no_atendio -> alta
 *   - atendio -> baja
 *   - Sin resultado o estado === 'pendiente' (sin ultimo_resultado) -> media
 *   - Cualquier otro resultado -> config.prioridad_resultados[ultimo_resultado] ?? 'media'
 */
export function calcularPrioridad(
  depto: Pick<Departamento, 'prioridad' | 'prioridad_manual' | 'ultimo_resultado' | 'estado'>,
  config: Configuracion
): Prioridad {
  if (depto.prioridad_manual) {
    return depto.prioridad;
  }

  const ultimo = depto.ultimo_resultado;
  if (!ultimo) {
    return 'media';
  }
  if (ultimo === 'no_llamar' || ultimo === 'atendio') {
    return 'baja';
  }
  if (ultimo === 'no_atendio') {
    return 'alta';
  }
  if (ultimo === 'pendiente') {
    return 'media';
  }

  const fromMap = config.prioridad_resultados[ultimo];
  if (fromMap) return fromMap;

  const fromRes = config.resultados.find((r) => r.id === ultimo)?.prioridad;
  return fromRes ?? 'media';
}

export function generarMotivo(depto: Departamento, config: Configuracion): string {
  if (depto.prioridad_manual) {
    return `Prioridad manual (${depto.prioridad})`;
  }
  if (depto.ultimo_resultado === 'no_atendio') {
    return 'No atendió la última vez';
  }
  if (depto.ultimo_resultado === 'atendio') {
    return 'Ya atendió';
  }
  if (depto.ultimo_resultado === 'no_disponible') {
    return 'No disponible anteriormente';
  }
  if (depto.estado === 'pendiente' && !depto.ultimo_resultado) {
    return 'Pendiente en esta ronda';
  }
  if (depto.ultimo_resultado) {
    return `Último: ${getResultadoLabel(depto.ultimo_resultado, config)}`;
  }
  return 'Pendiente en esta ronda';
}

export interface RecomendadoItem {
  departamento: Departamento;
  prioridadEfectiva: Prioridad;
  motivo: string;
}

/**
 * Orden recomendado de llamada:
 * - Filtra activo === true AND estado !== 'no_llamar' AND ultimo_resultado !== 'no_llamar'
 * - Prioriza pendientes en la ronda actual antes que los ya contactados en esta ronda
 * - Ordena por prioridad: alta (1) -> media (2) -> baja (3)
 * - Desempata por `orden` ascendente
 */
export function obtenerOrdenRecomendado(
  departamentos: Departamento[],
  config: Configuracion
): RecomendadoItem[] {
  return departamentos
    .filter(
      (d) =>
        d.activo &&
        d.estado !== 'no_llamar' &&
        d.ultimo_resultado !== 'no_llamar'
    )
    .map((d) => ({
      departamento: d,
      prioridadEfectiva: calcularPrioridad(d, config),
      motivo: generarMotivo(d, config),
    }))
    .sort((a, b) => {
      const aPending = a.departamento.estado === 'pendiente' ? 0 : 1;
      const bPending = b.departamento.estado === 'pendiente' ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;

      const pa = PRIORITY_WEIGHT[a.prioridadEfectiva] ?? 2;
      const pb = PRIORITY_WEIGHT[b.prioridadEfectiva] ?? 2;
      if (pa !== pb) return pa - pb;

      if (a.departamento.orden !== b.departamento.orden) {
        return a.departamento.orden - b.departamento.orden;
      }
      return (
        a.departamento.fila * 100 +
        a.departamento.columna -
        (b.departamento.fila * 100 + b.departamento.columna)
      );
    });
}

export function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface NuevaRondaResult {
  edificioActualizado: Edificio;
  rondaCerrada: Ronda | null;
  nuevaRonda: Ronda;
  departamentosActualizados: Departamento[];
}

/**
 * Reiniciar seguimiento (Nueva Ronda):
 * - Cierra ronda abierta actual (fin = now, guardar contactados)
 * - Incrementa edificio.ronda_numero + 1 y actualiza ronda_inicio
 * - Crea nueva ronda abierta
 * - Resetea estado = 'pendiente' excepto no_llamar / inactivos
 * - Recalcula prioridad desde ultimo_resultado histórico
 * - Fisher-Yates shuffle dentro de cada grupo de prioridad y reasigna orden 1..N
 * - Nunca toca el historial inmutable de visitas
 */
export function prepararNuevaRonda(
  edificio: Edificio,
  departamentosEdificio: Departamento[],
  rondasEdificio: Ronda[],
  config: Configuracion
): NuevaRondaResult {
  const now = nowUtcIso();
  const activos = departamentosEdificio.filter((d) => d.activo);
  const contactadosPrevios = activos.filter(
    (d) => d.estado !== 'pendiente' && d.estado !== 'no_llamar'
  ).length;

  const rondaAbierta = rondasEdificio.find((r) => r.estado === 'abierta') ?? null;
  const rondaCerrada: Ronda | null = rondaAbierta
    ? {
        ...rondaAbierta,
        estado: 'cerrada',
        fin: now,
        total_timbres: activos.length,
        contactados: contactadosPrevios,
      }
    : null;

  const nextNumero = (edificio.ronda_numero ?? 0) + 1;

  const nuevaRonda: Ronda = {
    id: generateSafeId('ronda'),
    edificio_id: edificio.id,
    numero: nextNumero,
    inicio: now,
    fin: null,
    estado: 'abierta',
    total_timbres: activos.length,
    contactados: 0,
  };

  const resetDepartamentos = departamentosEdificio.map((d) => {
    const isExcluded = !d.activo || d.estado === 'no_llamar' || d.ultimo_resultado === 'no_llamar';
    const nextEstado = isExcluded ? d.estado : 'pendiente';
    const nextPrioridad = calcularPrioridad(
      {
        ...d,
        estado: nextEstado,
      },
      config
    );
    return {
      ...d,
      estado: nextEstado,
      prioridad: nextPrioridad,
      updated_at: now,
    };
  });

  const alta = fisherYatesShuffle(resetDepartamentos.filter((d) => d.prioridad === 'alta'));
  const media = fisherYatesShuffle(resetDepartamentos.filter((d) => d.prioridad === 'media'));
  const baja = fisherYatesShuffle(resetDepartamentos.filter((d) => d.prioridad === 'baja'));

  const reordered = [...alta, ...media, ...baja].map((d, idx) => ({
    ...d,
    orden: idx + 1,
  }));

  const edificioActualizado: Edificio = {
    ...edificio,
    ronda_numero: nextNumero,
    ronda_inicio: now,
    estado: activos.length > 0 ? 'pendiente' : edificio.estado,
    updated_at: now,
  };

  return {
    edificioActualizado,
    rondaCerrada,
    nuevaRonda,
    departamentosActualizados: reordered,
  };
}

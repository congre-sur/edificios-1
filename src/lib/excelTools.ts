import * as XLSX from 'xlsx';
import type {
  AppDataSnapshot,
  AuditoriaCambio,
  Configuracion,
  Departamento,
  Edificio,
  Importacion,
  Portero,
  Visita,
} from '../types/models';
import {
  formatDateOnly,
  formatTimeOnly,
  generateSafeId,
  generateUUID,
  normalizeAddress,
  nowUtcIso,
} from './utils';
import { calcularPrioridad } from './priorityEngine';

export function downloadTextFile(content: string, filename: string, mime = 'text/csv;charset=utf-8;') {
  const bom = mime.includes('csv') ? '\uFEFF' : '';
  const blob = new Blob([bom + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: unknown): string {
  const s = val == null ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function objectsToCsv<T extends object>(rows: T[], headers?: string[]): string {
  if (rows.length === 0) return '';
  const keys = headers ?? Object.keys(rows[0]);
  const head = keys.map(escapeCsvCell).join(',');
  const body = rows.map((row) => {
    const rec = row as Record<string, unknown>;
    return keys.map((k) => escapeCsvCell(rec[k])).join(',');
  });
  return [head, ...body].join('\r\n');
}

export function exportFullJsonBackup(snapshot: AppDataSnapshot) {
  const json = JSON.stringify(snapshot, null, 2);
  const stamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(json, `predicacion-edificios-respaldo-${stamp}.json`, 'application/json;charset=utf-8;');
}

export function exportFilteredVisitsCsv(visitas: Visita[], config: Configuracion) {
  const rows = visitas.map((v) => ({
    Fecha: formatDateOnly(v.fecha_hora, config.zona_horaria),
    Hora: formatTimeOnly(v.fecha_hora, config.zona_horaria),
    Edificio: v.edificio_nombre || v.edificio_direccion,
    Direccion: v.edificio_direccion,
    Portero: v.portero_nombre,
    Timbre: v.departamento_etiqueta,
    Timbre_UID: v.timbre_uid,
    Resultado: v.resultado,
    Comentario: v.comentario,
    Ronda: v.ronda_numero,
    Origen: v.origen,
    Fecha_UTC: v.fecha_hora,
  }));
  const csv = objectsToCsv(rows);
  const stamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(csv || 'Fecha,Hora,Edificio,Direccion,Portero,Timbre,Timbre_UID,Resultado,Comentario,Ronda,Origen,Fecha_UTC\r\n', `historial-visitas-${stamp}.csv`);
}

export function exportAdminAuditCsv(logs: AuditoriaCambio[]) {
  const rows = logs.map((l) => ({
    Dia: l.fecha_dia,
    Hora: l.hora_local,
    Tipo: l.tipo_evento,
    Accion: l.accion,
    Predicador: l.predicador || '',
    Edificio: l.edificio_direccion || l.edificio_nombre,
    Portero: l.portero_nombre,
    Timbre: l.departamento_etiqueta,
    Resultado: l.resultado,
    Detalle: l.detalle,
    Usuario: l.actor_email || l.actor_uid,
    Fecha_UTC: l.fecha_hora,
  }));
  const csv = objectsToCsv(rows);
  const stamp = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    csv || 'Dia,Hora,Tipo,Accion,Predicador,Edificio,Portero,Timbre,Resultado,Detalle,Usuario,Fecha_UTC\r\n',
    `auditoria-admin-${stamp}.csv`
  );
}

function normalizeHeaderKey(h: string): string {
  const clean = normalizeAddress(h).replace(/[^a-z0-9]/g, '');
  if (['edificio', 'nombreedificio', 'torre'].includes(clean)) return 'edificio';
  if (['direccion', 'domicilio', 'calle'].includes(clean)) return 'direccion';
  if (['portero', 'panel', 'entrada'].includes(clean)) return 'portero';
  if (['timbre', 'departamento', 'dpto', 'depto', 'unidad', 'etiqueta'].includes(clean)) return 'timbre';
  if (['resultado', 'estado', 'respuesta'].includes(clean)) return 'resultado';
  if (['fecha', 'dia'].includes(clean)) return 'fecha';
  if (['hora', 'horario'].includes(clean)) return 'hora';
  if (['comentario', 'comentarios', 'nota', 'notas', 'observacion'].includes(clean)) return 'comentario';
  return clean;
}

function normalizeResultadoValue(raw: string): string {
  const norm = normalizeAddress(raw);
  if (!norm) return 'pendiente';
  if (norm.includes('no atend') || norm.includes('ausente') || norm.includes('no contest')) return 'no_atendio';
  if (norm.includes('atend') || norm.includes('respond')) return 'atendio';
  if (norm.includes('no dispon')) return 'no_disponible';
  if (norm.includes('no llamar') || norm.includes('rechaz') || norm.includes('no pasar')) return 'no_llamar';
  if (norm.includes('pend')) return 'pendiente';
  if (norm === 'otro') return 'otro';
  return norm.replace(/\s+/g, '_').slice(0, 40);
}

export interface ParsedImportPreview {
  archivo: string;
  hoja: string;
  totalRows: number;
  rows: Array<{
    edificio: string;
    direccion: string;
    portero: string;
    timbre: string;
    resultado: string;
    fechaUtc: string;
    comentario: string;
    importKey: string;
  }>;
  missingEdificios: string[];
  missingPorteros: string[];
  missingTimbres: string[];
  duplicateKeys: number;
  errorCount: number;
}

export async function parseImportFile(
  file: File,
  existing: AppDataSnapshot
): Promise<ParsedImportPreview> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0] ?? 'Hoja1';
  const sheet = wb.Sheets[sheetName];
  const rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const existingKeys = new Set(existing.visitas.map((v) => v.import_key).filter(Boolean));
  const missingEdificioSet = new Set<string>();
  const missingPorteroSet = new Set<string>();
  const missingTimbreSet = new Set<string>();

  let duplicateKeys = 0;
  let errorCount = 0;
  const parsedRows: ParsedImportPreview['rows'] = [];

  for (const raw of rawObjects) {
    const mapped: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      const nk = normalizeHeaderKey(k);
      if (v instanceof Date) {
        mapped[nk] = v.toISOString();
      } else {
        mapped[nk] = String(v ?? '').trim();
      }
    }

    const edificio = mapped.edificio || mapped.direccion || '';
    const direccion = mapped.direccion || mapped.edificio || '';
    const portero = mapped.portero || 'Principal';
    const timbre = mapped.timbre || '';
    const resultado = normalizeResultadoValue(mapped.resultado || '');
    const comentario = mapped.comentario || '';

    if (!edificio || !timbre) {
      errorCount++;
      continue;
    }

    let fechaUtc = nowUtcIso();
    if (mapped.fecha) {
      const candidate = mapped.hora ? `${mapped.fecha} ${mapped.hora}` : mapped.fecha;
      const d = new Date(candidate);
      if (!Number.isNaN(d.getTime())) {
        fechaUtc = d.toISOString();
      }
    }

    const importKey = normalizeAddress(`${edificio}|${portero}|${timbre}|${fechaUtc.slice(0, 16)}|${resultado}`);
    if (existingKeys.has(importKey)) {
      duplicateKeys++;
      continue;
    }

    const foundEd = existing.edificios.find(
      (e) =>
        normalizeAddress(e.nombre) === normalizeAddress(edificio) ||
        normalizeAddress(e.direccion) === normalizeAddress(direccion)
    );
    if (!foundEd) {
      missingEdificioSet.add(edificio);
      missingPorteroSet.add(`${edificio} · ${portero}`);
      missingTimbreSet.add(`${edificio} · ${portero} · ${timbre}`);
    } else {
      const foundPort = existing.porteros.find(
        (p) => p.edificio_id === foundEd.id && normalizeAddress(p.nombre) === normalizeAddress(portero)
      );
      if (!foundPort) {
        missingPorteroSet.add(`${edificio} · ${portero}`);
        missingTimbreSet.add(`${edificio} · ${portero} · ${timbre}`);
      } else {
        const foundBell = existing.departamentos.find(
          (d) =>
            d.portero_id === foundPort.id &&
            normalizeAddress(d.etiqueta) === normalizeAddress(timbre)
        );
        if (!foundBell) {
          missingTimbreSet.add(`${edificio} · ${portero} · ${timbre}`);
        }
      }
    }

    parsedRows.push({
      edificio,
      direccion,
      portero,
      timbre,
      resultado,
      fechaUtc,
      comentario,
      importKey,
    });
  }

  return {
    archivo: file.name,
    hoja: sheetName,
    totalRows: rawObjects.length,
    rows: parsedRows,
    missingEdificios: Array.from(missingEdificioSet),
    missingPorteros: Array.from(missingPorteroSet),
    missingTimbres: Array.from(missingTimbreSet),
    duplicateKeys,
    errorCount,
  };
}

export function applyParsedImport(
  preview: ParsedImportPreview,
  snapshot: AppDataSnapshot,
  createMissing: boolean,
  userEmail: string
): {
  newSnapshot: AppDataSnapshot;
  audit: Importacion;
  importedCount: number;
  omittedCount: number;
} {
  const now = nowUtcIso();
  const edificios = [...snapshot.edificios];
  const porteros = [...snapshot.porteros];
  const departamentos = [...snapshot.departamentos];
  const visitas = [...snapshot.visitas];

  let createdEdificios = 0;
  let createdPorteros = 0;
  let createdTimbres = 0;
  let importedCount = 0;
  let omittedCount = preview.duplicateKeys;

  for (const row of preview.rows) {
    let ed = edificios.find(
      (e) =>
        normalizeAddress(e.nombre) === normalizeAddress(row.edificio) ||
        normalizeAddress(e.direccion) === normalizeAddress(row.direccion)
    );
    if (!ed) {
      if (!createMissing) {
        omittedCount++;
        continue;
      }
      ed = {
        id: generateSafeId('ed'),
        nombre: row.edificio,
        direccion: row.direccion,
        direccion_normalizada: normalizeAddress(row.direccion),
        ciudad: snapshot.configuracion.ciudad,
        estado: 'en_proceso',
        ultima_visita: row.fechaUtc,
        ronda_inicio: now,
        ronda_numero: 1,
        comentarios: '',
        updated_at: now,
      };
      edificios.push(ed);
      createdEdificios++;
    }

    let port = porteros.find(
      (p) => p.edificio_id === ed!.id && normalizeAddress(p.nombre) === normalizeAddress(row.portero)
    );
    if (!port) {
      if (!createMissing) {
        omittedCount++;
        continue;
      }
      port = {
        id: generateSafeId('por'),
        edificio_id: ed.id,
        nombre: row.portero,
        tipo_numeracion: 'personalizada',
        cantidad_timbres: 0,
        columnas: 3,
        filas: 3,
        comentarios: '',
        orden: porteros.filter((p) => p.edificio_id === ed!.id).length + 1,
        updated_at: now,
      };
      porteros.push(port);
      createdPorteros++;
    }

    let bell = departamentos.find(
      (d) =>
        d.portero_id === port!.id &&
        normalizeAddress(d.etiqueta) === normalizeAddress(row.timbre)
    );
    if (!bell) {
      if (!createMissing) {
        omittedCount++;
        continue;
      }
      const existingInPortero = departamentos.filter((d) => d.portero_id === port!.id);
      const idx = existingInPortero.length;
      const cols = port.columnas || 3;
      const fila = Math.floor(idx / cols) + 1;
      const col = (idx % cols) + 1;
      if (fila > port.filas) {
        port.filas = fila;
      }
      bell = {
        id: generateSafeId('dep'),
        uid: generateUUID(),
        edificio_id: ed.id,
        portero_id: port.id,
        etiqueta: row.timbre,
        descripcion: '',
        piso: '',
        letra: '',
        notas: '',
        activo: true,
        fila,
        columna: col,
        ancho: 1,
        alto: 1,
        prioridad: 'media',
        prioridad_manual: false,
        orden: idx + 1,
        estado: row.resultado,
        ultimo_resultado: row.resultado,
        fecha_ultima_visita: row.fechaUtc,
        comentarios: row.comentario,
        updated_at: now,
      };
      bell.prioridad = calcularPrioridad(bell, snapshot.configuracion);
      departamentos.push(bell);
      port.cantidad_timbres = existingInPortero.length + 1;
      createdTimbres++;
    } else {
      bell.ultimo_resultado = row.resultado;
      bell.estado = row.resultado;
      bell.fecha_ultima_visita = row.fechaUtc;
      bell.prioridad = calcularPrioridad(bell, snapshot.configuracion);
      if (row.comentario) bell.comentarios = row.comentario;
      bell.updated_at = now;
    }

    const visita: Visita = {
      id: generateSafeId('vis'),
      edificio_id: ed.id,
      edificio_nombre: ed.nombre,
      edificio_direccion: ed.direccion,
      portero_id: port.id,
      portero_nombre: port.nombre,
      departamento_id: bell.id,
      timbre_uid: bell.uid,
      departamento_etiqueta: bell.etiqueta || bell.descripcion || 'Sin etiqueta',
      resultado: row.resultado,
      comentario: row.comentario,
      fecha_hora: row.fechaUtc,
      fecha: formatDateOnly(row.fechaUtc, snapshot.configuracion.zona_horaria),
      hora: formatTimeOnly(row.fechaUtc, snapshot.configuracion.zona_horaria),
      zona_horaria: snapshot.configuracion.zona_horaria,
      ronda_inicio: ed.ronda_inicio,
      ronda_numero: ed.ronda_numero,
      usuario: userEmail || 'local',
      origen: 'importacion',
      import_key: row.importKey,
      cambios: null,
    };
    visitas.unshift(visita);
    importedCount++;
  }

  const audit: Importacion = {
    id: generateSafeId('imp'),
    archivo: preview.archivo,
    hoja: preview.hoja,
    filas: preview.totalRows,
    importados: importedCount,
    omitidos: omittedCount,
    errores: preview.errorCount,
    creados: {
      edificios: createdEdificios,
      porteros: createdPorteros,
      departamentos: createdTimbres,
    },
    detalle: `Importados: ${importedCount}, Omitidos: ${omittedCount}, Errores: ${preview.errorCount}`,
    usuario: userEmail || 'local',
    fecha: now,
  };

  return {
    newSnapshot: {
      ...snapshot,
      edificios,
      porteros,
      departamentos,
      visitas,
      importaciones: [audit, ...snapshot.importaciones],
    },
    audit,
    importedCount,
    omittedCount,
  };
}

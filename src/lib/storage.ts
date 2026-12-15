import { get, set } from 'idb-keyval';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { createDefaultConfig, isAdminEmail, nowUtcIso, sanitizeStr } from './utils';
import type {
  AppDataSnapshot,
  AuditoriaCambio,
  Configuracion,
  Departamento,
  Edificio,
  Importacion,
  PerfilEditor,
  Portero,
  Ronda,
  SyncOperation,
  Visita,
} from '../types/models';

const SNAPSHOT_KEY = 'pe_app_snapshot_v1';
const SYNC_QUEUE_KEY = 'pe_sync_queue_v1';

export function createEmptySnapshot(): AppDataSnapshot {
  return {
    configuracion: createDefaultConfig(),
    edificios: [],
    porteros: [],
    departamentos: [],
    visitas: [],
    rondas: [],
    importaciones: [],
    auditoria_cambios: [],
    perfiles_editores: [],
  };
}

export async function loadLocalSnapshot(): Promise<AppDataSnapshot> {
  try {
    const saved = await get<AppDataSnapshot>(SNAPSHOT_KEY);
    if (!saved) {
      const empty = createEmptySnapshot();
      await set(SNAPSHOT_KEY, empty);
      return empty;
    }
    const cfg = saved.configuracion ?? createDefaultConfig();
    if (!cfg.ciudad || cfg.ciudad === 'Salta') {
      cfg.ciudad = 'Santa Rosa';
    }
    return {
      configuracion: cfg,
      edificios: Array.isArray(saved.edificios) ? saved.edificios : [],
      porteros: Array.isArray(saved.porteros) ? saved.porteros : [],
      departamentos: Array.isArray(saved.departamentos) ? saved.departamentos : [],
      visitas: Array.isArray(saved.visitas) ? saved.visitas : [],
      rondas: Array.isArray(saved.rondas) ? saved.rondas : [],
      importaciones: Array.isArray(saved.importaciones) ? saved.importaciones : [],
      auditoria_cambios: Array.isArray(saved.auditoria_cambios) ? saved.auditoria_cambios : [],
      perfiles_editores: Array.isArray(saved.perfiles_editores) ? saved.perfiles_editores : [],
    };
  } catch {
    return createEmptySnapshot();
  }
}

export async function saveLocalSnapshot(snapshot: AppDataSnapshot): Promise<void> {
  await set(SNAPSHOT_KEY, snapshot);
}

export async function loadSyncQueue(): Promise<SyncOperation[]> {
  try {
    const q = await get<SyncOperation[]>(SYNC_QUEUE_KEY);
    return Array.isArray(q) ? q : [];
  } catch {
    return [];
  }
}

export async function saveSyncQueue(queue: SyncOperation[]): Promise<void> {
  await set(SYNC_QUEUE_KEY, queue);
}

export async function enqueueSyncOperations(ops: SyncOperation[]): Promise<SyncOperation[]> {
  const existing = await loadSyncQueue();
  const next = [...existing, ...ops];
  await saveSyncQueue(next);
  return next;
}

function sanitizePayloadForCollection(
  col: SyncOperation['collection'],
  raw: Record<string, unknown>,
  activeUid?: string
): Record<string, unknown> {
  const now = nowUtcIso();
  switch (col) {
    case 'configuracion': {
      const c = raw as unknown as Configuracion;
      return {
        id: sanitizeStr(c.id || 'default', 64),
        nombre_app: sanitizeStr(c.nombre_app, 120),
        ciudad: sanitizeStr(c.ciudad, 120),
        zona_horaria: sanitizeStr(c.zona_horaria || 'America/Argentina/Salta', 80),
        pin_hash: sanitizeStr(c.pin_hash, 128),
        resultados: Array.isArray(c.resultados) ? c.resultados.slice(0, 30) : [],
        prioridad_resultados: c.prioridad_resultados ?? {},
        updated_at: sanitizeStr(c.updated_at || now, 64),
      };
    }
    case 'edificios': {
      const e = raw as unknown as Edificio;
      return {
        id: sanitizeStr(e.id, 128),
        nombre: sanitizeStr(e.nombre, 160),
        direccion: sanitizeStr(e.direccion, 240),
        direccion_normalizada: sanitizeStr(e.direccion_normalizada, 240),
        ciudad: sanitizeStr(e.ciudad, 120),
        estado: e.estado,
        ultima_visita: e.ultima_visita ? sanitizeStr(e.ultima_visita, 64) : null,
        ronda_inicio: e.ronda_inicio ? sanitizeStr(e.ronda_inicio, 64) : null,
        ronda_numero: Number(e.ronda_numero ?? 0),
        comentarios: sanitizeStr(e.comentarios, 2000),
        updated_at: sanitizeStr(e.updated_at || now, 64),
      };
    }
    case 'porteros': {
      const p = raw as unknown as Portero;
      return {
        id: sanitizeStr(p.id, 128),
        edificio_id: sanitizeStr(p.edificio_id, 128),
        nombre: sanitizeStr(p.nombre, 120),
        tipo_numeracion: p.tipo_numeracion,
        cantidad_timbres: Number(p.cantidad_timbres ?? 0),
        columnas: Math.max(1, Math.min(24, Number(p.columnas ?? 2))),
        filas: Math.max(1, Math.min(60, Number(p.filas ?? 3))),
        comentarios: sanitizeStr(p.comentarios, 2000),
        orden: Number(p.orden ?? 1),
        updated_at: sanitizeStr(p.updated_at || now, 64),
      };
    }
    case 'departamentos': {
      const d = raw as unknown as Departamento;
      return {
        id: sanitizeStr(d.id, 128),
        uid: sanitizeStr(d.uid, 128),
        edificio_id: sanitizeStr(d.edificio_id, 128),
        portero_id: sanitizeStr(d.portero_id, 128),
        etiqueta: sanitizeStr(d.etiqueta, 60),
        descripcion: sanitizeStr(d.descripcion, 120),
        piso: sanitizeStr(d.piso, 40),
        letra: sanitizeStr(d.letra, 20),
        notas: sanitizeStr(d.notas, 1000),
        activo: Boolean(d.activo),
        fila: Math.max(1, Math.min(60, Number(d.fila ?? 1))),
        columna: Math.max(1, Math.min(24, Number(d.columna ?? 1))),
        ancho: Math.max(1, Math.min(24, Number(d.ancho ?? 1))),
        alto: Math.max(1, Math.min(60, Number(d.alto ?? 1))),
        prioridad: d.prioridad,
        prioridad_manual: Boolean(d.prioridad_manual),
        orden: Number(d.orden ?? 1),
        estado: sanitizeStr(d.estado || 'pendiente', 60),
        ultimo_resultado: d.ultimo_resultado ? sanitizeStr(d.ultimo_resultado, 60) : null,
        fecha_ultima_visita: d.fecha_ultima_visita ? sanitizeStr(d.fecha_ultima_visita, 64) : null,
        comentarios: sanitizeStr(d.comentarios, 1000),
        updated_at: sanitizeStr(d.updated_at || now, 64),
      };
    }
    case 'visitas': {
      const v = raw as unknown as Visita;
      return {
        id: sanitizeStr(v.id, 128),
        edificio_id: sanitizeStr(v.edificio_id, 128),
        edificio_nombre: sanitizeStr(v.edificio_nombre, 160),
        edificio_direccion: sanitizeStr(v.edificio_direccion, 240),
        portero_id: sanitizeStr(v.portero_id, 128),
        portero_nombre: sanitizeStr(v.portero_nombre, 120),
        departamento_id: sanitizeStr(v.departamento_id, 128),
        timbre_uid: sanitizeStr(v.timbre_uid, 128),
        departamento_etiqueta: sanitizeStr(v.departamento_etiqueta, 60),
        resultado: sanitizeStr(v.resultado, 60),
        comentario: sanitizeStr(v.comentario, 1000),
        fecha_hora: sanitizeStr(v.fecha_hora, 64),
        fecha: sanitizeStr(v.fecha, 32),
        hora: sanitizeStr(v.hora, 32),
        zona_horaria: sanitizeStr(v.zona_horaria, 80),
        ronda_inicio: v.ronda_inicio ? sanitizeStr(v.ronda_inicio, 64) : null,
        ronda_numero: Number(v.ronda_numero ?? 0),
        usuario: sanitizeStr(v.usuario, 160),
        origen: v.origen,
        import_key: v.import_key ? sanitizeStr(v.import_key, 200) : null,
        cambios: v.cambios ? sanitizeStr(v.cambios, 500) : null,
      };
    }
    case 'rondas': {
      const r = raw as unknown as Ronda;
      return {
        id: sanitizeStr(r.id, 128),
        edificio_id: sanitizeStr(r.edificio_id, 128),
        numero: Number(r.numero ?? 0),
        inicio: sanitizeStr(r.inicio, 64),
        fin: r.fin ? sanitizeStr(r.fin, 64) : null,
        estado: r.estado,
        total_timbres: Number(r.total_timbres ?? 0),
        contactados: Number(r.contactados ?? 0),
      };
    }
    case 'importaciones': {
      const imp = raw as unknown as Importacion;
      return {
        id: sanitizeStr(imp.id, 128),
        archivo: sanitizeStr(imp.archivo, 240),
        hoja: sanitizeStr(imp.hoja, 120),
        filas: Number(imp.filas ?? 0),
        importados: Number(imp.importados ?? 0),
        omitidos: Number(imp.omitidos ?? 0),
        errores: Number(imp.errores ?? 0),
        creados: imp.creados ?? {},
        detalle: sanitizeStr(imp.detalle, 4000),
        usuario: sanitizeStr(imp.usuario, 160),
        fecha: sanitizeStr(imp.fecha, 64),
      };
    }
    case 'auditoria_cambios': {
      const a = raw as unknown as AuditoriaCambio;
      return {
        id: sanitizeStr(a.id, 128),
        actor_uid: sanitizeStr(activeUid || a.actor_uid || 'local', 128),
        actor_email: sanitizeStr(a.actor_email, 160),
        tipo_evento: a.tipo_evento,
        accion: sanitizeStr(a.accion, 120),
        predicador: sanitizeStr(a.predicador, 160),
        edificio_id: sanitizeStr(a.edificio_id, 128),
        edificio_nombre: sanitizeStr(a.edificio_nombre, 160),
        edificio_direccion: sanitizeStr(a.edificio_direccion, 240),
        portero_nombre: sanitizeStr(a.portero_nombre, 120),
        departamento_etiqueta: sanitizeStr(a.departamento_etiqueta, 60),
        resultado: sanitizeStr(a.resultado, 60),
        detalle: sanitizeStr(a.detalle, 1000),
        fecha_hora: sanitizeStr(a.fecha_hora || now, 64),
        fecha_dia: sanitizeStr(a.fecha_dia, 32),
        hora_local: sanitizeStr(a.hora_local, 32),
        zona_horaria: sanitizeStr(a.zona_horaria || 'America/Argentina/Salta', 80),
      };
    }
    case 'perfiles_editores': {
      const p = raw as unknown as PerfilEditor;
      return {
        id: sanitizeStr(p.id, 128),
        nombre: sanitizeStr(p.nombre, 120),
        usuario: sanitizeStr(p.usuario, 60),
        password_salt: sanitizeStr(p.password_salt, 64),
        password_hash: sanitizeStr(p.password_hash, 128),
        activo: Boolean(p.activo),
        creado_por: sanitizeStr(p.creado_por, 160),
        created_at: sanitizeStr(p.created_at || now, 64),
        updated_at: sanitizeStr(p.updated_at || now, 64),
      };
    }
  }
}

export async function processSyncQueue(userId: string): Promise<{
  processed: number;
  remaining: SyncOperation[];
}> {
  const queue = await loadSyncQueue();
  if (queue.length === 0) return { processed: 0, remaining: [] };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { processed: 0, remaining: queue };
  }

  let processed = 0;
  const remaining: SyncOperation[] = [];

  for (let i = 0; i < queue.length; i++) {
    const op = queue[i];
    const isGlobal = op.collection === 'auditoria_cambios' || op.collection === 'perfiles_editores';
    const path = isGlobal
      ? `${op.collection}/${op.docId}`
      : `users/${userId}/${op.collection}/${op.docId}`;
    try {
      if (op.action === 'delete') {
        if (isGlobal) {
          await deleteDoc(doc(db, op.collection, op.docId));
        } else {
          await deleteDoc(doc(db, 'users', userId, op.collection, op.docId));
        }
      } else if (op.payload) {
        const clean = sanitizePayloadForCollection(op.collection, op.payload, userId);
        if (isGlobal) {
          await setDoc(doc(db, op.collection, op.docId), clean);
        } else {
          await setDoc(doc(db, 'users', userId, op.collection, op.docId), clean);
        }
      }
      processed++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
      remaining.push(...queue.slice(i));
      break;
    }
  }

  await saveSyncQueue(remaining);
  return { processed, remaining };
}

export async function pullAdminAuditLog(userEmail: string | null | undefined): Promise<AuditoriaCambio[]> {
  if (!isAdminEmail(userEmail)) return [];
  const path = 'auditoria_cambios';
  try {
    const q = query(collection(db, path), orderBy('fecha_hora', 'desc'), limit(1000));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditoriaCambio);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function pullAdminEditorProfiles(userEmail: string | null | undefined): Promise<PerfilEditor[]> {
  if (!isAdminEmail(userEmail)) return [];
  const path = 'perfiles_editores';
  try {
    const q = query(collection(db, path), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PerfilEditor);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function pullRemoteSnapshot(
  userId: string,
  userEmail?: string | null
): Promise<AppDataSnapshot | null> {
  try {
    const loadCol = async <T>(name: string, maxDocs = 500): Promise<T[]> => {
      const colPath = `users/${userId}/${name}`;
      try {
        const snap = await getDocs(query(collection(db, colPath), limit(maxDocs)));
        return snap.docs.map((d) => d.data() as T);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colPath);
      }
    };

    const [configs, edificios, porteros, departamentos, visitas, rondas, importaciones] =
      await Promise.all([
        loadCol<Configuracion>('configuracion', 5),
        loadCol<Edificio>('edificios', 300),
        loadCol<Portero>('porteros', 500),
        loadCol<Departamento>('departamentos', 2000),
        loadCol<Visita>('visitas', 2000),
        loadCol<Ronda>('rondas', 500),
        loadCol<Importacion>('importaciones', 200),
      ]);

    const adminAudit = isAdminEmail(userEmail) ? await pullAdminAuditLog(userEmail) : [];
    const adminProfiles = isAdminEmail(userEmail) ? await pullAdminEditorProfiles(userEmail) : [];

    const hasRemoteData =
      configs.length > 0 ||
      edificios.length > 0 ||
      porteros.length > 0 ||
      departamentos.length > 0 ||
      visitas.length > 0 ||
      adminAudit.length > 0 ||
      adminProfiles.length > 0;

    if (!hasRemoteData) return null;

    const cfg = configs[0] ?? createDefaultConfig();
    if (!cfg.ciudad || cfg.ciudad === 'Salta') {
      cfg.ciudad = 'Santa Rosa';
    }

    return {
      configuracion: cfg,
      edificios,
      porteros,
      departamentos,
      visitas,
      rondas,
      importaciones,
      auditoria_cambios: adminAudit,
      perfiles_editores: adminProfiles,
    };
  } catch (err) {
    console.error('Error pulling remote snapshot:', err);
    return null;
  }
}

export async function pushSnapshotToRemote(
  userId: string,
  snapshot: AppDataSnapshot
): Promise<void> {
  const writeItem = async (
    col: SyncOperation['collection'],
    id: string,
    payload: Record<string, unknown>
  ) => {
    const isGlobal = col === 'auditoria_cambios' || col === 'perfiles_editores';
    const path = isGlobal ? `${col}/${id}` : `users/${userId}/${col}/${id}`;
    try {
      const clean = sanitizePayloadForCollection(col, payload, userId);
      if (isGlobal) {
        await setDoc(doc(db, col, id), clean);
      } else {
        await setDoc(doc(db, 'users', userId, col, id), clean);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  await writeItem('configuracion', snapshot.configuracion.id || 'default', snapshot.configuracion as unknown as Record<string, unknown>);
  for (const e of snapshot.edificios) {
    await writeItem('edificios', e.id, e as unknown as Record<string, unknown>);
  }
  for (const p of snapshot.porteros) {
    await writeItem('porteros', p.id, p as unknown as Record<string, unknown>);
  }
  for (const d of snapshot.departamentos) {
    await writeItem('departamentos', d.id, d as unknown as Record<string, unknown>);
  }
  for (const r of snapshot.rondas) {
    await writeItem('rondas', r.id, r as unknown as Record<string, unknown>);
  }
  for (const v of snapshot.visitas) {
    await writeItem('visitas', v.id, v as unknown as Record<string, unknown>);
  }
  for (const imp of snapshot.importaciones) {
    await writeItem('importaciones', imp.id, imp as unknown as Record<string, unknown>);
  }
  for (const aud of snapshot.auditoria_cambios) {
    await writeItem('auditoria_cambios', aud.id, aud as unknown as Record<string, unknown>);
  }
  if (isAdminEmail(auth.currentUser?.email)) {
    for (const perf of snapshot.perfiles_editores) {
      await writeItem('perfiles_editores', perf.id, perf as unknown as Record<string, unknown>);
    }
  }
}

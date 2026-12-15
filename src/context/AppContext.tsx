import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  auth,
  logOutFirebase,
  onAuthStateChanged,
  signInWithGoogle,
  testFirestoreConnection,
  type User,
} from '../lib/firebase';
import {
  createEmptySnapshot,
  enqueueSyncOperations,
  loadLocalSnapshot,
  loadSyncQueue,
  processSyncQueue,
  pullAdminAuditLog,
  pullRemoteSnapshot,
  pushSnapshotToRemote,
  saveLocalSnapshot,
  saveSyncQueue,
} from '../lib/storage';
import {
  calcularPrioridad,
  prepararNuevaRonda,
} from '../lib/priorityEngine';
import {
  formatDateOnly,
  formatTimeOnly,
  generateSafeId,
  generateUUID,
  getResultadoLabel,
  hashEditorPassword,
  isAdminEmail,
  normalizeAddress,
  normalizeUsername,
  nowUtcIso,
  verifyEditorPassword,
} from '../lib/utils';
import type {
  AppDataSnapshot,
  AuditoriaCambio,
  Configuracion,
  Departamento,
  Edificio,
  EstadoEdificio,
  PerfilEditor,
  Portero,
  Ronda,
  SyncOperation,
  TipoEventoAuditoria,
  TipoNumeracion,
  Visita,
} from '../types/models';

export interface ActiveEditor {
  id: string;
  nombre: string;
  usuario: string;
}

export interface BulkGenerateSpec {
  porteroId: string;
  tipo: TipoNumeracion;
  pisosInicio: number;
  pisosFin: number;
  unidadesPorPiso: number;
  usarLetras: boolean;
  incluirPlantaBaja: boolean;
  unidadesPB: number;
  etiquetasPersonalizadas: string[];
}

interface AppContextValue {
  snapshot: AppDataSnapshot;
  loading: boolean;
  user: User | null;
  isAdmin: boolean;
  activeEditor: ActiveEditor | null;
  canModify: boolean;
  authReady: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  syncing: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  syncNow: () => Promise<void>;
  refreshAdminAudit: () => Promise<void>;
  loginGoogle: () => Promise<void>;
  logoutGoogle: () => Promise<void>;
  requireEditorAuth: (onSuccess: () => void) => void;
  verifyEditorLogin: (usuario: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  editorModalOpen: boolean;
  closeEditorModal: () => void;
  logoutEditor: () => void;

  // Admin Editor Profiles
  createPerfilEditor: (data: {
    nombre: string;
    usuario: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  togglePerfilEditorActivo: (id: string, activo: boolean) => Promise<void>;
  resetPerfilEditorPassword: (id: string, newPassword: string) => Promise<void>;
  deletePerfilEditor: (id: string) => Promise<void>;

  // CRUD & Business Actions
  createEdificio: (data: { nombre: string; direccion: string; ciudad?: string; comentarios?: string }) => Promise<Edificio>;
  updateEdificio: (id: string, patch: Partial<Edificio>) => Promise<void>;
  deleteEdificio: (id: string) => Promise<void>;

  createPortero: (data: {
    edificio_id: string;
    nombre: string;
    tipo_numeracion: TipoNumeracion;
    columnas: number;
    filas: number;
    comentarios?: string;
  }) => Promise<Portero>;
  updatePortero: (id: string, patch: Partial<Portero>) => Promise<void>;
  deletePortero: (id: string) => Promise<void>;

  bulkGenerateDepartamentos: (spec: BulkGenerateSpec) => Promise<number>;
  saveIntercomLayout: (
    porteroId: string,
    filas: number,
    columnas: number,
    updatedDepartamentos: Departamento[]
  ) => Promise<void>;
  createDepartamento: (data: {
    edificio_id: string;
    portero_id: string;
    etiqueta: string;
    descripcion?: string;
    piso?: string;
    letra?: string;
  }) => Promise<Departamento>;
  updateDepartamento: (id: string, patch: Partial<Departamento>) => Promise<void>;
  deleteDepartamento: (id: string) => Promise<void>;

  registrarVisita: (params: {
    departamentoId: string;
    resultado: string;
    comentario: string;
    predicador: string;
  }) => Promise<Visita | null>;

  reiniciarSeguimiento: (edificioId: string) => Promise<void>;

  updateConfiguracion: (patch: Partial<Configuracion>) => Promise<void>;
  replaceFullSnapshot: (next: AppDataSnapshot) => Promise<void>;
  clearAllData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<AppDataSnapshot>(createEmptySnapshot());
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [activeEditor, setActiveEditor] = useState<ActiveEditor | null>(null);
  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const editorCallbackRef = useRef<(() => void) | null>(null);
  const snapshotRef = useRef<AppDataSnapshot>(snapshot);
  snapshotRef.current = snapshot;
  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const activeEditorRef = useRef<ActiveEditor | null>(activeEditor);
  activeEditorRef.current = activeEditor;

  const isAdmin = isAdminEmail(user?.email);
  const canModify = isAdmin || activeEditor !== null;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const makeAuditEntry = useCallback(
    (params: {
      tipo_evento: TipoEventoAuditoria;
      accion: string;
      predicador?: string;
      edificio?: Edificio | null;
      edificio_id?: string;
      edificio_nombre?: string;
      edificio_direccion?: string;
      portero_nombre?: string;
      departamento_etiqueta?: string;
      resultado?: string;
      detalle?: string;
      fecha_hora?: string;
    }): AuditoriaCambio => {
      const tz = snapshotRef.current.configuracion.zona_horaria || 'America/Argentina/Salta';
      const ts = params.fecha_hora || nowUtcIso();
      const editorActor = activeEditorRef.current
        ? `${activeEditorRef.current.nombre} (@${activeEditorRef.current.usuario})`
        : '';
      return {
        id: generateSafeId('aud'),
        actor_uid: userRef.current?.uid || activeEditorRef.current?.id || 'local',
        actor_email: userRef.current?.email || editorActor || 'modo-libre',
        tipo_evento: params.tipo_evento,
        accion: params.accion,
        predicador: params.predicador ?? '',
        edificio_id: params.edificio?.id ?? params.edificio_id ?? '',
        edificio_nombre: params.edificio?.nombre ?? params.edificio_nombre ?? '',
        edificio_direccion: params.edificio?.direccion ?? params.edificio_direccion ?? '',
        portero_nombre: params.portero_nombre ?? '',
        departamento_etiqueta: params.departamento_etiqueta ?? '',
        resultado: params.resultado ?? '',
        detalle: params.detalle ?? '',
        fecha_hora: ts,
        fecha_dia: formatDateOnly(ts, tz),
        hora_local: formatTimeOnly(ts, tz),
        zona_horaria: tz,
      };
    },
    []
  );

  const refreshAdminAudit = useCallback(async () => {
    const curUser = userRef.current;
    if (!curUser || !isAdminEmail(curUser.email)) return;
    try {
      const cloudLogs = await pullAdminAuditLog(curUser.email);
      const cur = snapshotRef.current;
      const mergedMap = new Map<string, AuditoriaCambio>();
      for (const item of cur.auditoria_cambios) {
        mergedMap.set(item.id, item);
      }
      for (const item of cloudLogs) {
        mergedMap.set(item.id, item);
      }
      const merged = Array.from(mergedMap.values()).sort((a, b) =>
        b.fecha_hora.localeCompare(a.fecha_hora)
      );
      const next = { ...cur, auditoria_cambios: merged };
      setSnapshot(next);
      await saveLocalSnapshot(next);
    } catch (err) {
      console.error('Error refreshing admin audit log:', err);
    }
  }, []);

  const syncNow = useCallback(async () => {
    const curUser = userRef.current;
    if (!curUser) {
      showToast('Inicia sesión como administrador en Ajustes para sincronizar en la nube');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showToast('Sin conexión. Los cambios siguen guardados en el dispositivo.');
      return;
    }
    setSyncing(true);
    try {
      const { processed, remaining } = await processSyncQueue(curUser.uid);
      setPendingSyncCount(remaining.length);
      if (remaining.length === 0 && processed > 0) {
        if (isAdminEmail(curUser.email)) {
          await refreshAdminAudit();
        }
        showToast(`${processed} registro(s) sincronizados en la nube`);
      } else if (remaining.length === 0) {
        const remote = await pullRemoteSnapshot(curUser.uid, curUser.email);
        if (remote) {
          const cur = snapshotRef.current;
          const mergedSnapshot: AppDataSnapshot = {
            ...remote,
            perfiles_editores: isAdminEmail(curUser.email)
              ? remote.perfiles_editores.length > 0
                ? remote.perfiles_editores
                : cur.perfiles_editores
              : cur.perfiles_editores,
          };
          setSnapshot(mergedSnapshot);
          await saveLocalSnapshot(mergedSnapshot);
          showToast('Datos actualizados desde la nube');
        } else {
          await pushSnapshotToRemote(curUser.uid, snapshotRef.current);
          showToast('Copia local respaldada en la nube');
        }
      }
    } catch (err) {
      console.error('Sync error:', err);
      showToast('Error al sincronizar. Los datos siguen seguros en el dispositivo.');
    } finally {
      setSyncing(false);
    }
  }, [showToast, refreshAdminAudit]);

  // Initial load from IndexedDB + Firestore connection check
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [local, queue] = await Promise.all([loadLocalSnapshot(), loadSyncQueue()]);
      if (!mounted) return;
      setSnapshot(local);
      setPendingSyncCount(queue.length);
      setLoading(false);
      testFirestoreConnection();
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          const { remaining } = await processSyncQueue(u.uid);
          setPendingSyncCount(remaining.length);
          const local = await loadLocalSnapshot();
          const remote = await pullRemoteSnapshot(u.uid, u.email);
          if (remote) {
            const merged: AppDataSnapshot = {
              ...remote,
              perfiles_editores: isAdminEmail(u.email)
                ? remote.perfiles_editores.length > 0
                  ? remote.perfiles_editores
                  : local.perfiles_editores
                : local.perfiles_editores,
            };
            setSnapshot(merged);
            await saveLocalSnapshot(merged);
          } else {
            const hasLocal =
              local.edificios.length > 0 ||
              local.porteros.length > 0 ||
              local.visitas.length > 0 ||
              local.auditoria_cambios.length > 0 ||
              local.perfiles_editores.length > 0;
            if (hasLocal) {
              await pushSnapshotToRemote(u.uid, local);
            }
          }
        } catch (err) {
          console.error('Post-login sync error:', err);
        }
      }
    });
    return unsub;
  }, []);

  // Online / Offline listeners with automatic FIFO flush on reconnect
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (userRef.current) {
        syncNow();
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncNow]);

  const commitMutation = useCallback(
    async (
      nextSnapshot: AppDataSnapshot,
      ops: Omit<SyncOperation, 'id' | 'createdAt'>[],
      auditEntry?: AuditoriaCambio
    ) => {
      const withAudit: AppDataSnapshot = auditEntry
        ? {
            ...nextSnapshot,
            auditoria_cambios: [auditEntry, ...nextSnapshot.auditoria_cambios],
          }
        : nextSnapshot;

      setSnapshot(withAudit);
      await saveLocalSnapshot(withAudit);

      const now = nowUtcIso();
      const allOps = auditEntry
        ? [
            ...ops,
            {
              collection: 'auditoria_cambios' as const,
              action: 'set' as const,
              docId: auditEntry.id,
              payload: auditEntry as unknown as Record<string, unknown>,
            },
          ]
        : ops;

      const fullOps: SyncOperation[] = allOps.map((o) => ({
        ...o,
        id: generateSafeId('op'),
        createdAt: now,
      }));
      const nextQueue = await enqueueSyncOperations(fullOps);
      setPendingSyncCount(nextQueue.length);

      if (userRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
        const { remaining } = await processSyncQueue(userRef.current.uid);
        setPendingSyncCount(remaining.length);
      }
    },
    []
  );

  const requireEditorAuth = useCallback((onSuccess: () => void) => {
    if (isAdminEmail(userRef.current?.email) || activeEditorRef.current !== null) {
      onSuccess();
      return;
    }
    editorCallbackRef.current = onSuccess;
    setEditorModalOpen(true);
  }, []);

  const verifyEditorLogin = useCallback(
    async (usuario: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const cleanUser = normalizeUsername(usuario);
      if (!cleanUser || !password) {
        return { ok: false, error: 'Ingresa usuario y contraseña' };
      }
      const perfiles = snapshotRef.current.perfiles_editores;
      if (perfiles.length === 0) {
        return {
          ok: false,
          error: 'No hay perfiles autorizados. Un administrador debe crearlos en Ajustes.',
        };
      }
      const found = perfiles.find((p) => normalizeUsername(p.usuario) === cleanUser);
      if (!found) {
        return { ok: false, error: 'Usuario o contraseña incorrectos' };
      }
      const valid = await verifyEditorPassword(password, found.password_salt, found.password_hash);
      if (!valid) {
        return { ok: false, error: 'Usuario o contraseña incorrectos' };
      }
      if (!found.activo) {
        return { ok: false, error: 'Este perfil está desactivado por un administrador' };
      }

      const editor: ActiveEditor = {
        id: found.id,
        nombre: found.nombre,
        usuario: found.usuario,
      };
      activeEditorRef.current = editor;
      setActiveEditor(editor);
      setEditorModalOpen(false);
      showToast(`Sesión de modificación activa: ${found.nombre}`);

      const cb = editorCallbackRef.current;
      editorCallbackRef.current = null;
      cb?.();
      return { ok: true };
    },
    [showToast]
  );

  const closeEditorModal = useCallback(() => {
    setEditorModalOpen(false);
    editorCallbackRef.current = null;
  }, []);

  const logoutEditor = useCallback(() => {
    activeEditorRef.current = null;
    setActiveEditor(null);
    showToast('Sesión de editor cerrada');
  }, [showToast]);

  const loginGoogle = useCallback(async () => {
    try {
      await signInWithGoogle();
      showToast('Sesión iniciada correctamente');
    } catch (err) {
      console.error(err);
      showToast('No se pudo iniciar sesión con Google');
    }
  }, [showToast]);

  const logoutGoogle = useCallback(async () => {
    await logOutFirebase();
    showToast('Sesión cerrada');
  }, [showToast]);

  // --- PERFILES DE EDITORES (SOLO ADMIN) ---
  const createPerfilEditor = useCallback(
    async (data: {
      nombre: string;
      usuario: string;
      password: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!isAdminEmail(userRef.current?.email)) {
        return { ok: false, error: 'Solo los administradores pueden crear perfiles.' };
      }
      const nombre = data.nombre.trim();
      const usuario = normalizeUsername(data.usuario);
      if (!nombre) {
        return { ok: false, error: 'Ingresa el nombre y apellido.' };
      }
      if (usuario.length < 2 || !/^[a-z0-9._-]+$/.test(usuario)) {
        return {
          ok: false,
          error: 'El usuario debe tener al menos 2 caracteres (letras, números, . _ -).',
        };
      }
      if (data.password.length < 4) {
        return { ok: false, error: 'La contraseña debe tener al menos 4 caracteres.' };
      }
      const cur = snapshotRef.current;
      if (cur.perfiles_editores.some((p) => normalizeUsername(p.usuario) === usuario)) {
        return { ok: false, error: 'Ya existe un perfil con ese nombre de usuario.' };
      }
      const now = nowUtcIso();
      const { salt, hash } = await hashEditorPassword(data.password);
      const perfil: PerfilEditor = {
        id: generateSafeId('perf'),
        nombre,
        usuario,
        password_salt: salt,
        password_hash: hash,
        activo: true,
        creado_por: userRef.current?.email || 'admin',
        created_at: now,
        updated_at: now,
      };
      const audit = makeAuditEntry({
        tipo_evento: 'perfil',
        accion: 'Perfil editor creado',
        detalle: `${perfil.nombre} (@${perfil.usuario})`,
        fecha_hora: now,
      });
      await commitMutation(
        {
          ...cur,
          perfiles_editores: [perfil, ...cur.perfiles_editores],
        },
        [
          {
            collection: 'perfiles_editores',
            action: 'set',
            docId: perfil.id,
            payload: perfil as unknown as Record<string, unknown>,
          },
        ],
        audit
      );
      showToast(`Perfil creado para ${perfil.nombre}`);
      return { ok: true };
    },
    [commitMutation, makeAuditEntry, showToast]
  );

  const togglePerfilEditorActivo = useCallback(
    async (id: string, activo: boolean) => {
      if (!isAdminEmail(userRef.current?.email)) return;
      const cur = snapshotRef.current;
      const now = nowUtcIso();
      let target: PerfilEditor | null = null;
      const nextProfiles = cur.perfiles_editores.map((p) => {
        if (p.id !== id) return p;
        target = { ...p, activo, updated_at: now };
        return target;
      });
      if (!target) return;
      const pFinal = target as PerfilEditor;
      const audit = makeAuditEntry({
        tipo_evento: 'perfil',
        accion: activo ? 'Perfil editor activado' : 'Perfil editor desactivado',
        detalle: `${pFinal.nombre} (@${pFinal.usuario})`,
        fecha_hora: now,
      });
      await commitMutation(
        { ...cur, perfiles_editores: nextProfiles },
        [
          {
            collection: 'perfiles_editores',
            action: 'set',
            docId: id,
            payload: pFinal as unknown as Record<string, unknown>,
          },
        ],
        audit
      );
      showToast(activo ? 'Perfil activado' : 'Perfil desactivado');
    },
    [commitMutation, makeAuditEntry, showToast]
  );

  const resetPerfilEditorPassword = useCallback(
    async (id: string, newPassword: string) => {
      if (!isAdminEmail(userRef.current?.email)) return;
      if (newPassword.length < 4) {
        showToast('La contraseña debe tener al menos 4 caracteres');
        return;
      }
      const cur = snapshotRef.current;
      const now = nowUtcIso();
      const { salt, hash } = await hashEditorPassword(newPassword);
      let target: PerfilEditor | null = null;
      const nextProfiles = cur.perfiles_editores.map((p) => {
        if (p.id !== id) return p;
        target = { ...p, password_salt: salt, password_hash: hash, updated_at: now };
        return target;
      });
      if (!target) return;
      const pFinal = target as PerfilEditor;
      const audit = makeAuditEntry({
        tipo_evento: 'perfil',
        accion: 'Contraseña de editor actualizada',
        detalle: `${pFinal.nombre} (@${pFinal.usuario})`,
        fecha_hora: now,
      });
      await commitMutation(
        { ...cur, perfiles_editores: nextProfiles },
        [
          {
            collection: 'perfiles_editores',
            action: 'set',
            docId: id,
            payload: pFinal as unknown as Record<string, unknown>,
          },
        ],
        audit
      );
      showToast(`Contraseña actualizada para ${pFinal.nombre}`);
    },
    [commitMutation, makeAuditEntry, showToast]
  );

  const deletePerfilEditor = useCallback(
    async (id: string) => {
      if (!isAdminEmail(userRef.current?.email)) return;
      const cur = snapshotRef.current;
      const target = cur.perfiles_editores.find((p) => p.id === id);
      if (!target) return;
      const audit = makeAuditEntry({
        tipo_evento: 'perfil',
        accion: 'Perfil editor eliminado',
        detalle: `${target.nombre} (@${target.usuario})`,
      });
      await commitMutation(
        {
          ...cur,
          perfiles_editores: cur.perfiles_editores.filter((p) => p.id !== id),
        },
        [{ collection: 'perfiles_editores', action: 'delete', docId: id }],
        audit
      );
      showToast('Perfil eliminado');
    },
    [commitMutation, makeAuditEntry, showToast]
  );

  // --- EDIFICIOS ---
  const createEdificio = useCallback(
    async (data: { nombre: string; direccion: string; ciudad?: string; comentarios?: string }) => {
      if (!isAdminEmail(userRef.current?.email)) {
        showToast('Solo los administradores pueden agregar edificios nuevos.');
        throw new Error('Solo los administradores pueden agregar edificios nuevos.');
      }
      const now = nowUtcIso();
      const cur = snapshotRef.current;
      const edificio: Edificio = {
        id: generateSafeId('ed'),
        nombre: data.nombre.trim(),
        direccion: data.direccion.trim() || data.nombre.trim(),
        direccion_normalizada: normalizeAddress(data.direccion || data.nombre),
        ciudad: (data.ciudad ?? cur.configuracion.ciudad).trim(),
        estado: 'sin_revisar',
        ultima_visita: null,
        ronda_inicio: now,
        ronda_numero: 1,
        comentarios: (data.comentarios ?? '').trim(),
        updated_at: now,
      };
      const rondaInicial: Ronda = {
        id: generateSafeId('ronda'),
        edificio_id: edificio.id,
        numero: 1,
        inicio: now,
        fin: null,
        estado: 'abierta',
        total_timbres: 0,
        contactados: 0,
      };
      const next: AppDataSnapshot = {
        ...cur,
        edificios: [edificio, ...cur.edificios],
        rondas: [rondaInicial, ...cur.rondas],
      };
      const audit = makeAuditEntry({
        tipo_evento: 'edificio',
        accion: 'Edificio creado',
        edificio,
        detalle: `Alta en ${edificio.ciudad || 'Santa Rosa'}`,
        fecha_hora: now,
      });
      await commitMutation(
        next,
        [
          { collection: 'edificios', action: 'set', docId: edificio.id, payload: edificio as unknown as Record<string, unknown> },
          { collection: 'rondas', action: 'set', docId: rondaInicial.id, payload: rondaInicial as unknown as Record<string, unknown> },
        ],
        audit
      );
      return edificio;
    },
    [commitMutation, makeAuditEntry, showToast]
  );

  const updateEdificio = useCallback(
    async (id: string, patch: Partial<Edificio>) => {
      const now = nowUtcIso();
      const cur = snapshotRef.current;
      let updated: Edificio | null = null;
      const edificios = cur.edificios.map((e) => {
        if (e.id !== id) return e;
        updated = {
          ...e,
          ...patch,
          direccion_normalizada: normalizeAddress(patch.direccion ?? e.direccion),
          updated_at: now,
        };
        return updated;
      });
      if (!updated) return;
      const edFinal = updated as Edificio;
      const audit = makeAuditEntry({
        tipo_evento: 'edificio',
        accion: patch.estado ? `Estado cambiado a ${patch.estado}` : 'Edificio actualizado',
        edificio: edFinal,
        detalle: patch.comentarios !== undefined ? 'Comentarios actualizados' : edFinal.direccion,
        fecha_hora: now,
      });
      await commitMutation(
        { ...cur, edificios },
        [{ collection: 'edificios', action: 'set', docId: id, payload: edFinal as unknown as Record<string, unknown> }],
        audit
      );
    },
    [commitMutation, makeAuditEntry]
  );

  const deleteEdificio = useCallback(
    async (id: string) => {
      if (!isAdminEmail(userRef.current?.email)) {
        showToast('Solo los administradores pueden eliminar edificios.');
        return;
      }
      const cur = snapshotRef.current;
      const target = cur.edificios.find((e) => e.id === id);
      const porterosIds = cur.porteros.filter((p) => p.edificio_id === id).map((p) => p.id);
      const deptosIds = cur.departamentos.filter((d) => d.edificio_id === id).map((d) => d.id);
      const rondasIds = cur.rondas.filter((r) => r.edificio_id === id).map((r) => r.id);

      const next: AppDataSnapshot = {
        ...cur,
        edificios: cur.edificios.filter((e) => e.id !== id),
        porteros: cur.porteros.filter((p) => p.edificio_id !== id),
        departamentos: cur.departamentos.filter((d) => d.edificio_id !== id),
        rondas: cur.rondas.filter((r) => r.edificio_id !== id),
      };

      const ops: Omit<SyncOperation, 'id' | 'createdAt'>[] = [
        { collection: 'edificios', action: 'delete', docId: id },
        ...porterosIds.map((pid) => ({ collection: 'porteros' as const, action: 'delete' as const, docId: pid })),
        ...deptosIds.map((did) => ({ collection: 'departamentos' as const, action: 'delete' as const, docId: did })),
        ...rondasIds.map((rid) => ({ collection: 'rondas' as const, action: 'delete' as const, docId: rid })),
      ];
      const audit = makeAuditEntry({
        tipo_evento: 'edificio',
        accion: 'Edificio eliminado',
        edificio: target ?? null,
        edificio_id: id,
        detalle: `Eliminados ${porterosIds.length} porteros y ${deptosIds.length} timbres`,
      });
      await commitMutation(next, ops, audit);
    },
    [commitMutation, makeAuditEntry, showToast]
  );

  // --- PORTEROS ---
  const createPortero = useCallback(
    async (data: {
      edificio_id: string;
      nombre: string;
      tipo_numeracion: TipoNumeracion;
      columnas: number;
      filas: number;
      comentarios?: string;
    }) => {
      const now = nowUtcIso();
      const cur = snapshotRef.current;
      const edificio = cur.edificios.find((e) => e.id === data.edificio_id);
      const existingCount = cur.porteros.filter((p) => p.edificio_id === data.edificio_id).length;
      const portero: Portero = {
        id: generateSafeId('por'),
        edificio_id: data.edificio_id,
        nombre: data.nombre.trim(),
        tipo_numeracion: data.tipo_numeracion,
        cantidad_timbres: 0,
        columnas: Math.max(1, Math.min(12, data.columnas)),
        filas: Math.max(1, Math.min(40, data.filas)),
        comentarios: (data.comentarios ?? '').trim(),
        orden: existingCount + 1,
        updated_at: now,
      };
      const next: AppDataSnapshot = {
        ...cur,
        porteros: [...cur.porteros, portero],
      };
      const audit = makeAuditEntry({
        tipo_evento: 'portero',
        accion: 'Portero agregado',
        edificio,
        portero_nombre: portero.nombre,
        detalle: `Grilla ${portero.columnas}×${portero.filas}`,
        fecha_hora: now,
      });
      await commitMutation(
        next,
        [{ collection: 'porteros', action: 'set', docId: portero.id, payload: portero as unknown as Record<string, unknown> }],
        audit
      );
      return portero;
    },
    [commitMutation, makeAuditEntry]
  );

  const updatePortero = useCallback(
    async (id: string, patch: Partial<Portero>) => {
      const now = nowUtcIso();
      const cur = snapshotRef.current;
      let updated: Portero | null = null;
      const porteros = cur.porteros.map((p) => {
        if (p.id !== id) return p;
        updated = { ...p, ...patch, updated_at: now };
        return updated;
      });
      if (!updated) return;
      const pFinal = updated as Portero;
      const edificio = cur.edificios.find((e) => e.id === pFinal.edificio_id);
      const audit = makeAuditEntry({
        tipo_evento: 'portero',
        accion: 'Portero actualizado',
        edificio,
        portero_nombre: pFinal.nombre,
        fecha_hora: now,
      });
      await commitMutation(
        { ...cur, porteros },
        [{ collection: 'porteros', action: 'set', docId: id, payload: pFinal as unknown as Record<string, unknown> }],
        audit
      );
    },
    [commitMutation, makeAuditEntry]
  );

  const deletePortero = useCallback(
    async (id: string) => {
      const cur = snapshotRef.current;
      const target = cur.porteros.find((p) => p.id === id);
      const edificio = target ? cur.edificios.find((e) => e.id === target.edificio_id) : undefined;
      const deptIds = cur.departamentos.filter((d) => d.portero_id === id).map((d) => d.id);
      const next: AppDataSnapshot = {
        ...cur,
        porteros: cur.porteros.filter((p) => p.id !== id),
        departamentos: cur.departamentos.filter((d) => d.portero_id !== id),
      };
      const ops: Omit<SyncOperation, 'id' | 'createdAt'>[] = [
        { collection: 'porteros', action: 'delete', docId: id },
        ...deptIds.map((did) => ({ collection: 'departamentos' as const, action: 'delete' as const, docId: did })),
      ];
      const audit = makeAuditEntry({
        tipo_evento: 'portero',
        accion: 'Portero eliminado',
        edificio,
        portero_nombre: target?.nombre ?? '',
        detalle: `Con ${deptIds.length} timbres`,
      });
      await commitMutation(next, ops, audit);
    },
    [commitMutation, makeAuditEntry]
  );

  // --- DEPARTAMENTOS / TIMBRES ---
  const bulkGenerateDepartamentos = useCallback(
    async (spec: BulkGenerateSpec) => {
      const cur = snapshotRef.current;
      const portero = cur.porteros.find((p) => p.id === spec.porteroId);
      if (!portero) return 0;
      const edificio = cur.edificios.find((e) => e.id === portero.edificio_id);

      const existing = cur.departamentos.filter((d) => d.portero_id === portero.id);
      const now = nowUtcIso();
      const labels: Array<{ etiqueta: string; piso: string; letra: string }> = [];

      if (spec.tipo === 'correlativa') {
        const total = Math.max(1, (spec.pisosFin - spec.pisosInicio + 1) * spec.unidadesPorPiso);
        for (let i = 1; i <= total; i++) {
          labels.push({ etiqueta: `${i}`, piso: '', letra: '' });
        }
      } else if (spec.tipo === 'letras') {
        const total = Math.max(1, (spec.pisosFin - spec.pisosInicio + 1) * spec.unidadesPorPiso);
        for (let i = 0; i < total; i++) {
          const letter = String.fromCharCode(65 + (i % 26)) + (i >= 26 ? `${Math.floor(i / 26)}` : '');
          labels.push({ etiqueta: letter, piso: '', letra: letter });
        }
      } else if (spec.tipo === 'piso_departamento' || spec.tipo === 'planta_baja') {
        if (spec.tipo === 'planta_baja' || spec.incluirPlantaBaja) {
          for (let u = 0; u < spec.unidadesPB; u++) {
            const suf = spec.usarLetras ? String.fromCharCode(65 + u) : `${u + 1}`;
            labels.push({ etiqueta: `PB ${suf}`, piso: 'PB', letra: suf });
          }
        }
        for (let p = spec.pisosInicio; p <= spec.pisosFin; p++) {
          for (let u = 0; u < spec.unidadesPorPiso; u++) {
            const suf = spec.usarLetras ? String.fromCharCode(65 + u) : `${u + 1}`;
            labels.push({ etiqueta: `${p}${suf}`, piso: `Piso ${p}`, letra: suf });
          }
        }
      } else if (spec.tipo === 'personalizada') {
        spec.etiquetasPersonalizadas
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((et) => labels.push({ etiqueta: et, piso: '', letra: '' }));
      }

      if (labels.length === 0) return 0;

      const cols = Math.max(1, portero.columnas);
      const startIndex = existing.length;
      const created: Departamento[] = labels.map((item, idx) => {
        const totalIdx = startIndex + idx;
        const fila = Math.floor(totalIdx / cols) + 1;
        const columna = (totalIdx % cols) + 1;
        return {
          id: generateSafeId('dep'),
          uid: generateUUID(),
          edificio_id: portero.edificio_id,
          portero_id: portero.id,
          etiqueta: item.etiqueta,
          descripcion: '',
          piso: item.piso,
          letra: item.letra,
          notas: '',
          activo: true,
          fila,
          columna,
          ancho: 1,
          alto: 1,
          prioridad: 'media',
          prioridad_manual: false,
          orden: totalIdx + 1,
          estado: 'pendiente',
          ultimo_resultado: null,
          fecha_ultima_visita: null,
          comentarios: '',
          updated_at: now,
        };
      });

      const maxRow = Math.max(portero.filas, ...created.map((d) => d.fila));
      const updatedPortero: Portero = {
        ...portero,
        tipo_numeracion: spec.tipo,
        filas: maxRow,
        cantidad_timbres: existing.length + created.length,
        updated_at: now,
      };

      const next: AppDataSnapshot = {
        ...cur,
        porteros: cur.porteros.map((p) => (p.id === portero.id ? updatedPortero : p)),
        departamentos: [...cur.departamentos, ...created],
      };

      const audit = makeAuditEntry({
        tipo_evento: 'departamento',
        accion: 'Generación masiva de timbres',
        edificio,
        portero_nombre: portero.nombre,
        detalle: `Se generaron ${created.length} timbres (${spec.tipo})`,
        fecha_hora: now,
      });

      await commitMutation(
        next,
        [
          { collection: 'porteros', action: 'set', docId: updatedPortero.id, payload: updatedPortero as unknown as Record<string, unknown> },
          ...created.map((d) => ({
            collection: 'departamentos' as const,
            action: 'set' as const,
            docId: d.id,
            payload: d as unknown as Record<string, unknown>,
          })),
        ],
        audit
      );

      return created.length;
    },
    [commitMutation, makeAuditEntry]
  );

  const saveIntercomLayout = useCallback(
    async (
      porteroId: string,
      filas: number,
      columnas: number,
      updatedDepartamentos: Departamento[]
    ) => {
      const now = nowUtcIso();
      const cur = snapshotRef.current;
      const portero = cur.porteros.find((p) => p.id === porteroId);
      if (!portero) return;
      const edificio = cur.edificios.find((e) => e.id === portero.edificio_id);

      const updatedPortero: Portero = {
        ...portero,
        filas,
        columnas,
        cantidad_timbres: updatedDepartamentos.length,
        updated_at: now,
      };

      const updatedMap = new Map(
        updatedDepartamentos.map((d) => [d.id, { ...d, updated_at: now }])
      );

      const nextDepartamentos = cur.departamentos.map((d) => updatedMap.get(d.id) ?? d);

      const next: AppDataSnapshot = {
        ...cur,
        porteros: cur.porteros.map((p) => (p.id === porteroId ? updatedPortero : p)),
        departamentos: nextDepartamentos,
      };

      const audit = makeAuditEntry({
        tipo_evento: 'portero',
        accion: 'Diseño del tablero guardado',
        edificio,
        portero_nombre: portero.nombre,
        detalle: `Grilla ${columnas}×${filas} con ${updatedDepartamentos.length} timbres`,
        fecha_hora: now,
      });

      await commitMutation(
        next,
        [
          { collection: 'porteros', action: 'set', docId: updatedPortero.id, payload: updatedPortero as unknown as Record<string, unknown> },
          ...Array.from(updatedMap.values()).map((d) => ({
            collection: 'departamentos' as const,
            action: 'set' as const,
            docId: d.id,
            payload: d as unknown as Record<string, unknown>,
          })),
        ],
        audit
      );
    },
    [commitMutation, makeAuditEntry]
  );

  const createDepartamento = useCallback(
    async (data: {
      edificio_id: string;
      portero_id: string;
      etiqueta: string;
      descripcion?: string;
      piso?: string;
      letra?: string;
    }) => {
      const now = nowUtcIso();
      const cur = snapshotRef.current;
      const edificio = cur.edificios.find((e) => e.id === data.edificio_id);
      const portero = cur.porteros.find((p) => p.id === data.portero_id);
      const existing = cur.departamentos.filter((d) => d.portero_id === data.portero_id);
      const cols = portero?.columnas ?? 3;
      const idx = existing.length;
      const fila = Math.floor(idx / cols) + 1;
      const columna = (idx % cols) + 1;

      const dep: Departamento = {
        id: generateSafeId('dep'),
        uid: generateUUID(),
        edificio_id: data.edificio_id,
        portero_id: data.portero_id,
        etiqueta: data.etiqueta.trim(),
        descripcion: (data.descripcion ?? '').trim(),
        piso: (data.piso ?? '').trim(),
        letra: (data.letra ?? '').trim(),
        notas: '',
        activo: true,
        fila,
        columna,
        ancho: 1,
        alto: 1,
        prioridad: 'media',
        prioridad_manual: false,
        orden: idx + 1,
        estado: 'pendiente',
        ultimo_resultado: null,
        fecha_ultima_visita: null,
        comentarios: '',
        updated_at: now,
      };

      const ops: Omit<SyncOperation, 'id' | 'createdAt'>[] = [
        { collection: 'departamentos', action: 'set', docId: dep.id, payload: dep as unknown as Record<string, unknown> },
      ];

      let nextPorteros = cur.porteros;
      if (portero) {
        const upP: Portero = {
          ...portero,
          filas: Math.max(portero.filas, fila),
          cantidad_timbres: existing.length + 1,
          updated_at: now,
        };
        nextPorteros = cur.porteros.map((p) => (p.id === portero.id ? upP : p));
        ops.push({ collection: 'porteros', action: 'set', docId: upP.id, payload: upP as unknown as Record<string, unknown> });
      }

      const audit = makeAuditEntry({
        tipo_evento: 'departamento',
        accion: 'Timbre agregado',
        edificio,
        portero_nombre: portero?.nombre ?? '',
        departamento_etiqueta: dep.etiqueta || 'Sin etiqueta',
        fecha_hora: now,
      });

      await commitMutation(
        {
          ...cur,
          porteros: nextPorteros,
          departamentos: [...cur.departamentos, dep],
        },
        ops,
        audit
      );
      return dep;
    },
    [commitMutation, makeAuditEntry]
  );

  const updateDepartamento = useCallback(
    async (id: string, patch: Partial<Departamento>) => {
      const now = nowUtcIso();
      const cur = snapshotRef.current;
      let updated: Departamento | null = null;
      const departamentos = cur.departamentos.map((d) => {
        if (d.id !== id) return d;
        const merged: Departamento = {
          ...d,
          ...patch,
          uid: d.uid,
          updated_at: now,
        };
        if (!merged.prioridad_manual && patch.prioridad_manual === false) {
          merged.prioridad = calcularPrioridad(merged, cur.configuracion);
        }
        updated = merged;
        return merged;
      });
      if (!updated) return;
      const depFinal = updated as Departamento;
      const edificio = cur.edificios.find((e) => e.id === depFinal.edificio_id);
      const portero = cur.porteros.find((p) => p.id === depFinal.portero_id);
      const audit = makeAuditEntry({
        tipo_evento: 'departamento',
        accion: 'Timbre editado',
        edificio,
        portero_nombre: portero?.nombre ?? '',
        departamento_etiqueta: depFinal.etiqueta || depFinal.descripcion || 'Sin etiqueta',
        fecha_hora: now,
      });
      await commitMutation(
        { ...cur, departamentos },
        [{ collection: 'departamentos', action: 'set', docId: id, payload: depFinal as unknown as Record<string, unknown> }],
        audit
      );
    },
    [commitMutation, makeAuditEntry]
  );

  const deleteDepartamento = useCallback(
    async (id: string) => {
      const cur = snapshotRef.current;
      const target = cur.departamentos.find((d) => d.id === id);
      const edificio = target ? cur.edificios.find((e) => e.id === target.edificio_id) : undefined;
      const portero = target ? cur.porteros.find((p) => p.id === target.portero_id) : undefined;
      const departamentos = cur.departamentos.filter((d) => d.id !== id);
      const ops: Omit<SyncOperation, 'id' | 'createdAt'>[] = [
        { collection: 'departamentos', action: 'delete', docId: id },
      ];
      let porteros = cur.porteros;
      if (target && portero) {
        const count = departamentos.filter((d) => d.portero_id === portero.id).length;
        const upP = { ...portero, cantidad_timbres: count, updated_at: nowUtcIso() };
        porteros = cur.porteros.map((x) => (x.id === portero.id ? upP : x));
        ops.push({ collection: 'porteros', action: 'set', docId: upP.id, payload: upP as unknown as Record<string, unknown> });
      }
      const audit = makeAuditEntry({
        tipo_evento: 'departamento',
        accion: 'Timbre eliminado',
        edificio,
        portero_nombre: portero?.nombre ?? '',
        departamento_etiqueta: target?.etiqueta || target?.descripcion || 'Sin etiqueta',
      });
      await commitMutation({ ...cur, porteros, departamentos }, ops, audit);
    },
    [commitMutation, makeAuditEntry]
  );

  // --- REGISTRAR VISITA (PREDICAR) ---
  const lastTapRef = useRef<number>(0);

  const registrarVisita = useCallback(
    async ({
      departamentoId,
      resultado,
      comentario,
      predicador,
    }: {
      departamentoId: string;
      resultado: string;
      comentario: string;
      predicador: string;
    }) => {
      const nowMs = Date.now();
      if (nowMs - lastTapRef.current < 600) {
        return null;
      }
      lastTapRef.current = nowMs;

      const cur = snapshotRef.current;
      const depto = cur.departamentos.find((d) => d.id === departamentoId);
      if (!depto) return null;

      const edificio = cur.edificios.find((e) => e.id === depto.edificio_id);
      const portero = cur.porteros.find((p) => p.id === depto.portero_id);
      const nowIso = nowUtcIso();
      const tz = cur.configuracion.zona_horaria || 'America/Argentina/Salta';
      const cleanPredicador = predicador.trim();

      const visita: Visita = {
        id: generateSafeId('vis'),
        edificio_id: depto.edificio_id,
        edificio_nombre: edificio?.nombre ?? '',
        edificio_direccion: edificio?.direccion ?? '',
        portero_id: depto.portero_id,
        portero_nombre: portero?.nombre ?? '',
        departamento_id: depto.id,
        timbre_uid: depto.uid,
        departamento_etiqueta: depto.etiqueta || depto.descripcion || 'Sin etiqueta',
        resultado,
        comentario: comentario.trim(),
        fecha_hora: nowIso,
        fecha: formatDateOnly(nowIso, tz),
        hora: formatTimeOnly(nowIso, tz),
        zona_horaria: tz,
        ronda_inicio: edificio?.ronda_inicio ?? null,
        ronda_numero: edificio?.ronda_numero ?? 1,
        usuario: cleanPredicador || userRef.current?.email || 'modo-libre',
        origen: 'manual',
        import_key: null,
        cambios: null,
      };

      const updatedDeptoDraft: Departamento = {
        ...depto,
        estado: resultado,
        ultimo_resultado: resultado,
        fecha_ultima_visita: nowIso,
        comentarios: comentario.trim() ? comentario.trim() : depto.comentarios,
        updated_at: nowIso,
      };
      updatedDeptoDraft.prioridad = calcularPrioridad(updatedDeptoDraft, cur.configuracion);

      const nextDepartamentos = cur.departamentos.map((d) =>
        d.id === depto.id ? updatedDeptoDraft : d
      );

      const ops: Omit<SyncOperation, 'id' | 'createdAt'>[] = [
        { collection: 'visitas', action: 'set', docId: visita.id, payload: visita as unknown as Record<string, unknown> },
        { collection: 'departamentos', action: 'set', docId: updatedDeptoDraft.id, payload: updatedDeptoDraft as unknown as Record<string, unknown> },
      ];

      let nextEdificios = cur.edificios;
      let nextRondas = cur.rondas;

      if (edificio) {
        const activeBells = nextDepartamentos.filter(
          (d) => d.edificio_id === edificio.id && d.activo && d.estado !== 'no_llamar'
        );
        const contacted = activeBells.filter((d) => d.estado !== 'pendiente').length;
        let nextEstado: EstadoEdificio = edificio.estado;
        if (activeBells.length > 0) {
          if (contacted >= activeBells.length) nextEstado = 'revisado';
          else if (contacted > 0) nextEstado = 'en_proceso';
          else nextEstado = 'pendiente';
        }
        const updatedEd: Edificio = {
          ...edificio,
          ultima_visita: nowIso,
          estado: nextEstado,
          updated_at: nowIso,
        };
        nextEdificios = cur.edificios.map((e) => (e.id === edificio.id ? updatedEd : e));
        ops.push({ collection: 'edificios', action: 'set', docId: updatedEd.id, payload: updatedEd as unknown as Record<string, unknown> });

        const openRonda = cur.rondas.find(
          (r) => r.edificio_id === edificio.id && r.estado === 'abierta'
        );
        if (openRonda) {
          const updatedRonda: Ronda = {
            ...openRonda,
            total_timbres: activeBells.length,
            contactados: contacted,
          };
          nextRondas = cur.rondas.map((r) => (r.id === openRonda.id ? updatedRonda : r));
          ops.push({ collection: 'rondas', action: 'set', docId: updatedRonda.id, payload: updatedRonda as unknown as Record<string, unknown> });
        }
      }

      const resLabel = getResultadoLabel(resultado, cur.configuracion);
      const audit = makeAuditEntry({
        tipo_evento: 'visita',
        accion: `Predicación registrada (${resLabel})`,
        predicador: cleanPredicador,
        edificio,
        portero_nombre: portero?.nombre ?? '',
        departamento_etiqueta: visita.departamento_etiqueta,
        resultado: resLabel,
        detalle: `Ronda #${visita.ronda_numero}${cleanPredicador ? ` · Predicador: ${cleanPredicador}` : ''}${visita.comentario ? ` — "${visita.comentario}"` : ''}`,
        fecha_hora: nowIso,
      });

      const nextSnapshot: AppDataSnapshot = {
        ...cur,
        edificios: nextEdificios,
        departamentos: nextDepartamentos,
        rondas: nextRondas,
        visitas: [visita, ...cur.visitas],
      };

      await commitMutation(nextSnapshot, ops, audit);
      return visita;
    },
    [commitMutation, makeAuditEntry]
  );

  // --- REINICIAR SEGUIMIENTO ---
  const reiniciarSeguimiento = useCallback(
    async (edificioId: string) => {
      const cur = snapshotRef.current;
      const edificio = cur.edificios.find((e) => e.id === edificioId);
      if (!edificio) return;

      const deptosEd = cur.departamentos.filter((d) => d.edificio_id === edificioId);
      const rondasEd = cur.rondas.filter((r) => r.edificio_id === edificioId);

      const {
        edificioActualizado,
        rondaCerrada,
        nuevaRonda,
        departamentosActualizados,
      } = prepararNuevaRonda(edificio, deptosEd, rondasEd, cur.configuracion);

      const deptoMap = new Map(departamentosActualizados.map((d) => [d.id, d]));
      const nextDepartamentos = cur.departamentos.map((d) => deptoMap.get(d.id) ?? d);
      const nextRondas = [
        nuevaRonda,
        ...cur.rondas.map((r) => (rondaCerrada && r.id === rondaCerrada.id ? rondaCerrada : r)),
      ];

      const ops: Omit<SyncOperation, 'id' | 'createdAt'>[] = [
        { collection: 'edificios', action: 'set', docId: edificioActualizado.id, payload: edificioActualizado as unknown as Record<string, unknown> },
        { collection: 'rondas', action: 'set', docId: nuevaRonda.id, payload: nuevaRonda as unknown as Record<string, unknown> },
        ...departamentosActualizados.map((d) => ({
          collection: 'departamentos' as const,
          action: 'set' as const,
          docId: d.id,
          payload: d as unknown as Record<string, unknown>,
        })),
      ];
      if (rondaCerrada) {
        ops.push({ collection: 'rondas', action: 'set', docId: rondaCerrada.id, payload: rondaCerrada as unknown as Record<string, unknown> });
      }

      const audit = makeAuditEntry({
        tipo_evento: 'ronda',
        accion: `Nueva ronda #${edificioActualizado.ronda_numero} iniciada`,
        edificio: edificioActualizado,
        detalle: `${departamentosActualizados.length} timbres reorganizados por prioridad`,
      });

      await commitMutation(
        {
          ...cur,
          edificios: cur.edificios.map((e) => (e.id === edificioId ? edificioActualizado : e)),
          departamentos: nextDepartamentos,
          rondas: nextRondas,
        },
        ops,
        audit
      );
      showToast(`Ronda #${edificioActualizado.ronda_numero} iniciada`);
    },
    [commitMutation, makeAuditEntry, showToast]
  );

  // --- CONFIGURACIÓN & PIN ---
  const updateConfiguracion = useCallback(
    async (patch: Partial<Configuracion>) => {
      const cur = snapshotRef.current;
      const nextConfig: Configuracion = {
        ...cur.configuracion,
        ...patch,
        updated_at: nowUtcIso(),
      };
      let nextDepartamentos = cur.departamentos;
      const extraOps: Omit<SyncOperation, 'id' | 'createdAt'>[] = [];
      if (patch.prioridad_resultados || patch.resultados) {
        nextDepartamentos = cur.departamentos.map((d) => {
          if (d.prioridad_manual) return d;
          const p = calcularPrioridad(d, nextConfig);
          if (p !== d.prioridad) {
            const up = { ...d, prioridad: p, updated_at: nextConfig.updated_at };
            extraOps.push({
              collection: 'departamentos',
              action: 'set',
              docId: up.id,
              payload: up as unknown as Record<string, unknown>,
            });
            return up;
          }
          return d;
        });
      }

      const audit = makeAuditEntry({
        tipo_evento: 'configuracion',
        accion: 'Configuración actualizada',
        detalle: `Ciudad: ${nextConfig.ciudad} · Zona: ${nextConfig.zona_horaria}`,
        fecha_hora: nextConfig.updated_at,
      });

      await commitMutation(
        {
          ...cur,
          configuracion: nextConfig,
          departamentos: nextDepartamentos,
        },
        [
          {
            collection: 'configuracion',
            action: 'set',
            docId: nextConfig.id || 'default',
            payload: nextConfig as unknown as Record<string, unknown>,
          },
          ...extraOps,
        ],
        audit
      );
    },
    [commitMutation, makeAuditEntry]
  );

  const replaceFullSnapshot = useCallback(
    async (next: AppDataSnapshot) => {
      const audit = makeAuditEntry({
        tipo_evento: 'importacion',
        accion: 'Importación / actualización masiva',
        detalle: `Edificios: ${next.edificios.length}, Visitas: ${next.visitas.length}`,
      });
      const enriched: AppDataSnapshot = {
        ...next,
        auditoria_cambios: [audit, ...(next.auditoria_cambios ?? [])],
      };
      setSnapshot(enriched);
      await saveLocalSnapshot(enriched);
      if (userRef.current && (typeof navigator === 'undefined' || navigator.onLine)) {
        await pushSnapshotToRemote(userRef.current.uid, enriched);
      }
    },
    [makeAuditEntry]
  );

  const clearAllData = useCallback(async () => {
    const empty = createEmptySnapshot();
    const cur = snapshotRef.current;
    const ops: Omit<SyncOperation, 'id' | 'createdAt'>[] = [
      ...cur.edificios.map((e) => ({ collection: 'edificios' as const, action: 'delete' as const, docId: e.id })),
      ...cur.porteros.map((p) => ({ collection: 'porteros' as const, action: 'delete' as const, docId: p.id })),
      ...cur.departamentos.map((d) => ({ collection: 'departamentos' as const, action: 'delete' as const, docId: d.id })),
      ...cur.visitas.map((v) => ({ collection: 'visitas' as const, action: 'delete' as const, docId: v.id })),
      ...cur.rondas.map((r) => ({ collection: 'rondas' as const, action: 'delete' as const, docId: r.id })),
      ...cur.importaciones.map((i) => ({ collection: 'importaciones' as const, action: 'delete' as const, docId: i.id })),
    ];
    await saveSyncQueue([]);
    setPendingSyncCount(0);
    await commitMutation(empty, ops);
    showToast('Todos los datos han sido eliminados');
  }, [commitMutation, showToast]);

  return (
    <AppContext.Provider
      value={{
        snapshot,
        loading,
        user,
        isAdmin,
        activeEditor,
        canModify,
        authReady,
        isOnline,
        pendingSyncCount,
        syncing,
        toastMessage,
        showToast,
        syncNow,
        refreshAdminAudit,
        loginGoogle,
        logoutGoogle,
        requireEditorAuth,
        verifyEditorLogin,
        editorModalOpen,
        closeEditorModal,
        logoutEditor,
        createPerfilEditor,
        togglePerfilEditorActivo,
        resetPerfilEditorPassword,
        deletePerfilEditor,
        createEdificio,
        updateEdificio,
        deleteEdificio,
        createPortero,
        updatePortero,
        deletePortero,
        bulkGenerateDepartamentos,
        saveIntercomLayout,
        createDepartamento,
        updateDepartamento,
        deleteDepartamento,
        registrarVisita,
        reiniciarSeguimiento,
        updateConfiguracion,
        replaceFullSnapshot,
        clearAllData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

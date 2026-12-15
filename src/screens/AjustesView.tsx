import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { exportAdminAuditCsv } from '../lib/excelTools';
import { formatIsoDateForInput, formatShortDateTime } from '../lib/utils';
import type { TipoEventoAuditoria } from '../types/models';

export const AjustesView: React.FC = () => {
  const {
    snapshot,
    user,
    isAdmin,
    pendingSyncCount,
    syncing,
    syncNow,
    refreshAdminAudit,
    loginGoogle,
    logoutGoogle,
    createPerfilEditor,
    togglePerfilEditorActivo,
    resetPerfilEditorPassword,
    deletePerfilEditor,
    showToast,
  } = useApp();

  // Editor profiles creation & management state (admin only)
  const [profNombre, setProfNombre] = useState('');
  const [profUsuario, setProfUsuario] = useState('');
  const [profPassword, setProfPassword] = useState('');
  const [showProfPassword, setShowProfPassword] = useState(false);
  const [profError, setProfError] = useState('');
  const [creatingProf, setCreatingProf] = useState(false);

  const [editingPassId, setEditingPassId] = useState<string | null>(null);
  const [newPassValue, setNewPassValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Admin audit filters
  const [auditTab, setAuditTab] = useState<'edificios_dia' | 'todos_cambios'>('edificios_dia');
  const [auditEdificioId, setAuditEdificioId] = useState('todos');
  const [auditFecha, setAuditFecha] = useState('');
  const [auditTipo, setAuditTipo] = useState<'todos' | TipoEventoAuditoria>('todos');
  const [refreshingAudit, setRefreshingAudit] = useState(false);

  const filteredAuditLogs = useMemo(() => {
    if (!isAdmin) return [];
    const tz = snapshot.configuracion.zona_horaria || 'America/Argentina/Salta';
    return [...snapshot.auditoria_cambios]
      .filter((item) => {
        if (auditEdificioId !== 'todos' && item.edificio_id !== auditEdificioId) return false;
        if (auditTipo !== 'todos' && item.tipo_evento !== auditTipo) return false;
        if (auditFecha && formatIsoDateForInput(item.fecha_hora, tz) !== auditFecha) return false;
        return true;
      })
      .sort((a, b) => b.fecha_hora.localeCompare(a.fecha_hora));
  }, [
    isAdmin,
    snapshot.auditoria_cambios,
    snapshot.configuracion.zona_horaria,
    auditEdificioId,
    auditTipo,
    auditFecha,
  ]);

  const preachingByBuildingAndDay = useMemo(() => {
    if (!isAdmin) return [];
    interface DayGroup {
      key: string;
      edificio_id: string;
      edificio_nombre: string;
      edificio_direccion: string;
      fecha_dia: string;
      fecha_hora_ultimo: string;
      primera_hora: string;
      ultima_hora: string;
      timbresSet: Set<string>;
      predicadoresSet: Set<string>;
      registros: typeof filteredAuditLogs;
    }
    const groups = new Map<string, DayGroup>();

    for (const item of filteredAuditLogs) {
      if (item.tipo_evento !== 'visita') continue;
      const bKey = item.edificio_id || item.edificio_direccion || item.edificio_nombre || 'sin_edificio';
      const key = `${bKey}__${item.fecha_dia}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          edificio_id: item.edificio_id,
          edificio_nombre: item.edificio_nombre || item.edificio_direccion || 'Edificio',
          edificio_direccion: item.edificio_direccion || item.edificio_nombre || 'Sin dirección',
          fecha_dia: item.fecha_dia,
          fecha_hora_ultimo: item.fecha_hora,
          primera_hora: item.hora_local,
          ultima_hora: item.hora_local,
          timbresSet: new Set<string>(),
          predicadoresSet: new Set<string>(),
          registros: [],
        };
        groups.set(key, g);
      }
      if (item.fecha_hora > g.fecha_hora_ultimo) {
        g.fecha_hora_ultimo = item.fecha_hora;
      }
      if (item.hora_local && (!g.primera_hora || item.hora_local < g.primera_hora)) {
        g.primera_hora = item.hora_local;
      }
      if (item.hora_local && (!g.ultima_hora || item.hora_local > g.ultima_hora)) {
        g.ultima_hora = item.hora_local;
      }
      if (item.departamento_etiqueta) g.timbresSet.add(item.departamento_etiqueta);
      const who = item.predicador || item.actor_email;
      if (who) g.predicadoresSet.add(who);
      g.registros.push(item);
    }

    return Array.from(groups.values())
      .map((g) => ({
        key: g.key,
        edificio_id: g.edificio_id,
        edificio_nombre: g.edificio_nombre,
        edificio_direccion: g.edificio_direccion,
        fecha_dia: g.fecha_dia,
        fecha_hora_ultimo: g.fecha_hora_ultimo,
        primera_hora: g.primera_hora,
        ultima_hora: g.ultima_hora,
        total_visitas: g.registros.length,
        timbres_unicos: g.timbresSet.size,
        predicadores: Array.from(g.predicadoresSet),
        registros: [...g.registros].sort((a, b) => a.fecha_hora.localeCompare(b.fecha_hora)),
      }))
      .sort((a, b) => b.fecha_hora_ultimo.localeCompare(a.fecha_hora_ultimo));
  }, [isAdmin, filteredAuditLogs]);

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfError('');
    setCreatingProf(true);
    try {
      const res = await createPerfilEditor({
        nombre: profNombre,
        usuario: profUsuario,
        password: profPassword,
      });
      if (!res.ok) {
        setProfError(res.error || 'No se pudo crear el perfil');
        return;
      }
      setProfNombre('');
      setProfUsuario('');
      setProfPassword('');
      setShowProfPassword(false);
    } finally {
      setCreatingProf(false);
    }
  };

  return (
    <div className="flex flex-col flex-1">
      {/* Encabezado */}
      <header className="px-page-margin pt-gutter-xl pb-gutter-md flex items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-section-label uppercase text-slate-muted select-none">
            ADMINISTRACIÓN
          </span>
          <h1 className="font-display text-display-md-mobile text-light-on-surface dark:text-dark-on-surface select-none">
            Ajustes
          </h1>
        </div>
      </header>

      <main className="flex-1 px-page-margin flex flex-col gap-gutter-xl pb-10">
        {/* Acceso exclusivo de Administradores */}
        <section aria-label="Acceso de administrador" className="flex flex-col gap-gutter-sm">
          <span className="font-label text-section-label uppercase text-slate-muted select-none">
            ACCESO DE ADMINISTRADOR
          </span>
          <article className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-start gap-gutter-md">
              <div className="w-10 h-10 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  admin_panel_settings
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface select-none truncate">
                  {isAdmin
                    ? user?.email || 'Administrador conectado'
                    : user
                      ? user.email || 'Cuenta sin permisos'
                      : 'Iniciar sesión como administrador'}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted select-text">
                  {isAdmin
                    ? pendingSyncCount > 0
                      ? `Conectado como administrador. Hay ${pendingSyncCount} cambios pendientes por sincronizar.`
                      : 'Conectado como administrador. Puedes gestionar perfiles de modificación y consultar la base de auditoría.'
                    : user
                      ? 'Esta cuenta no tiene permisos de administrador. Cierra sesión para ingresar con una cuenta autorizada.'
                      : 'Solo los administradores pueden iniciar sesión aquí para crear perfiles con usuario y contraseña y revisar los registros por edificio, día y hora.'}
                </p>
              </div>
            </div>

            {isAdmin ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <button
                  type="button"
                  onClick={syncNow}
                  disabled={syncing}
                  className="min-h-touch-min px-gutter-lg rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg select-none inline-flex items-center justify-center gap-gutter-sm"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    sync
                  </span>
                  <span>{syncing ? 'Sincronizando...' : 'Sincronizar ahora'}</span>
                </button>
                <button
                  type="button"
                  onClick={logoutGoogle}
                  className="min-h-touch-min px-gutter-lg rounded-md bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface font-label text-label-lg select-none inline-flex items-center justify-center gap-gutter-sm"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    logout
                  </span>
                  <span>Cerrar sesión</span>
                </button>
              </div>
            ) : user ? (
              <button
                type="button"
                onClick={logoutGoogle}
                className="min-h-touch-min w-full px-gutter-lg py-gutter-md rounded-md bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface font-label text-label-lg select-none inline-flex items-center justify-center gap-gutter-sm"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  logout
                </span>
                <span>Cerrar sesión</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={loginGoogle}
                className="min-h-touch-min w-full px-gutter-lg py-gutter-md rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg select-none inline-flex items-center justify-center gap-gutter-sm transition-colors duration-100 active:scale-95"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  login
                </span>
                <span>Iniciar sesión como administrador</span>
              </button>
            )}
          </article>
        </section>

        {/* Secciones exclusivas dentro de la sesión de administrador */}
        {isAdmin && (
          <>
            {/* Regla de permisos de edificios */}
            <section
              aria-label="Configuración de permisos de edificios"
              className="flex flex-col gap-gutter-sm"
            >
              <span className="font-label text-section-label uppercase text-slate-muted select-none">
                CONFIGURACIÓN DE PERMISOS DE EDIFICIOS
              </span>
              <article className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg shadow-sm flex items-start gap-gutter-md">
                <div className="w-10 h-10 rounded-full bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    verified_user
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                    Alta y baja de edificios exclusiva de administradores
                  </h3>
                  <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Solo los administradores pueden sumar edificios nuevos o quitar edificios ya creados. El resto de las personas solo verá la barra de búsqueda para buscar por dirección o nombre el edificio que le corresponde predicar.
                  </p>
                </div>
              </article>
            </section>

            {/* Perfiles con permiso para modificar */}
            <section
              aria-label="Perfiles autorizados para modificar"
              className="flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-section-label uppercase text-slate-muted select-none">
                  PERFILES CON PERMISO DE MODIFICACIÓN
                </span>
                <span className="font-label text-label-md text-slate-muted tabular-nums">
                  {snapshot.perfiles_editores.length} perfil(es)
                </span>
              </div>

              <article className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
                <form onSubmit={handleCreateProfile} className="flex flex-col gap-gutter-sm">
                  <div className="flex flex-col gap-0.5">
                    <h3 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                      Crear nuevo perfil autorizado
                    </h3>
                    <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Las personas con este perfil podrán modificar porteros, timbres, notas y rondas ingresando previamente su usuario y contraseña. No podrán agregar ni eliminar edificios (exclusivo de administradores).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="prof-nombre"
                        className="font-label text-section-label uppercase text-slate-muted"
                      >
                        NOMBRE Y APELLIDO *
                      </label>
                      <input
                        id="prof-nombre"
                        type="text"
                        required
                        value={profNombre}
                        onChange={(e) => setProfNombre(e.target.value)}
                        placeholder="Ej: Carlos Gómez"
                        className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="prof-usuario"
                        className="font-label text-section-label uppercase text-slate-muted"
                      >
                        USUARIO *
                      </label>
                      <input
                        id="prof-usuario"
                        type="text"
                        required
                        autoCapitalize="none"
                        autoCorrect="off"
                        value={profUsuario}
                        onChange={(e) => setProfUsuario(e.target.value)}
                        placeholder="Ej: cgomez"
                        className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="prof-password"
                        className="font-label text-section-label uppercase text-slate-muted"
                      >
                        CONTRASEÑA *
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="prof-password"
                          type={showProfPassword ? 'text' : 'password'}
                          required
                          minLength={4}
                          value={profPassword}
                          onChange={(e) => setProfPassword(e.target.value)}
                          placeholder="Mín. 4 caracteres"
                          className="w-full min-h-touch-min pl-3 pr-10 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md"
                        />
                        <button
                          type="button"
                          onClick={() => setShowProfPassword((v) => !v)}
                          aria-label={showProfPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                          className="absolute right-1 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md text-slate-muted"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            {showProfPassword ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {profError && (
                    <p className="font-label text-label-md text-light-error dark:text-dark-error">
                      {profError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={creatingProf}
                    className="min-h-touch-min px-gutter-lg rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg self-start inline-flex items-center gap-gutter-xs disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      person_add
                    </span>
                    <span>{creatingProf ? 'Creando...' : 'Crear perfil'}</span>
                  </button>
                </form>

                {/* Listado de perfiles */}
                <div className="pt-gutter-md border-t border-light-outline dark:border-dark-outline flex flex-col gap-gutter-sm">
                  <span className="font-label text-section-label uppercase text-slate-muted">
                    PERFILES CREADOS ({snapshot.perfiles_editores.length})
                  </span>

                  {snapshot.perfiles_editores.length === 0 ? (
                    <p className="font-body text-body-md text-slate-muted py-2">
                      Todavía no creaste perfiles autorizados. Agrega uno arriba para habilitar modificaciones con usuario y contraseña.
                    </p>
                  ) : (
                    <div className="divide-y divide-light-outline dark:divide-dark-outline border border-light-outline dark:border-dark-outline rounded-md">
                      {snapshot.perfiles_editores.map((perf) => (
                        <div
                          key={perf.id}
                          className="p-gutter-md flex flex-col gap-2 bg-light-surface dark:bg-dark-surface/40"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                                  {perf.nombre}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded font-label text-[11px] uppercase ${
                                    perf.activo
                                      ? 'bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container'
                                      : 'bg-light-surface-muted dark:bg-dark-surface-muted text-slate-muted'
                                  }`}
                                >
                                  {perf.activo ? 'Activo' : 'Desactivado'}
                                </span>
                              </div>
                              <span className="font-body text-body-md text-slate-muted tabular-nums">
                                Usuario: @{perf.usuario} · Creado:{' '}
                                {formatShortDateTime(perf.created_at, snapshot.configuracion.zona_horaria)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
                              <button
                                type="button"
                                onClick={() => togglePerfilEditorActivo(perf.id, !perf.activo)}
                                className="min-h-[38px] px-3 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-md"
                              >
                                {perf.activo ? 'Desactivar' : 'Activar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPassId(editingPassId === perf.id ? null : perf.id);
                                  setNewPassValue('');
                                }}
                                className="min-h-[38px] px-3 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-md"
                              >
                                Cambiar clave
                              </button>
                              {confirmDeleteId === perf.id ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deletePerfilEditor(perf.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="min-h-[38px] px-3 rounded-md bg-status-red text-white font-label text-label-md"
                                >
                                  Confirmar eliminar
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(perf.id)}
                                  className="min-h-[38px] px-3 rounded-md bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-label text-label-md"
                                >
                                  Eliminar
                                </button>
                              )}
                            </div>
                          </div>

                          {editingPassId === perf.id && (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (newPassValue.length < 4) {
                                  showToast('La contraseña debe tener al menos 4 caracteres');
                                  return;
                                }
                                await resetPerfilEditorPassword(perf.id, newPassValue);
                                setEditingPassId(null);
                                setNewPassValue('');
                              }}
                              className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-light-outline dark:border-dark-outline"
                            >
                              <input
                                type="password"
                                minLength={4}
                                value={newPassValue}
                                onChange={(e) => setNewPassValue(e.target.value)}
                                placeholder={`Nueva contraseña para @${perf.usuario}`}
                                className="flex-1 min-h-touch-min px-3 rounded-md bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-body text-body-md"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPassId(null);
                                    setNewPassValue('');
                                  }}
                                  className="min-h-touch-min px-3 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="submit"
                                  className="min-h-touch-min px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md"
                                >
                                  Guardar clave
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            </section>

            {/* Base de Auditoría y Predicación (Solo Administradores) */}
            <section
              aria-label="Base de auditoría de administradores"
              className="flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-section-label uppercase text-slate-muted select-none">
                  BASE DE AUDITORÍA Y PREDICACIÓN (SOLO ADMIN)
                </span>
                <span className="font-label text-label-md text-slate-muted tabular-nums">
                  {filteredAuditLogs.length} evento(s)
                </span>
              </div>

              <article className="bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-lg p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-light-surface-muted dark:bg-dark-surface-muted">
                    <button
                      type="button"
                      onClick={() => setAuditTab('edificios_dia')}
                      className={`min-h-[38px] px-3 rounded-md font-label text-label-md transition-colors ${
                        auditTab === 'edificios_dia'
                          ? 'bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface shadow-xs'
                          : 'text-slate-muted'
                      }`}
                    >
                      Por edificio y día ({preachingByBuildingAndDay.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditTab('todos_cambios')}
                      className={`min-h-[38px] px-3 rounded-md font-label text-label-md transition-colors ${
                        auditTab === 'todos_cambios'
                          ? 'bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface dark:text-dark-on-surface shadow-xs'
                          : 'text-slate-muted'
                      }`}
                    >
                      Todos los cambios ({filteredAuditLogs.length})
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <button
                      type="button"
                      disabled={refreshingAudit}
                      onClick={async () => {
                        setRefreshingAudit(true);
                        try {
                          await refreshAdminAudit();
                          showToast('Base de auditoría actualizada desde la nube');
                        } finally {
                          setRefreshingAudit(false);
                        }
                      }}
                      className="min-h-touch-min px-3 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface font-label text-label-md inline-flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        cloud_sync
                      </span>
                      <span>{refreshingAudit ? 'Actualizando...' : 'Actualizar nube'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportAdminAuditCsv(filteredAuditLogs);
                        showToast('Auditoría CSV exportada');
                      }}
                      className="min-h-touch-min px-3 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md inline-flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        download
                      </span>
                      <span>Exportar CSV</span>
                    </button>
                  </div>
                </div>

                {/* Filtros de auditoría */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                  <select
                    value={auditEdificioId}
                    onChange={(e) => setAuditEdificioId(e.target.value)}
                    aria-label="Filtrar auditoría por edificio"
                    className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md"
                  >
                    <option value="todos">Todos los edificios</option>
                    {snapshot.edificios.map((ed) => (
                      <option key={ed.id} value={ed.id}>
                        {ed.direccion || ed.nombre}
                      </option>
                    ))}
                  </select>

                  <input
                    type="date"
                    value={auditFecha}
                    onChange={(e) => setAuditFecha(e.target.value)}
                    aria-label="Filtrar auditoría por día"
                    className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md"
                  />

                  <select
                    value={auditTipo}
                    onChange={(e) => setAuditTipo(e.target.value as 'todos' | TipoEventoAuditoria)}
                    aria-label="Filtrar auditoría por tipo de cambio"
                    className="min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline font-label text-label-md"
                  >
                    <option value="todos">Todos los tipos</option>
                    <option value="visita">Predicación / Visitas</option>
                    <option value="edificio">Edificios</option>
                    <option value="portero">Porteros</option>
                    <option value="departamento">Timbres</option>
                    <option value="ronda">Rondas</option>
                    <option value="perfil">Perfiles editores</option>
                  </select>
                </div>

                {auditTab === 'edificios_dia' ? (
                  preachingByBuildingAndDay.length === 0 ? (
                    <p className="font-body text-body-md text-slate-muted py-4 text-center">
                      No hay registros de predicación por edificio para los filtros seleccionados.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-gutter-sm max-h-[420px] overflow-y-auto pr-1">
                      {preachingByBuildingAndDay.map((group) => (
                        <div
                          key={group.key}
                          className="border border-light-outline dark:border-dark-outline rounded-md bg-light-surface dark:bg-dark-surface/50 p-gutter-md flex flex-col gap-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-col">
                              <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                                {group.edificio_direccion}
                              </span>
                              {group.edificio_nombre !== group.edificio_direccion && (
                                <span className="font-label text-label-md text-slate-muted">
                                  {group.edificio_nombre}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 tabular-nums">
                              <span className="px-2.5 py-1 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-label-md">
                                Día: {group.fecha_dia}
                              </span>
                              <span className="px-2.5 py-1 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted font-label text-label-md">
                                {group.primera_hora === group.ultima_hora
                                  ? `Hora: ${group.primera_hora}`
                                  : `${group.primera_hora} – ${group.ultima_hora}`}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 font-label text-label-md text-slate-muted tabular-nums">
                            <span>{group.total_visitas} timbre(s) registrado(s)</span>
                            <span>·</span>
                            <span>{group.timbres_unicos} único(s)</span>
                            {group.predicadores.length > 0 && (
                              <>
                                <span>·</span>
                                <span>Predicó: {group.predicadores.join(', ')}</span>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {group.registros.map((reg) => (
                              <span
                                key={reg.id}
                                className="px-2 py-1 rounded bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline font-label text-label-md tabular-nums"
                                title={`${reg.predicador || reg.actor_email} · ${reg.portero_nombre} · ${reg.detalle}`}
                              >
                                {reg.hora_local} · {reg.departamento_etiqueta || 'Timbre'} ({reg.resultado})
                                {reg.predicador ? ` · ${reg.predicador}` : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : filteredAuditLogs.length === 0 ? (
                  <p className="font-body text-body-md text-slate-muted py-4 text-center">
                    No hay cambios registrados en la bitácora para los filtros seleccionados.
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline dark:divide-dark-outline border border-light-outline dark:border-dark-outline rounded-md max-h-[420px] overflow-y-auto">
                    {filteredAuditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-light-surface dark:bg-dark-surface/40"
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                              {log.accion}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-light-surface-muted dark:bg-dark-surface-muted font-label text-[11px] uppercase text-slate-muted">
                              {log.tipo_evento}
                            </span>
                          </div>
                          <span className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
                            {[
                              log.edificio_direccion || log.edificio_nombre,
                              log.portero_nombre,
                              log.departamento_etiqueta,
                              log.resultado,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          {(log.predicador || log.detalle) && (
                            <span className="font-label text-label-md text-slate-muted">
                              {[log.predicador ? `Predicador: ${log.predicador}` : '', log.detalle]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col sm:items-end shrink-0 tabular-nums">
                          <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                            {log.fecha_dia} · {log.hora_local}
                          </span>
                          <span className="font-label text-label-md text-slate-muted">
                            {log.actor_email || 'sistema'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            </section>
          </>
        )}
      </main>
    </div>
  );
};

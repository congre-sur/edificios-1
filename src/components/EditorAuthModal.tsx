import React, { useState } from 'react';
import { useApp } from '../context/AppContext';

export const EditorAuthModal: React.FC = () => {
  const { editorModalOpen, closeEditorModal, verifyEditorLogin } = useApp();
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  if (!editorModalOpen) return null;

  const handleClose = () => {
    setUsuario('');
    setPassword('');
    setError('');
    setShowPass(false);
    closeEditorModal();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!usuario.trim() || !password) {
      setError('Ingresa tu usuario y contraseña');
      return;
    }
    setChecking(true);
    const res = await verifyEditorLogin(usuario, password);
    setChecking(false);
    if (!res.ok) {
      setError(res.error || 'No se pudo iniciar sesión');
      setPassword('');
    } else {
      setUsuario('');
      setPassword('');
      setShowPass(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-auth-title"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-sm bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline rounded-t-3xl sm:rounded-xl p-6 flex flex-col gap-4 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-[22px] text-light-primary dark:text-dark-primary"
              aria-hidden="true"
            >
              badge
            </span>
            <h2
              id="editor-auth-title"
              className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface"
            >
              Acceso para modificar
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar"
            className="min-h-touch-min min-w-[44px] inline-flex items-center justify-center rounded-full text-slate-muted hover:bg-light-surface-muted dark:hover:bg-dark-surface-muted"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <p className="font-body text-body-md text-light-on-surface-muted dark:text-dark-on-surface-muted">
          Para crear o modificar edificios, porteros o timbres ingresa con el usuario y contraseña asignados por un administrador.
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="editor-login-user"
              className="font-label text-section-label uppercase text-slate-muted"
            >
              USUARIO
            </label>
            <input
              id="editor-login-user"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              autoFocus
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder="Ej: jperez"
              className="w-full min-h-touch-min px-3 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="editor-login-pass"
              className="font-label text-section-label uppercase text-slate-muted"
            >
              CONTRASEÑA
            </label>
            <div className="relative flex items-center">
              <input
                id="editor-login-pass"
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Contraseña"
                className="w-full min-h-touch-min pl-3 pr-11 rounded-md bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="absolute right-1 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md text-slate-muted"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {showPass ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
          </div>

          {error && (
            <p className="font-label text-label-md text-light-error dark:text-dark-error text-center">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-touch-min px-4 rounded-md bg-light-surface-muted dark:bg-dark-surface-muted text-light-on-surface dark:text-dark-on-surface font-label text-label-lg select-none"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={checking}
              className="min-h-touch-min px-4 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg select-none disabled:opacity-60"
            >
              {checking ? 'Verificando...' : 'Ingresar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

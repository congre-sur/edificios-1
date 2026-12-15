import type { Configuracion, Prioridad, ResultadoConfig } from '../types/models';

export const DEFAULT_TIMEZONE = 'America/Argentina/Salta';

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateSafeId(prefix = 'id'): string {
  const rand = generateUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

export function generatePasswordSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return generateUUID().replace(/-/g, '').slice(0, 32);
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '');
}

export async function hashEditorPassword(
  password: string,
  providedSalt?: string
): Promise<{ salt: string; hash: string }> {
  const salt = providedSalt || generatePasswordSalt();
  const clean = password;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(clean),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(salt),
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const hash = Array.from(new Uint8Array(derived))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return { salt, hash };
  }
  // Fallback deterministic digest if WebCrypto subtle is unavailable
  const combined = `${salt}:${clean}`;
  let h1 = 2166136261;
  let h2 = 3735928559;
  for (let i = 0; i < combined.length; i++) {
    h1 ^= combined.charCodeAt(i);
    h1 = Math.imul(h1, 16777619);
    h2 ^= combined.charCodeAt(i) + i;
    h2 = Math.imul(h2, 2246822519);
  }
  return {
    salt,
    hash: `fb_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 ^ h2 >>> 0).toString(16).padStart(8, '0')}${(h1 + h2 >>> 0).toString(16).padStart(8, '0')}`,
  };
}

export async function verifyEditorPassword(
  password: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!password || !salt || !expectedHash) return false;
  const { hash } = await hashEditorPassword(password, salt);
  if (hash.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) {
    diff |= hash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(clean);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic digest if WebCrypto subtle is unavailable
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fallback_${(h >>> 0).toString(16)}`;
}

const PIN_UNLOCK_KEY = 'pe_pin_unlocked_until';
const PIN_SESSION_MS = 15 * 60 * 1000;

export function isPinUnlocked(pinHash: string): boolean {
  if (!pinHash) return true;
  try {
    const raw = sessionStorage.getItem(PIN_UNLOCK_KEY);
    if (!raw) return false;
    const expiresAt = Number(raw);
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
      sessionStorage.removeItem(PIN_UNLOCK_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function unlockPinSession(): void {
  try {
    sessionStorage.setItem(PIN_UNLOCK_KEY, String(Date.now() + PIN_SESSION_MS));
  } catch {
    // ignore storage errors
  }
}

export function lockPinSession(): void {
  try {
    sessionStorage.removeItem(PIN_UNLOCK_KEY);
  } catch {
    // ignore
  }
}

export function normalizeAddress(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}

export function formatShortDateTime(isoUtc: string | null | undefined, timeZone = DEFAULT_TIMEZONE): string {
  if (!isoUtc) return 'Sin visitas';
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return String(isoUtc);
  try {
    const parts = new Intl.DateTimeFormat('es-AR', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')}/${get('month')} · ${get('hour')}:${get('minute')}`;
  } catch {
    return d.toLocaleString('es-AR');
  }
}

export function formatDateOnly(isoUtc: string | null | undefined, timeZone = DEFAULT_TIMEZONE): string {
  if (!isoUtc) return '';
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  } catch {
    return d.toLocaleDateString('es-AR');
  }
}

export function formatTimeOnly(isoUtc: string | null | undefined, timeZone = DEFAULT_TIMEZONE): string {
  if (!isoUtc) return '';
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  }
}

export function formatIsoDateForInput(isoUtc: string | null | undefined, timeZone = DEFAULT_TIMEZONE): string {
  if (!isoUtc) return '';
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export const DEFAULT_RESULTADOS: ResultadoConfig[] = [
  { id: 'atendio', nombre: 'Atendió', color: 'green', icono: 'check_circle', activo: true, prioridad: 'baja' },
  { id: 'no_atendio', nombre: 'No atendió', color: 'red', icono: 'cancel', activo: true, prioridad: 'alta' },
  { id: 'no_disponible', nombre: 'No disponible', color: 'blue', icono: 'schedule', activo: true, prioridad: 'media' },
  { id: 'no_llamar', nombre: 'No llamar nuevamente', color: 'slate', icono: 'block', activo: true, prioridad: 'baja' },
  { id: 'pendiente', nombre: 'Pendiente', color: 'orange', icono: 'hourglass_empty', activo: true, prioridad: 'media' },
  { id: 'otro', nombre: 'Otro', color: 'slate', icono: 'more_horiz', activo: false, prioridad: 'media' },
];

export const DEFAULT_PRIORIDAD_MAP: Record<string, Prioridad> = {
  atendio: 'baja',
  no_atendio: 'alta',
  no_disponible: 'media',
  no_llamar: 'baja',
  pendiente: 'media',
  otro: 'media',
};

export const ADMIN_EMAIL = 'olaftincho@gmail.com';

export function isAdminEmail(email: string | null | undefined): boolean {
  return (email ?? '').trim().toLowerCase() === ADMIN_EMAIL;
}

export function createDefaultConfig(): Configuracion {
  return {
    id: 'default',
    nombre_app: 'Predicación en Edificios',
    ciudad: 'Santa Rosa',
    zona_horaria: DEFAULT_TIMEZONE,
    pin_hash: '',
    resultados: DEFAULT_RESULTADOS.map((r) => ({ ...r })),
    prioridad_resultados: { ...DEFAULT_PRIORIDAD_MAP },
    updated_at: nowUtcIso(),
  };
}

export function getResultadoLabel(id: string | null | undefined, config: Configuracion): string {
  if (!id) return 'Sin visitas';
  const found = config.resultados.find((r) => r.id === id);
  if (found) return found.nombre;
  const fallbacks: Record<string, string> = {
    atendio: 'Atendió',
    no_atendio: 'No atendió',
    no_disponible: 'No disponible',
    no_llamar: 'No llamar nuevamente',
    pendiente: 'Pendiente',
    otro: 'Otro',
  };
  return fallbacks[id] ?? id;
}

export function sanitizeStr(value: string | null | undefined, maxLen: number): string {
  return (value ?? '').toString().slice(0, maxLen);
}

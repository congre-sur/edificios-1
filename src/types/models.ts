export type EstadoEdificio =
  | 'sin_revisar'
  | 'pendiente'
  | 'en_proceso'
  | 'revisado'
  | 'tareas_pendientes';

export type TipoNumeracion =
  | 'correlativa'
  | 'piso_departamento'
  | 'planta_baja'
  | 'letras'
  | 'personalizada';

export type Prioridad = 'alta' | 'media' | 'baja';

export type EstadoDepartamento =
  | 'pendiente'
  | 'atendio'
  | 'no_atendio'
  | 'no_disponible'
  | 'no_llamar'
  | 'otro'
  | string;

export type OrigenVisita = 'manual' | 'importacion' | 'correccion';

export interface Edificio {
  id: string;
  nombre: string;
  direccion: string;
  direccion_normalizada: string;
  ciudad: string;
  estado: EstadoEdificio;
  ultima_visita: string | null;
  ronda_inicio: string | null;
  ronda_numero: number;
  comentarios: string;
  updated_at: string;
}

export interface Portero {
  id: string;
  edificio_id: string;
  nombre: string;
  tipo_numeracion: TipoNumeracion;
  cantidad_timbres: number;
  columnas: number;
  filas: number;
  comentarios: string;
  orden: number;
  updated_at: string;
}

export interface Departamento {
  id: string;
  uid: string; // Immutable UUID v4
  edificio_id: string;
  portero_id: string;
  etiqueta: string;
  descripcion: string;
  piso: string;
  letra: string;
  notas: string;
  activo: boolean;
  fila: number;
  columna: number;
  ancho: number;
  alto: number;
  prioridad: Prioridad;
  prioridad_manual: boolean;
  orden: number;
  estado: EstadoDepartamento;
  ultimo_resultado: string | null;
  fecha_ultima_visita: string | null;
  comentarios: string;
  updated_at: string;
}

export interface Visita {
  id: string;
  edificio_id: string;
  edificio_nombre: string;
  edificio_direccion: string;
  portero_id: string;
  portero_nombre: string;
  departamento_id: string;
  timbre_uid: string;
  departamento_etiqueta: string;
  resultado: string;
  comentario: string;
  fecha_hora: string; // UTC ISO-8601
  fecha: string;
  hora: string;
  zona_horaria: string;
  ronda_inicio: string | null;
  ronda_numero: number;
  usuario: string;
  origen: OrigenVisita;
  import_key: string | null;
  cambios: string | null;
}

export interface Ronda {
  id: string;
  edificio_id: string;
  numero: number;
  inicio: string;
  fin: string | null;
  estado: 'abierta' | 'cerrada';
  total_timbres: number;
  contactados: number;
}

export interface Importacion {
  id: string;
  archivo: string;
  hoja: string;
  filas: number;
  importados: number;
  omitidos: number;
  errores: number;
  creados: Record<string, number>;
  detalle: string;
  usuario: string;
  fecha: string;
}

export interface ResultadoConfig {
  id: string;
  nombre: string;
  color: 'green' | 'red' | 'blue' | 'orange' | 'slate';
  icono: string;
  activo: boolean;
  prioridad: Prioridad;
}

export interface Configuracion {
  id: string;
  nombre_app: string;
  ciudad: string;
  zona_horaria: string;
  pin_hash: string;
  resultados: ResultadoConfig[];
  prioridad_resultados: Record<string, Prioridad>;
  updated_at: string;
}

export type TipoEventoAuditoria =
  | 'visita'
  | 'edificio'
  | 'portero'
  | 'departamento'
  | 'ronda'
  | 'configuracion'
  | 'importacion'
  | 'perfil';

export interface AuditoriaCambio {
  id: string;
  actor_uid: string;
  actor_email: string;
  tipo_evento: TipoEventoAuditoria;
  accion: string;
  predicador: string;
  edificio_id: string;
  edificio_nombre: string;
  edificio_direccion: string;
  portero_nombre: string;
  departamento_etiqueta: string;
  resultado: string;
  detalle: string;
  fecha_hora: string; // UTC ISO-8601
  fecha_dia: string; // dd/MM/yyyy
  hora_local: string; // HH:mm
  zona_horaria: string;
}

export interface PerfilEditor {
  id: string;
  nombre: string;
  usuario: string;
  password_salt: string;
  password_hash: string;
  activo: boolean;
  creado_por: string;
  created_at: string;
  updated_at: string;
}

export interface SyncOperation {
  id: string;
  collection:
    | 'configuracion'
    | 'edificios'
    | 'porteros'
    | 'departamentos'
    | 'visitas'
    | 'rondas'
    | 'importaciones'
    | 'auditoria_cambios'
    | 'perfiles_editores';
  action: 'set' | 'delete';
  docId: string;
  payload?: Record<string, unknown>;
  createdAt: string;
}

export interface AppDataSnapshot {
  configuracion: Configuracion;
  edificios: Edificio[];
  porteros: Portero[];
  departamentos: Departamento[];
  visitas: Visita[];
  rondas: Ronda[];
  importaciones: Importacion[];
  auditoria_cambios: AuditoriaCambio[];
  perfiles_editores: PerfilEditor[];
}

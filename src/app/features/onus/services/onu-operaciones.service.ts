import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface OnuMovimiento {
  id: number;
  tipo: string;
  fecha: string;
  estadoAnterior?: string;
  estadoNuevo?: string;
  usuario?: string;
  cargo?: string;
  almacen?: string;
  detalle?: string;
  checklist?: string | null;
  checklistCompleto?: boolean | null;
}

export interface OnuItemOperacion {
  onuId: number;
  observaciones?: string;
}

export type TipoDestino = 'USUARIO' | 'EMPRESA' | 'CLIENTE';
export type DestinoRetiro = 'ALMACEN' | 'TECNICO' | 'CLIENTE';
export type CargoUsuario = 'Técnico' | 'Administrador' | 'Encargado';

export interface LoteRequest {
  fecha?: string;
  tipoDestino?: TipoDestino;
  cargo?: CargoUsuario;
  empresa?: string;
  clienteId?: number;
  contrato?: number;
  usuario?: string;
  almacen?: string;
  observaciones?: string;
  checklist?: string;
  observacionChecklist?: string;
  items: OnuItemOperacion[];
}

export interface DiagnosticoRequest {
  fecha?: string;
  onuId: number;
  estadoNuevo: 'Disponible' | 'Defectuoso' | 'Observado' | 'Mantenimiento';
  diagnostico: string;
  almacen?: string;
}

@Injectable({ providedIn: 'root' })
export class OnuOperacionesService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/onu-operaciones`;

  asignar(body: LoteRequest): Observable<OnuMovimiento[]> {
    return this.http.post<OnuMovimiento[]>(`${this.apiUrl}/asignar`, body);
  }

  transferir(body: LoteRequest): Observable<OnuMovimiento[]> {
    return this.http.post<OnuMovimiento[]>(`${this.apiUrl}/transferir`, body);
  }

  retirar(body: Omit<LoteRequest, 'tipoDestino'> & { tipoDestino: DestinoRetiro }): Observable<OnuMovimiento[]> {
    return this.http.post<OnuMovimiento[]>(`${this.apiUrl}/retirar`, body);
  }

  recojo(body: LoteRequest): Observable<OnuMovimiento[]> {
    return this.http.post<OnuMovimiento[]>(`${this.apiUrl}/recojo`, body);
  }

  diagnosticar(body: DiagnosticoRequest): Observable<OnuMovimiento> {
    return this.http.post<OnuMovimiento>(`${this.apiUrl}/diagnostico`, body);
  }

  movimientosDe(onuId: number): Observable<OnuMovimiento[]> {
    return this.http.get<OnuMovimiento[]>(`${this.apiUrl}/movimientos/onu/${onuId}`);
  }
}

export function mensajeError(err: any, porDefecto = 'No se pudo completar la operación'): string {
  const e = err?.error;
  if (typeof e === 'string' && e.trim()) return e;
  return e?.message || porDefecto;
}

export function hoyISO(): string {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
}

export function nombreUsuario(u: any): string {
  const nombre = [u?.profile?.name, u?.profile?.lastName].filter(Boolean).join(' ').trim();
  return nombre || u?.name || u?.email || 'Sin nombre';
}

export function cargoDe(u: any): CargoUsuario | '' {
  const texto = [u?.profile?.cargo, u?.rol?.cargo, u?.rol?.nombre]
    .filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (texto.includes('tecnic')) return 'Técnico';
  if (texto.includes('admin')) return 'Administrador';
  if (texto.includes('encarg')) return 'Encargado';
  return '';
}

export function nombreCliente(onu: any): string {
  const c = onu?.cliente ?? onu?.client;
  if (c) return [c.nombre ?? c.name, c.apellido].filter(Boolean).join(' ').trim();
  return onu?.tipoPortador === 'Cliente' ? onu?.portador ?? '' : '';
}

export const TIPOS_MOVIMIENTO: Record<string, { nombre: string; grupo: 'Asignación' | 'Mantenimiento' | 'Registro' }> = {
  REGISTRO: { nombre: 'Registro', grupo: 'Registro' },
  ASIGNACION: { nombre: 'Asignación', grupo: 'Asignación' },
  TRANSFERENCIA: { nombre: 'Transferencia entre técnicos', grupo: 'Asignación' },
  REASIGNACION: { nombre: 'Reasignación a otro cliente', grupo: 'Asignación' },
  RECOJO: { nombre: 'Recojo', grupo: 'Asignación' },
  RETIRO: { nombre: 'Retiro de cliente', grupo: 'Asignación' },
  DIAGNOSTICO: { nombre: 'Diagnóstico / mantenimiento', grupo: 'Mantenimiento' },
  CAMBIO_ESTADO: { nombre: 'Cambio de estado', grupo: 'Mantenimiento' },
  EDICION: { nombre: 'Edición de datos', grupo: 'Registro' }
};

export function esDefectuosa(estado?: string | null): boolean {
  return ['Defectuoso', 'Observado', 'Mantenimiento', 'En Reparación'].includes(estado ?? '');
}

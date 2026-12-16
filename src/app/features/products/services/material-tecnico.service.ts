import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface AsignacionMaterial {
  id: number;
  fecha: string;
  tecnicoId: number;
  tecnicoNombre: string;
  producto: { idProducto: number; articulo: string; foto?: string; unidadMedida?: { nombre?: string } } | null;
  cantidad: number;
  cantidadUsada: number;
  cantidadDevuelta: number;
  cantidadPorValidar?: number;
  pendiente: number;
  estado: 'ASIGNADO' | 'PARCIAL' | 'CERRADO';
  destino?: string;
  asignadoPor?: string;
  cargoAsignador?: string;
  fechaCierre?: string;
  fechaConfirmacion?: string;
  confirmadoPor?: string;
  bitacora?: string;
}

export interface NuevaAsignacion {
  tecnicoId: number;
  tecnicoNombre: string;
  productoId: number;
  cantidad: number;
  destino?: string;
  asignadoPor?: string;
  cargoAsignador?: string;
}

export interface DevolucionMaterial {
  id: number;
  asignacionId: number;
  tecnicoId: number;
  tecnicoNombre: string;
  producto: string;
  cantidad: number;
  estado: 'PENDIENTE' | 'CONFIRMADA' | 'RECHAZADA';
  devueltoPor?: string;
  fechaDevolucion: string;
  validadoPor?: string;
  fechaValidacion?: string;
  motivo?: string;
}

export interface UsoMaterial {
  id: number;
  asignacionId: number;
  producto: { idProducto: number; articulo: string; unidadMedida?: string | null };
  tecnicoId: number;
  tecnicoNombre: string;
  cantidad: number;
  tipo: 'INSTALACION' | 'MANTENIMIENTO' | 'OTROS';
  zona?: string;
  clienteId?: number;
  clienteNombre?: string;
  clienteCi?: string;
  numeroContrato?: number;
  fechaHora: string;
  detalle?: string;
}

export interface NuevoUso { cantidad: number; tipo: 'INSTALACION' | 'MANTENIMIENTO' | 'OTROS'; clienteId?: number; zona?: string; detalle?: string; }

@Injectable({ providedIn: 'root' })
export class MaterialTecnicoService {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/materiales-tecnico`;

  getAll(tecnicoId?: number): Observable<AsignacionMaterial[]> {
    let params = new HttpParams();
    if (tecnicoId) params = params.set('tecnicoId', tecnicoId);
    return this.http.get<AsignacionMaterial[]>(this.api, { params });
  }
  consumoDirecto(d: { productoId: number; cantidad: number; tipo: 'INSTALACION' | 'MANTENIMIENTO'; clienteId: number; responsable?: string; detalle?: string }): Observable<any> {
    return this.http.post<any>(`${this.api}/consumo-directo`, d);
  }
  asignar(d: NuevaAsignacion): Observable<AsignacionMaterial> { return this.http.post<AsignacionMaterial>(this.api, d); }
  confirmar(id: number, confirmadoPor: string): Observable<AsignacionMaterial> {
    return this.http.put<AsignacionMaterial>(`${this.api}/${id}/confirmar`, { confirmadoPor });
  }
  registrarUso(id: number, d: NuevoUso): Observable<AsignacionMaterial> {
    return this.http.put<AsignacionMaterial>(`${this.api}/${id}/uso`, d);
  }
  devolver(id: number, cantidad: number, detalle: string, devueltoPor?: string): Observable<AsignacionMaterial> {
    return this.http.put<AsignacionMaterial>(`${this.api}/${id}/devolver`, { cantidad, detalle, devueltoPor });
  }
  devoluciones(estado?: string, tecnicoId?: number): Observable<DevolucionMaterial[]> {
    let params = new HttpParams();
    if (estado) params = params.set('estado', estado);
    if (tecnicoId) params = params.set('tecnicoId', tecnicoId);
    return this.http.get<DevolucionMaterial[]>(`${this.api}/devoluciones`, { params });
  }
  validarDevolucion(id: number, validadoPor: string): Observable<DevolucionMaterial> {
    return this.http.put<DevolucionMaterial>(`${this.api}/devolucion/${id}/validar`, { validadoPor });
  }
  rechazarDevolucion(id: number, validadoPor: string, motivo: string): Observable<DevolucionMaterial> {
    return this.http.put<DevolucionMaterial>(`${this.api}/devolucion/${id}/rechazar`, { validadoPor, motivo });
  }
  usos(f: { tecnicoId?: number; clienteId?: number; tipo?: string; desde?: string; hasta?: string } = {}): Observable<UsoMaterial[]> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(f)) if (v) params = params.set(k, String(v));
    return this.http.get<UsoMaterial[]>(`${environment.apiUrl}/uso-material`, { params });
  }
  anular(id: number): Observable<void> { return this.http.delete<void>(`${this.api}/${id}`); }
}

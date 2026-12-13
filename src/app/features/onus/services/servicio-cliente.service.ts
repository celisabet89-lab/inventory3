import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type TipoServicio = 'INSTALACION' | 'MANTENIMIENTO' | 'CAMBIO_ONU';

export const TIPOS_ACTIVIDAD: { value: TipoServicio; label: string }[] = [
  { value: 'MANTENIMIENTO', label: 'Mantenimiento' },
  { value: 'INSTALACION', label: 'Instalación' }
];
export const ETIQUETA_TIPO: Record<TipoServicio, string> = {
  INSTALACION: 'Instalación', MANTENIMIENTO: 'Mantenimiento', CAMBIO_ONU: 'Cambio de ONU'
};

export interface ServicioCliente {
  id?: number;
  clienteId: number;
  tipo: TipoServicio;
  fecha: string;
  tecnico: string;
  detalle?: string;
  barrio?: string;
  onuId?: number | null;
  onuSerie?: string;
  onuMarca?: string;
  onuModelo?: string;
  onuAnteriorId?: number | null;
  onuAnteriorSerie?: string;
  registradoPor?: string;
  registradoEn?: string;
}

export interface CambioOnu {
  clienteId: number;
  onuNuevaId: number;
  onuAnteriorId?: number | null;
  tecnico: string;
  fecha: string;
  barrio?: string;
  detalle?: string;
  defectuosa?: boolean;
  registradoPor?: string;
}

@Injectable({ providedIn: 'root' })
export class ServicioClienteService {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/servicio-cliente`;

  getAll(clienteId?: number): Observable<ServicioCliente[]> {
    const params = clienteId != null ? new HttpParams().set('clienteId', clienteId) : undefined;
    return this.http.get<ServicioCliente[]>(this.api, { params });
  }

  create(s: ServicioCliente): Observable<ServicioCliente> {
    return this.http.post<ServicioCliente>(this.api, s);
  }

  cambioOnu(c: CambioOnu): Observable<ServicioCliente> {
    return this.http.post<ServicioCliente>(`${this.api}/cambio-onu`, c);
  }

  update(id: number, s: ServicioCliente): Observable<ServicioCliente> {
    return this.http.put<ServicioCliente>(`${this.api}/${id}`, s);
  }

  delete(id: number): Observable<unknown> {
    return this.http.delete(`${this.api}/${id}`);
  }
}

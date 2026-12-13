import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface TipoClienteOnu {
  id?: number;
  nombre: string;
  descripcion?: string;
  color?: string;
}

export interface ClienteOnu {
  id?: number;
  nombre: string;
  estado?: 'ACTIVO' | 'INACTIVO';
  ci?: string;
  celular?: string;
  direccion?: string;
  ubicacion?: string;
  fechaNacimiento?: string | null;
  numeroContrato?: number | null;
  tipoCliente?: { id: number } | TipoClienteOnu | null;
}

@Injectable({
  providedIn: 'root'
})
export class ClienteOnuService {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/cliente-onu`;

  getAll(): Observable<ClienteOnu[]> {
    return this.http.get<ClienteOnu[]>(this.api);
  }
  buscar(q: string): Observable<ClienteOnu[]> {
    return this.http.get<ClienteOnu[]>(`${this.api}/buscar`, { params: { q } });
  }
  existe(ci: string, contrato: number | null | undefined, excluirId?: number): Observable<{ ci?: string; contrato?: string; duplicado: boolean }> {
    const params: Record<string, string> = {};
    if (ci) params['ci'] = ci;
    if (contrato) params['contrato'] = String(contrato);
    if (excluirId) params['excluirId'] = String(excluirId);
    return this.http.get<{ ci?: string; contrato?: string; duplicado: boolean }>(`${this.api}/existe`, { params });
  }

  create(datos: ClienteOnu): Observable<ClienteOnu> {
    return this.http.post<ClienteOnu>(this.api, datos);
  }

  update(
    id: number,
    datos: ClienteOnu
  ): Observable<ClienteOnu> {
    return this.http.put<ClienteOnu>(
      `${this.api}/${id}`,
      datos
    );
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.api}/${id}`
    );
  }
}

@Injectable({
  providedIn: 'root'
})
export class TipoClienteOnuService {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/tipo-cliente-onu`;

  getAll(): Observable<TipoClienteOnu[]> {
    return this.http.get<TipoClienteOnu[]>(this.api);
  }

  create(datos: TipoClienteOnu): Observable<TipoClienteOnu> {
    return this.http.post<TipoClienteOnu>(
      this.api,
      datos
    );
  }

  update(
    id: number,
    datos: TipoClienteOnu
  ): Observable<TipoClienteOnu> {
    return this.http.put<TipoClienteOnu>(
      `${this.api}/${id}`,
      datos
    );
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(
      `${this.api}/${id}`
    );
  }
}

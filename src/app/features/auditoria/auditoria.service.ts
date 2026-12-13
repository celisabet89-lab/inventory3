import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface RegistroAuditoria {
  id: number;
  fecha: string;
  usuario: string;
  cargo?: string;
  metodo: string;
  ruta: string;
  estadoHttp: number;
  ip?: string;
  detalle?: string;
  hash?: string;
}

export interface PaginaAuditoria {
  content: RegistroAuditoria[];
  totalElements: number;
  number: number;
  size: number;
}

export interface VerificacionAuditoria {
  ok: boolean;
  total: number;
  primerRegistroAlterado?: number | null;
}

export interface FiltroAuditoria {
  page: number;
  size: number;
  usuario?: string;
  desde?: string;
  hasta?: string;
}

@Injectable({ providedIn: 'root' })
export class AuditoriaService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/auditoria`;

  listar(f: FiltroAuditoria): Observable<PaginaAuditoria> {
    let params = new HttpParams().set('page', f.page).set('size', f.size);
    if (f.usuario?.trim()) params = params.set('usuario', f.usuario.trim());
    if (f.desde) params = params.set('desde', f.desde);
    if (f.hasta) params = params.set('hasta', f.hasta);
    return this.http.get<PaginaAuditoria>(this.apiUrl, { params });
  }

  verificar(): Observable<VerificacionAuditoria> {
    return this.http.get<VerificacionAuditoria>(`${this.apiUrl}/verificar`);
  }
}

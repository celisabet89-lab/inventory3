import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface ModeloOnu {
  id?: number;
  nombre: string;
  descripcion?: string;
  foto?: string | null;
  marca?: { id?: number; nombre?: string } | null;
}

@Injectable({ providedIn: 'root' })
export class ModeloOnuService {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/modelo-onu`;

  getAll(marcaId?: number): Observable<ModeloOnu[]> {
    const params = marcaId ? new HttpParams().set('marcaId', marcaId) : undefined;
    return this.http.get<ModeloOnu[]>(this.api, { params });
  }
  create(d: ModeloOnu): Observable<ModeloOnu> { return this.http.post<ModeloOnu>(this.api, d); }
  update(id: number, d: ModeloOnu): Observable<ModeloOnu> { return this.http.put<ModeloOnu>(`${this.api}/${id}`, d); }
  delete(id: number): Observable<void> { return this.http.delete<void>(`${this.api}/${id}`); }
}

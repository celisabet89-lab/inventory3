import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { Onu } from '../../../models/onu.model';

export interface OnuRequest {
  marca: string;
  modelo: string;
  serial: string;
  mac: string;
  observaciones?: string;
  estado: string;
  contrato?: number;
  codigoQR?: string;
  tipoPortador?: string;
  portador?: string;
  almacen?: string;
  clienteId?: number;
  productId?: number;
  registradoPor?: string;
  cargoRegistro?: string;
  categoriaId?: number;
  categoriaNombre?: string;
  foto?: string;
}

@Injectable({
  providedIn: 'root'
})
export class OnuService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/onu`;

  getAll(): Observable<Onu[]> {
    return this.http.get<Onu[]>(this.apiUrl);
  }

  getById(id: number): Observable<Onu> {
    return this.http.get<Onu>(`${this.apiUrl}/${id}`);
  }

  create(onu: OnuRequest): Observable<Onu> {
    return this.http.post<Onu>(this.apiUrl, onu);
  }

  update(id: number, onu: OnuRequest): Observable<Onu> {
    return this.http.put<Onu>(`${this.apiUrl}/${id}`, onu);
  }

  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }

  generateQRCode(serial: string): string {
    const timestamp = new Date().getTime();
    return `ONU-${serial}-${timestamp}`;
  }

  getByEstado(estado: string): Observable<Onu[]> {
    return this.http.get<Onu[]>(`${this.apiUrl}?estado=${estado}`);
  }

  getStats(): Observable<{
    total: number;
    disponibles: number;
    asignadas: number;
    enReparacion: number;
  }> {
    return this.http.get<any>(`${this.apiUrl}/stats`);
  }
}

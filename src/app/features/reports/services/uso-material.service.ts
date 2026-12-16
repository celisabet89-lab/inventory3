import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface UsoMaterial {
  zona: string | undefined;
  id: number;
  asignacionId?: number;
  productoId?: number;
  producto: string | { idProducto: number; articulo: string; unidadMedida?: { nombre?: string } } | null;
  tecnicoId: number;
  tecnicoNombre: string;
  cantidad: number;
  tipo: 'INSTALACION' | 'MANTENIMIENTO' | 'OTROS';
  clienteId?: number;
  clienteNombre?: string;
  clienteCi?: string;
  clienteContrato?: number;
  numeroContrato?: number;
  fechaHora: string;
  detalle?: string;
}

export interface FiltroUso { tecnicoId?: number | null; clienteId?: number | null; tipo?: string; desde?: string; hasta?: string; }

@Injectable({ providedIn: 'root' })
export class UsoMaterialService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/uso-material`;

  listar(f: FiltroUso = {}): Observable<UsoMaterial[]> {
    let p = new HttpParams();
    if (f.tecnicoId) p = p.set('tecnicoId', f.tecnicoId);
    if (f.clienteId) p = p.set('clienteId', f.clienteId);
    if (f.tipo) p = p.set('tipo', f.tipo);
    if (f.desde) p = p.set('desde', f.desde);
    if (f.hasta) p = p.set('hasta', f.hasta);
    return this.http.get<UsoMaterial[]>(this.url, { params: p });
  }
}

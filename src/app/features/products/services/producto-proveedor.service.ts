import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface ProductoProveedor {
  id: number;
  producto: { idProducto: number; articulo: string };
  proveedor: { idProveedor: number; empresa: string; contacto?: string; telefono?: string };
  precioCompra: number;
  actualizado?: string;
}

export interface HistorialPrecio {
  id: number;
  producto: { idProducto: number; articulo: string };
  proveedor?: { idProveedor: number; empresa: string } | null;
  tipo: 'COSTO' | 'VENTA';
  precioAnterior: number | null;
  precioNuevo: number;
  fecha: string;
  usuario?: string | null;
}

@Injectable({ providedIn: 'root' })
export class ProductoProveedorService {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/producto-proveedor`;
  private apiHist = `${environment.apiUrl}/historial-precio`;

  listar(productoId?: number, proveedorId?: number): Observable<ProductoProveedor[]> {
    let params = new HttpParams();
    if (productoId != null) params = params.set('productoId', productoId);
    if (proveedorId != null) params = params.set('proveedorId', proveedorId);
    return this.http.get<ProductoProveedor[]>(this.api, { params });
  }

  guardar(productoId: number, proveedorId: number, precioCompra: number): Observable<ProductoProveedor> {
    return this.http.post<ProductoProveedor>(this.api, { productoId, proveedorId, precioCompra });
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.api}/${id}`);
  }

  historial(productoId?: number): Observable<HistorialPrecio[]> {
    let params = new HttpParams();
    if (productoId != null) params = params.set('productoId', productoId);
    return this.http.get<HistorialPrecio[]>(this.apiHist, { params });
  }
}

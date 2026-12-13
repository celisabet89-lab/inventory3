import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export type EstadoPedido = 'PENDIENTE' | 'POR_ENTREGAR' | 'ENTREGADO' | 'CANCELADO';

export interface PedidoItem {
  id?: number;
  product: { idProducto: number; articulo?: string; unidad?: number };
  cantidadSolicitada: number;
  cantidadRecibida?: number;
  precioCompra?: number | null;
}

export interface Pedido {
  id?: number;
  proveedor: { idProveedor: number; empresa?: string; contacto?: string; telefono?: string };
  fecha?: string;
  estado?: EstadoPedido;
  creadoPor?: string;
  fechaEnvio?: string;
  fechaRecepcion?: string;
  recibidoPor?: string;
  observaciones?: string;
  items: PedidoItem[];
}

export interface ProductoProveedor {
  id: number;
  producto: { idProducto: number; articulo?: string };
  proveedor: { idProveedor: number; empresa?: string; contacto?: string; telefono?: string };
  precioCompra: number;
  actualizado?: string;
}

export interface HistorialPrecio {
  id: number;
  producto?: { idProducto: number; articulo?: string };
  proveedor?: { idProveedor: number; empresa?: string } | null;
  tipo: 'COSTO' | 'VENTA';
  precioAnterior: number | null;
  precioNuevo: number | null;
  fecha: string;
  usuario?: string;
}

export function usuarioActual(): string {
  try {
    const u = JSON.parse(localStorage.getItem('user') ?? '{}');
    const nombre = u?.profile ? `${u.profile.name ?? ''} ${u.profile.lastName ?? ''}`.trim() : '';
    return nombre || u?.name || u?.nombre || u?.email || 'Sistema';
  } catch { return 'Sistema'; }
}

export const ESTADO_PEDIDO_TEXTO: Record<string, string> = {
  PENDIENTE: 'Pendiente', POR_ENTREGAR: 'Por entregar', ENTREGADO: 'Entregado', CANCELADO: 'Cancelado'
};

@Injectable({ providedIn: 'root' })
export class PedidoService {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/pedido-proveedor`;
  private pp = `${environment.apiUrl}/producto-proveedor`;
  private hp = `${environment.apiUrl}/historial-precio`;

  listar(estado?: string): Observable<Pedido[]> {
    let params = new HttpParams();
    if (estado) params = params.set('estado', estado);
    return this.http.get<Pedido[]>(this.api, { params });
  }
  crear(p: Pedido): Observable<Pedido> { return this.http.post<Pedido>(this.api, p); }
  enviar(id: number): Observable<Pedido> { return this.http.put<Pedido>(`${this.api}/${id}/enviar`, {}); }
  recibir(id: number, body: { recibidoPor: string; items: { id: number; cantidadRecibida: number; precioCompra?: number | null }[] }): Observable<Pedido> {
    return this.http.put<Pedido>(`${this.api}/${id}/recibir`, body);
  }
  cancelar(id: number): Observable<Pedido> { return this.http.put<Pedido>(`${this.api}/${id}/cancelar`, {}); }

  vinculos(filtro: { productoId?: number; proveedorId?: number } = {}): Observable<ProductoProveedor[]> {
    let params = new HttpParams();
    if (filtro.productoId != null) params = params.set('productoId', filtro.productoId);
    if (filtro.proveedorId != null) params = params.set('proveedorId', filtro.proveedorId);
    return this.http.get<ProductoProveedor[]>(this.pp, { params });
  }
  guardarVinculo(productoId: number, proveedorId: number, precioCompra: number): Observable<ProductoProveedor> {
    return this.http.post<ProductoProveedor>(this.pp, { productoId, proveedorId, precioCompra });
  }
  quitarVinculo(id: number): Observable<void> { return this.http.delete<void>(`${this.pp}/${id}`); }

  historialPrecios(productoId?: number): Observable<HistorialPrecio[]> {
    let params = new HttpParams();
    if (productoId != null) params = params.set('productoId', productoId);
    return this.http.get<HistorialPrecio[]>(this.hp, { params });
  }
}

export function mensajeError(e: any, base = 'Intenta nuevamente.'): string {
  return e?.error?.message || e?.error?.mensaje || (typeof e?.error === 'string' ? e.error : '') || base;
}

export function abrirWhatsApp(telefono: string | undefined, mensaje: string): 'ok' | 'sin-telefono' | 'numero-invalido' | 'bloqueado' {
  const tel = (telefono ?? '').replace(/\D/g, '');
  if (!tel) return 'sin-telefono';
  const numero = tel.length === 8 ? `591${tel}` : tel;
  if (numero.length < 10 || numero.length > 15) return 'numero-invalido';
  const v = window.open(`https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}`, '_blank');
  if (!v) return 'bloqueado';
  v.opener = null;
  return 'ok';
}

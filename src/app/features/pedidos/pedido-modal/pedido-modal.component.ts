import { Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { ProveedorService } from '../../proveedor/service/proveedor.service';
import { Proveedor } from '../../../models/proveedor.model';
import { PedidoService, ProductoProveedor, abrirWhatsApp, mensajeError, usuarioActual } from '../pedido.service';

export interface ProductoPedible {
  idProducto: number;
  articulo: string;
  stockActual: number;
  stockMinimo: number;
}

interface Linea { productoId: number | null; cantidad: number; precio: number | null; }

@Component({
  selector: 'app-pedido-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './pedido-modal.component.html',
  styleUrls: ['./pedido-modal.component.css']
})
export class PedidoModalComponent implements OnInit {
  private proveedorService = inject(ProveedorService);
  private pedidos = inject(PedidoService);

  @Input() productos: ProductoPedible[] = [];
  @Input() productoId: number | null = null;
  @Input() cantidadInicial: number | null = null;
  @Output() cerrar = new EventEmitter<void>();
  @Output() creado = new EventEmitter<void>();

  proveedores: Proveedor[] = [];
  vinculos: ProductoProveedor[] = [];
  cargandoProveedores = true;
  errorProveedores = '';
  guardando = false;

  proveedorId: number | null = null;
  observaciones = '';
  lineas: Linea[] = [];

  ngOnInit(): void {
    this.lineas = this.productoId != null ? [this.nuevaLinea(this.productoId)] : [];
    this.cargarProveedores();
    this.cargarVinculos();
  }

  cargarProveedores(): void {
    this.cargandoProveedores = true;
    this.errorProveedores = '';
    this.proveedorService.getAll().subscribe({
      next: lista => {
        this.proveedores = (Array.isArray(lista) ? lista : [])
          .filter(p => p.idProveedor != null && p.estado !== 'INACTIVO')
          .sort((a, b) => (a.empresa ?? '').localeCompare(b.empresa ?? ''));
        this.cargandoProveedores = false;
      },
      error: e => {
        this.cargandoProveedores = false;
        this.errorProveedores = mensajeError(e, 'No se pudo cargar la lista de proveedores.');
      }
    });
  }

  private cargarVinculos(): void {
    this.pedidos.vinculos().subscribe({ next: v => { this.vinculos = v ?? []; this.autoElegir(); }, error: () => this.vinculos = [] });
  }

  private nuevaLinea(productoId: number | null): Linea {
    const p = this.producto(productoId);
    const sugerida = p ? Math.max(1, p.stockMinimo * 2 - p.stockActual) : 1;
    return { productoId, cantidad: this.cantidadInicial ?? sugerida, precio: null };
  }

  producto(id: number | null): ProductoPedible | undefined { return this.productos.find(p => p.idProducto === id); }

  busqueda = '';
  elegidoId: number | null = null;
  cantNueva = 1;

  disponibles(): ProductoPedible[] {
    const t = this.busqueda.toLowerCase().trim();
    const usados = new Set(this.lineas.map(l => l.productoId));
    return this.productos.filter(p => !usados.has(p.idProducto) && (!t || (p.articulo ?? '').toLowerCase().includes(t)));
  }
  sugeridos(): ProductoPedible[] { return this.disponibles().slice(0, 5); }
  elegido(): ProductoPedible | undefined { return this.elegidoId == null ? undefined : this.producto(this.elegidoId); }

  alBuscar(v: string): void { this.busqueda = v; this.elegidoId = null; }

  elegir(p: ProductoPedible): void {
    this.elegidoId = p.idProducto;
    this.cantNueva = Math.max(1, p.stockMinimo * 2 - p.stockActual);
  }

  agregarElegido(): void {
    const p = this.elegido();
    if (!p) return;
    const c = Number(this.cantNueva);
    if (!Number.isInteger(c) || c <= 0) { Swal.fire({ icon: 'warning', title: 'Cantidad inválida', text: 'Escribe un número entero mayor a cero.' }); return; }
    this.lineas.push({ productoId: p.idProducto, cantidad: c, precio: this.precioVinculo(p.idProducto) });
    this.elegidoId = null;
    this.busqueda = '';
    this.autoElegir();
  }

  quitarLinea(i: number): void { this.lineas.splice(i, 1); this.alCambiarProveedor(); }

  private autoElegir(): void {
    if (this.proveedorId != null) { this.alCambiarProveedor(); return; }
    const id = this.lineas[0]?.productoId;
    const v = this.vinculos.filter(x => x.producto?.idProducto === id);
    if (v.length === 1) this.proveedorId = v[0].proveedor.idProveedor;
    this.alCambiarProveedor();
  }

  get vinculados(): Proveedor[] {
    const ids = new Set(this.lineas.map(l => l.productoId));
    const set = new Set(this.vinculos.filter(v => ids.has(v.producto?.idProducto)).map(v => v.proveedor.idProveedor));
    return this.proveedores.filter(p => set.has(p.idProveedor!));
  }
  get otros(): Proveedor[] {
    const set = new Set(this.vinculados.map(p => p.idProveedor));
    return this.proveedores.filter(p => !set.has(p.idProveedor));
  }

  get proveedorSel(): Proveedor | null { return this.proveedores.find(p => p.idProveedor === this.proveedorId) ?? null; }

  precioVinculo(productoId: number | null): number | null {
    const v = this.vinculos.find(x => x.producto?.idProducto === productoId && x.proveedor.idProveedor === this.proveedorId);
    return v ? Number(v.precioCompra) : null;
  }

  alCambiarProveedor(): void {
    this.lineas.forEach(l => l.precio = this.precioVinculo(l.productoId));
  }

  total(): number { return this.lineas.reduce((s, l) => s + (l.precio ?? 0) * (Number(l.cantidad) || 0), 0); }

  private validar(): string | null {
    if (this.proveedorId == null) return 'Elige el proveedor al que se le hará el pedido.';
    if (this.lineas.length === 0) return 'Agrega al menos un producto al pedido.';
    const usados = new Set<number>();
    for (const l of this.lineas) {
      if (l.productoId == null) return 'Elige el producto en cada línea del pedido.';
      if (usados.has(l.productoId)) return 'Un producto está repetido en el pedido.';
      usados.add(l.productoId);
      const c = Number(l.cantidad);
      if (!Number.isInteger(c) || c <= 0) return 'La cantidad a pedir debe ser un número entero mayor a cero.';
    }
    return null;
  }

  guardar(avisarWhatsApp: boolean): void {
    const err = this.validar();
    if (err) { Swal.fire({ icon: 'warning', title: 'Revisa el pedido', text: err }); return; }
    const prov = this.proveedorSel!;
    const usuario = usuarioActual();
    this.guardando = true;
    this.pedidos.crear({
      proveedor: { idProveedor: prov.idProveedor! },
      creadoPor: usuario,
      observaciones: this.observaciones.trim() || undefined,
      items: this.lineas.map(l => ({
        product: { idProducto: l.productoId! },
        cantidadSolicitada: Number(l.cantidad),
        precioCompra: l.precio
      }))
    }).subscribe({
      next: ped => {
        this.guardando = false;
        let extra = '';
        if (avisarWhatsApp) {
          const detalle = this.lineas.map(l => `• ${this.producto(l.productoId)?.articulo ?? 'Producto'}: ${l.cantidad}`).join('\n');
          const nombre = (prov.contacto || prov.empresa || '').trim();
          const msg = [
            `Hola${nombre ? ` ${nombre}` : ''}, te contactamos de SIN LIMITE para solicitar una reposición de inventario (Pedido #${ped.id}).`,
            '', 'Productos y cantidades:', detalle, '',
            `Solicitado por: ${usuario}`,
            `Observaciones: ${this.observaciones.trim() || 'Sin observaciones'}`, '',
            'Por favor, confirma la disponibilidad y el tiempo de entrega. Gracias.'
          ].join('\n');
          const r = abrirWhatsApp(prov.telefono, msg);
          if (r === 'sin-telefono') extra = 'El proveedor no tiene celular registrado, por eso no se abrió WhatsApp.';
          if (r === 'numero-invalido') extra = 'El celular del proveedor parece inválido; revísalo en Proveedores.';
          if (r === 'bloqueado') extra = 'Permite las ventanas emergentes para abrir WhatsApp.';
        }
        Swal.fire({
          icon: extra ? 'info' : 'success', title: `Pedido #${ped.id} registrado`,
          text: extra || 'Queda como Pendiente. Márcalo como Por entregar cuando el proveedor confirme y como Entregado al recibir.',
          timer: extra ? undefined : 2600, showConfirmButton: !!extra
        });
        this.creado.emit();
      },
      error: e => {
        this.guardando = false;
        Swal.fire({ icon: 'error', title: 'No se pudo guardar el pedido', text: mensajeError(e) });
      }
    });
  }
}

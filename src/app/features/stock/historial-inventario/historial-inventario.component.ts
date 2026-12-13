import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { PaginarPipe } from '../../../shared/pipes/paginar.pipe';
import { BuscarClienteComponent } from '../../../shared/components/buscar-cliente.component';
import { ClienteOnu } from '../../onus/services/cliente-onu.service';
import { MovementsService } from '../services/movements.service';
import { ProductService } from '../../products/services/product.service';
import { MaterialTecnicoService } from '../../products/services/material-tecnico.service';
import { mensajeError, usuarioActual } from '../../pedidos/pedido.service';

type Categoria = 'COMPRA' | 'RECEPCION' | 'VENTA' | 'CONSUMO' | 'ENTREGA' | 'DEVOLUCION' | 'AJUSTE' | 'ONU' | 'OTRO';

const CATEGORIAS: Record<Categoria, { texto: string; signo: 1 | -1 | 0 }> = {
  COMPRA:     { texto: 'Entrada por compra',        signo: 1 },
  RECEPCION:  { texto: 'Recepción de proveedor',    signo: 1 },
  VENTA:      { texto: 'Venta',                     signo: -1 },
  CONSUMO:    { texto: 'Consumo de material',       signo: -1 },
  ENTREGA:    { texto: 'Entrega a técnico',         signo: -1 },
  DEVOLUCION: { texto: 'Devolución validada',       signo: 1 },
  AJUSTE:     { texto: 'Ajuste de inventario',      signo: 0 },
  ONU:        { texto: 'Ingreso de ONU',            signo: 1 },
  OTRO:       { texto: 'Otro',                      signo: 0 }
};

/** Historial de TODOS los movimientos de inventario, con la ficha del producto para distinguir iguales con otras medidas. */
@Component({
  selector: 'app-historial-inventario',
  standalone: true,
  imports: [CommonModule, FormsModule, PageSizeComponent, PagerComponent, PaginarPipe, BuscarClienteComponent],
  templateUrl: './historial-inventario.component.html',
  styleUrls: ['./historial-inventario.component.css', '../../../shared/components/formato-usuarios.css']
})
export class HistorialInventarioComponent implements OnInit {
  private movSvc = inject(MovementsService);
  private prodSvc = inject(ProductService);
  private matSvc = inject(MaterialTecnicoService);

  movimientos = signal<any[]>([]);
  loading = signal(false);
  filtro = signal<'TODOS' | Categoria>('TODOS');
  busqueda = signal('');
  pagina = signal(1);
  tamano = signal(10);
  cat = CATEGORIAS;
  categorias = Object.keys(CATEGORIAS) as Categoria[];

  // ── retiro directo del almacén principal (FH) ──
  panelAbierto = signal(false);
  productos = signal<any[]>([]);
  buscaProd = signal('');
  prodElegido = signal<any | null>(null);
  cliente = signal<ClienteOnu | null>(null);
  tipoConsumo: 'INSTALACION' | 'MANTENIMIENTO' = 'INSTALACION';
  cantidad = 1;
  detalle = '';
  guardando = signal(false);

  sugeridos = computed(() => {
    const q = this.buscaProd().trim().toLowerCase();
    if (!q) return [];
    return this.productos()
      .filter(p => (p.unidad ?? 0) > 0)
      .filter(p => this.fichaTexto(p).toLowerCase().includes(q))
      .slice(0, 5);
  });

  filas = computed(() => this.movimientos().map(m => ({ m, c: this.categoria(m) })));

  stats = computed(() => {
    const f = this.filas();
    const n = (c: Categoria) => f.filter(x => x.c === c).length;
    return { total: f.length, entradas: n('COMPRA') + n('RECEPCION') + n('DEVOLUCION') + n('ONU'), consumos: n('CONSUMO'), ventas: n('VENTA') };
  });

  filtradas = computed(() => {
    const f = this.filtro();
    const q = this.busqueda().trim().toLowerCase();
    return this.filas().filter(x => {
      if (f !== 'TODOS' && x.c !== f) return false;
      if (!q) return true;
      const txt = [this.fichaTexto(x.m.product), x.m.responsable, x.m.observaciones, x.m.codigo, CATEGORIAS[x.c].texto].join(' ').toLowerCase();
      return txt.includes(q);
    });
  });

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.loading.set(true);
    this.movSvc.getAll('', '').subscribe({
      next: d => {
        const l = (Array.isArray(d) ? d : []).slice()
          .sort((a, b) => String(b.fecha ?? '').localeCompare(String(a.fecha ?? '')) || (b.idMovements ?? 0) - (a.idMovements ?? 0));
        this.movimientos.set(l);
        this.loading.set(false);
      },
      error: () => { this.loading.set(false); Swal.fire('Error', 'No se pudo cargar el historial', 'error'); }
    });
  }
  categoria(m: any): Categoria {
    const t = String(m?.tipo ?? '').toUpperCase();
    const obs = String(m?.observaciones ?? '');
    if (t === 'ENTRADA') return /recepci[oó]n de proveedor/i.test(obs) ? 'RECEPCION' : 'COMPRA';
    if (t === 'SALIDA') return 'VENTA';
    if (t === 'USO_TECNICO' || t.startsWith('CONSUMO')) return 'CONSUMO';
    if (t === 'ENTREGA_TECNICO') return 'ENTREGA';
    if (t === 'DEVOLUCION_TECNICO') return 'DEVOLUCION';
    if (t === 'AJUSTE') return 'AJUSTE';
    if (t === 'INGRESO_ONU') return 'ONU';
    return 'OTRO';
  }

  subtipo(m: any): string {
    const t = String(m?.tipo ?? '').toUpperCase();
    if (t === 'CONSUMO_INSTALACION') return 'Instalación (almacén)';
    if (t === 'CONSUMO_MANTENIMIENTO') return 'Mantenimiento (almacén)';
    if (t === 'USO_TECNICO') return 'Uso de técnico';
    return '';
  }

  fichaTexto(p: any): string {
    if (!p) return '';
    return [p.articulo, p.tipoProducto, p.marca, p.modelo, p.descripcion, this.medidas(p)].filter(Boolean).join(' ');
  }
  medidas(p: any): string {
    if (!p) return '';
    const u = p.unidadMedida?.nombre ?? '';
    const a: string[] = [];
    if (p.longitud) a.push(`Long. ${p.longitud} ${u}`.trim());
    if (p.grosor) a.push(`Grosor ${p.grosor} mm`);
    return a.join(' · ');
  }

  cambiarFiltro(v: 'TODOS' | Categoria): void { this.filtro.set(v); this.pagina.set(1); }
  cambiarBusqueda(v: string): void { this.busqueda.set(v); this.pagina.set(1); }

  abrirRetiro(): void {
    this.panelAbierto.set(true);
    this.prodSvc.getAll().subscribe({ next: l => this.productos.set(l ?? []) });
  }
  cerrarRetiro(): void {
    this.panelAbierto.set(false);
    this.prodElegido.set(null); this.cliente.set(null); this.buscaProd.set('');
    this.cantidad = 1; this.detalle = ''; this.tipoConsumo = 'INSTALACION';
  }
  elegirProducto(p: any): void { this.prodElegido.set(p); this.buscaProd.set(''); }

  retirar(): void {
    const p = this.prodElegido();
    const c = this.cliente();
    if (!p) { Swal.fire('Falta el material', 'Busca y elige el material a retirar.', 'warning'); return; }
    if (!c) { Swal.fire('Falta el cliente', 'Selecciona el cliente de la instalación o mantenimiento.', 'warning'); return; }
    if (!this.cantidad || this.cantidad <= 0) { Swal.fire('Cantidad', 'La cantidad debe ser mayor a 0.', 'warning'); return; }
    if (this.cantidad > (p.unidad ?? 0)) { Swal.fire('Stock insuficiente', `Hay ${p.unidad ?? 0} en el almacén principal.`, 'warning'); return; }
    this.guardando.set(true);
    this.matSvc.consumoDirecto({
      productoId: p.idProducto, cantidad: this.cantidad, tipo: this.tipoConsumo,
      clienteId: (c as any).id, responsable: usuarioActual(), detalle: this.detalle.trim()
    }).subscribe({
      next: () => {
        this.guardando.set(false);
        Swal.fire({ icon: 'success', title: 'Material retirado', text: 'El stock del almacén principal se descontó.', timer: 1600, showConfirmButton: false });
        this.cerrarRetiro();
        this.cargar();
      },
      error: e => { this.guardando.set(false); Swal.fire('No se pudo retirar', mensajeError(e), 'error'); }
    });
  }
}

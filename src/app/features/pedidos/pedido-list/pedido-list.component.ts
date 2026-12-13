import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { PaginarPipe } from '../../../shared/pipes/paginar.pipe';
import {
  ESTADO_PEDIDO_TEXTO, Pedido, PedidoService, abrirWhatsApp, mensajeError, usuarioActual
} from '../pedido.service';

@Component({
  selector: 'app-pedido-list',
  standalone: true,
  imports: [CommonModule, FormsModule, PageSizeComponent, PagerComponent, PaginarPipe],
  templateUrl: './pedido-list.component.html',
  styleUrls: ['./pedido-list.component.css', '../../../shared/components/formato-usuarios.css']
})
export class PedidoListComponent implements OnInit {
  private svc = inject(PedidoService);

  pedidos = signal<Pedido[]>([]);
  loading = signal(false);
  filtroEstado = signal('TODOS');
  busqueda = signal('');
  pagina = signal(1);
  tamano = signal(10);

  texto = ESTADO_PEDIDO_TEXTO;

  stats = computed(() => {
    const l = this.pedidos();
    const c = (e: string) => l.filter(p => p.estado === e).length;
    return { total: l.length, pendientes: c('PENDIENTE'), porEntregar: c('POR_ENTREGAR'), entregados: c('ENTREGADO') };
  });

  filtrados = computed(() => {
    const est = this.filtroEstado();
    const q = this.busqueda().trim().toLowerCase();
    return this.pedidos().filter(p => {
      if (est !== 'TODOS' && p.estado !== est) return false;
      if (!q) return true;
      const t = [p.id, p.proveedor?.empresa, p.creadoPor, p.recibidoPor, ...p.items.map(i => i.product?.articulo)]
        .map(v => String(v ?? '')).join(' ').toLowerCase();
      return t.includes(q);
    });
  });

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.loading.set(true);
    this.svc.listar().subscribe({
      next: l => { this.pedidos.set(Array.isArray(l) ? l : []); this.loading.set(false); },
      error: e => { this.loading.set(false); Swal.fire({ icon: 'error', title: 'No se pudieron cargar los pedidos', text: mensajeError(e) }); }
    });
  }

  cambiarFiltro(v: string): void { this.filtroEstado.set(v); this.pagina.set(1); }
  cambiarBusqueda(v: string): void { this.busqueda.set(v); this.pagina.set(1); }

  resumen(p: Pedido): string {
    return p.items.map(i => `${i.product?.articulo ?? 'Producto'} × ${i.cantidadSolicitada}`).join(', ');
  }

  whatsapp(p: Pedido): void {
    const detalle = p.items.map(i => `• ${i.product?.articulo ?? 'Producto'}: ${i.cantidadSolicitada}`).join('\n');
    const msg = `Hola, te escribimos de SIN LIMITE por el Pedido #${p.id}:\n${detalle}\n\n¿Nos confirmas la fecha de entrega? Gracias.`;
    const r = abrirWhatsApp(p.proveedor?.telefono, msg);
    if (r === 'sin-telefono') Swal.fire({ icon: 'info', title: 'Sin celular', text: 'El proveedor no tiene celular registrado.' });
    else if (r === 'numero-invalido') Swal.fire({ icon: 'info', title: 'Celular inválido', text: 'Revísalo en Proveedores.' });
    else if (r === 'bloqueado') Swal.fire({ icon: 'info', title: 'Ventana bloqueada', text: 'Permite las ventanas emergentes.' });
  }

  async marcarPorEntregar(p: Pedido): Promise<void> {
    const ok = await Swal.fire({
      icon: 'question', title: `Pedido #${p.id} por entregar`,
      text: 'El proveedor confirmó y se espera el material.', showCancelButton: true, confirmButtonText: 'Sí, marcar', cancelButtonText: 'Cancelar'
    });
    if (!ok.isConfirmed) return;
    this.svc.enviar(p.id!).subscribe({
      next: () => this.cargar(),
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo actualizar', text: mensajeError(e) })
    });
  }

  async recibir(p: Pedido): Promise<void> {
    const filas = p.items.map(i => `
      <tr><td style="text-align:left;padding:4px 6px">${this.esc(i.product?.articulo ?? 'Producto')}</td>
      <td style="padding:4px 6px">${i.cantidadSolicitada}</td>
      <td style="padding:4px 6px"><input id="rec-${i.id}" type="number" min="0" step="1" value="${i.cantidadSolicitada}" style="width:80px"></td></tr>`).join('');
    const r = await Swal.fire({
      title: `Confirmar recepción — Pedido #${p.id}`,
      html: `<p style="margin:0 0 8px">Recepción de <b>${this.esc(p.proveedor?.empresa ?? 'proveedor')}</b> en el almacén principal. Indica lo que llegó.</p>
             <table style="margin:auto"><thead><tr><th style="text-align:left">Producto</th><th>Pedido</th><th>Recibido</th></tr></thead><tbody>${filas}</tbody></table>`,
      showCancelButton: true, confirmButtonText: 'Confirmar recepción', cancelButtonText: 'Cancelar', width: 560,
      preConfirm: () => {
        const items = p.items.map(i => ({
          id: i.id!, cantidadRecibida: Number((document.getElementById('rec-' + i.id) as HTMLInputElement)?.value)
        }));
        if (items.some(i => !Number.isInteger(i.cantidadRecibida) || i.cantidadRecibida < 0)) {
          Swal.showValidationMessage('Las cantidades deben ser números enteros, 0 o más.');
          return false;
        }
        if (items.every(i => i.cantidadRecibida === 0)) {
          Swal.showValidationMessage('Indica al menos un producto recibido.');
          return false;
        }
        return items;
      }
    });
    if (!r.isConfirmed || !r.value) return;
    this.svc.recibir(p.id!, { recibidoPor: usuarioActual(), items: r.value as any }).subscribe({
      next: () => { this.cargar(); Swal.fire({ icon: 'success', title: 'Recepción registrada', text: 'El stock del almacén principal ya se actualizó.', timer: 2200, showConfirmButton: false }); },
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo registrar', text: mensajeError(e) })
    });
  }

  async cancelar(p: Pedido): Promise<void> {
    const ok = await Swal.fire({ icon: 'warning', title: `¿Cancelar el pedido #${p.id}?`, showCancelButton: true, confirmButtonText: 'Sí, cancelar', cancelButtonText: 'No' });
    if (!ok.isConfirmed) return;
    this.svc.cancelar(p.id!).subscribe({
      next: () => this.cargar(),
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo cancelar', text: mensajeError(e) })
    });
  }

  private esc(s: string): string {
    return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  }
}

import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ClientService } from '../services/client.service';
import { LugarVentaService } from '../services/lugar-venta.service';
import { ClientFormComponent } from '../client-form/client-form.component';
import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { PaginarPipe } from '../../../shared/pipes/paginar.pipe';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-client-list',
  standalone: true,
  imports: [CommonModule, FormsModule, ClientFormComponent, PageSizeComponent, PagerComponent, PaginarPipe],
  templateUrl: './client-list.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './client-list.component.css', '../../../shared/components/formato-usuarios.css']
})
export class ClientListComponent implements OnInit {
  private clientSvc = inject(ClientService);
  private lugarSvc = inject(LugarVentaService);

  clients = signal<any[]>([]);
  filteredClients = signal<any[]>([]);
  lugaresDB = signal<any[]>([]);
  loading = signal(false);
  duplicadosOcultos = signal(0);

  pagina = signal(1);
  tamano = signal(10);

  searchTerm = '';
  filtroEstado = 'TODOS';

  showForm = signal(false);
  selectedClient: any = null;
  isEditMode = false;

  stats = signal({
    total: 0,
    activos: 0,
    inactivos: 0,
    lugares: 0
  });

  ngOnInit(): void {
    this.loadLugares();
    this.loadClients();
  }

  loadLugares(): void {
    this.lugarSvc.getAll().subscribe({
      next: data => {
        this.lugaresDB.set(data ?? []);
        this.calcStats(this.clients());
      },
      error: () => this.lugaresDB.set([])
    });
  }

  loadClients(): void {
    this.loading.set(true);

    this.clientSvc.getAll().subscribe({
      next: data => {
        const recibidos = data ?? [];
        const clientes = this.eliminarDuplicados(recibidos);
        this.duplicadosOcultos.set(recibidos.length - clientes.length);
        this.clients.set(clientes);
        this.calcStats(clientes);
        this.applyFilters();
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        Swal.fire({
          icon: 'error',
          title: 'No se pudieron cargar los clientes',
          text: 'Comprueba la conexión con el servidor e inténtalo nuevamente.'
        });
      }
    });
  }

  private eliminarDuplicados(lista: any[]): any[] {
    const unicos: any[] = [];
    const porCi = new Set<string>();
    const porDatos = new Map<string, string>();

    for (const cliente of lista) {
      const ci = this.normalizarCi(cliente?.ci);
      const datos = this.claveDatosCliente(cliente);
      const ciDuplicado = !!ci && porCi.has(ci);
      const ciAnterior = datos ? porDatos.get(datos) : undefined;
      const duplicadoPorDatos = !!datos && ciAnterior !== undefined && (!ci || !ciAnterior);

      if (ciDuplicado || duplicadoPorDatos) continue;

      unicos.push(cliente);
      if (ci) porCi.add(ci);
      if (datos && !porDatos.has(datos)) porDatos.set(datos, ci);
    }

    return unicos;
  }

  private normalizarTexto(valor: unknown): string {
    return String(valor ?? '')
      .trim()
      .toLocaleLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
  }

  private normalizarCi(valor: unknown): string {
    return String(valor ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  private claveDatosCliente(cliente: any): string {
    const nombre = this.normalizarTexto(cliente?.nombre);
    const apellido = this.normalizarTexto(cliente?.apellido);
    const telefono = String(cliente?.telefono ?? '').replace(/\D/g, '');
    const correo = this.normalizarTexto(cliente?.gmail ?? cliente?.email);

    if (!nombre || !apellido || (!telefono && !correo)) return '';
    return `${nombre}|${apellido}|${telefono}|${correo}`;
  }

  calcStats(clientes: any[]): void {
    this.stats.set({
      total: clientes.length,
      activos: clientes.filter(c => String(c.estado ?? '').toUpperCase() === 'ACTIVO').length,
      inactivos: clientes.filter(c => String(c.estado ?? '').toUpperCase() === 'INACTIVO').length,
      lugares: this.lugaresDB().length || new Set(
        clientes
          .map(c => c.lugarVenta?.idLugarVenta ?? c.idLugarVenta)
          .filter((id: any) => id !== null && id !== undefined)
      ).size
    });
  }

  applyFilters(): void {
    let resultado = [...this.clients()];

    if (this.filtroEstado !== 'TODOS') {
      resultado = resultado.filter(c => String(c.estado ?? '').toUpperCase() === this.filtroEstado);
    }

    const termino = this.normalizarTexto(this.searchTerm);
    if (termino) {
      resultado = resultado.filter(c => {
        const campos = [
          c.nombre,
          c.apellido,
          this.getNombre(c),
          c.ci,
          c.telefono,
          c.gmail,
          c.email,
          c.nContrato,
          c.direccion,
          c.zona,
          c.estado,
          c.lugarVenta?.nombre,
          c.lugarVenta?.ciudad
        ];

        return campos.some(valor => this.normalizarTexto(valor).includes(termino));
      });
    }

    this.filteredClients.set(resultado);
    this.pagina.set(1);
  }

  getLugarNombre(cliente: any): string {
    return cliente?.lugarVenta?.nombre ??
      this.lugaresDB().find(l => l.idLugarVenta === cliente?.idLugarVenta)?.nombre ??
      'Sin lugar asignado';
  }

  getNombre(cliente: any): string {
    return `${cliente?.nombre ?? ''} ${cliente?.apellido ?? ''}`.trim() || '—';
  }

  getIniciales(cliente: any): string {
    const nombre = cliente?.nombre?.trim()?.charAt(0) ?? '';
    const apellido = cliente?.apellido?.trim()?.charAt(0) ?? '';
    return `${nombre}${apellido}`.toUpperCase();
  }

  getEstadoClass(estado: string): string {
    return estado === 'ACTIVO' ? 'badge-success' : 'badge-danger';
  }

  openNew(): void {
    this.selectedClient = null;
    this.isEditMode = false;
    this.showForm.set(true);
  }

  openEdit(cliente: any): void {
    this.selectedClient = cliente;
    this.isEditMode = true;
    this.showForm.set(true);
  }

  closeForm(): void {
    this.showForm.set(false);
    this.selectedClient = null;
    this.isEditMode = false;
  }

  onSaved(): void {
    this.closeForm();
    this.loadClients();
  }

  toggleEstado(cliente: any): void {
    const id = cliente?.idCliente ?? cliente?.id;
    const nuevo: 'ACTIVO' | 'INACTIVO' = cliente?.estado === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
    const accion = nuevo === 'ACTIVO' ? 'activar' : 'desactivar';

    Swal.fire({
      icon: 'question',
      title: `¿${accion.charAt(0).toUpperCase() + accion.slice(1)} cliente?`,
      html: `¿Seguro que deseas ${accion} a <b>${this.getNombre(cliente)}</b>?`,
      showCancelButton: true,
      confirmButtonColor: nuevo === 'ACTIVO' ? '#059669' : '#dc2626',
      confirmButtonText: `Sí, ${accion}`,
      cancelButtonText: 'Cancelar',
      reverseButtons: true
    }).then(resultado => {
      if (!resultado.isConfirmed) return;
      this.clientSvc.changeStatus(Number(id), nuevo).subscribe({
        next: () => {
          Swal.fire({ icon: 'success', title: nuevo === 'ACTIVO' ? 'Cliente activado' : 'Cliente desactivado', timer: 1300, showConfirmButton: false });
          this.loadClients();
        },
        error: err => Swal.fire({ icon: 'error', title: 'No se pudo cambiar el estado', text: err?.error?.message ?? 'Inténtalo nuevamente.' })
      });
    });
  }

  deleteClient(cliente: any): void {
    const id = cliente?.idCliente ?? cliente?.id;

    if (id === null || id === undefined) {
      Swal.fire({ icon: 'error', title: 'No se puede eliminar', text: 'El cliente no tiene un identificador válido.' });
      return;
    }

    Swal.fire({
      title: '¿Eliminar cliente?',
      html: `¿Seguro que deseas eliminar a <b>${this.getNombre(cliente)}</b>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true
    }).then(resultado => {
      if (!resultado.isConfirmed) return;

      this.clientSvc.delete(Number(id)).subscribe({
        next: () => {
          Swal.fire({ icon: 'success', title: 'Cliente eliminado', timer: 1400, showConfirmButton: false });
          this.loadClients();
        },
        error: err => Swal.fire({
          icon: 'error',
          title: 'No se pudo eliminar',
          text: err?.error?.message ?? 'Puede que el cliente tenga registros relacionados.'
        })
      });
    });
  }
}

import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { OnuService } from '../services/onu.service';
import { OnuMovimiento, OnuOperacionesService, TIPOS_MOVIMIENTO, esDefectuosa, cargoDe, nombreUsuario, mensajeError } from '../services/onu-operaciones.service';
import { OnuFormComponent } from '../onu-form/onu-form.component';
import { ITEMS_CHECKLIST, Onu } from '../../../models/onu.model';
import { Router } from '@angular/router';
import { ClienteOnu, ClienteOnuService } from '../services/cliente-onu.service';
import { ALMACENES, ALMACEN_DEFECTUOSOS, ALMACEN_MANTENIMIENTO, ALMACEN_PRINCIPAL } from '../onu.constants';
import { UserService } from '../../users/services/user.service';
import { AuthService } from '../../../core/services/auth.service';
import Swal from 'sweetalert2';

interface OnuStats {
  total: number; disponibles: number; asignadas: number; enReparacion: number;
  observados: number; instalados: number; recogidos: number; defectuosos: number;
}

@Component({
  selector: 'app-onu-list',
  standalone: true,
  imports: [CommonModule, FormsModule, OnuFormComponent, PageSizeComponent, PagerComponent],
  templateUrl: './onu-list.component.html',
  styleUrls: ['./onu-list.component.css', '../../../shared/components/formato-usuarios.css']
})
export class OnuListComponent implements OnInit {
  private onuService = inject(OnuService);
  private operaciones = inject(OnuOperacionesService);
  private router = inject(Router);
  private clienteSvc = inject(ClienteOnuService);
  private userService = inject(UserService);
  private auth = inject(AuthService);
  clientes: ClienteOnu[] = [];

  onus = signal<Onu[]>([]);
  filteredOnus = signal<Onu[]>([]);
  loading = signal(false);

  showForm = signal(false);
  selectedOnu: Onu | null = null;
  isEditMode = false;

  stats = signal<OnuStats>({
    total: 0, disponibles: 0, asignadas: 0, enReparacion: 0,
    observados: 0, instalados: 0, recogidos: 0, defectuosos: 0
  });

  searchTerm = '';
  selectedEstado = 'TODOS';
  selectedMarca = 'TODAS';
  selectedCondicion = 'TODAS';
  readonly esDefectuosa = esDefectuosa;

  estadoOptions = [
    { value: 'TODOS', label: 'Todos los Estados' },
    { value: 'Disponible', label: 'Disponibles' },
    { value: 'Mantenimiento', label: 'En Mantenimiento' },
    { value: 'Observado', label: 'Observados' },
    { value: 'Instalado', label: 'Instalados' },
    { value: 'Recogido', label: 'Recogidos' },
    { value: 'Defectuoso', label: 'Defectuosos' }
  ];
  marcaOptions = computed(() => {
    const marcas = new Set(this.onus().map(o => (o.marca ?? '').trim()).filter(Boolean));
    return ['TODAS', ...[...marcas].sort((a, b) => a.localeCompare(b, 'es'))];
  });
  selectedModelo = 'TODOS';
  modeloOptions = computed(() => {
    const marca = this.marcaSel();
    const modelos = new Set(this.onus()
      .filter(o => marca !== 'TODAS' && (o.marca ?? '').trim() === marca)
      .map(o => (o.modelo ?? '').trim()).filter(Boolean));
    return ['TODOS', ...[...modelos].sort((a, b) => a.localeCompare(b, 'es'))];
  });
  private marcaSel = signal('TODAS');

  currentPage = 1;
  itemsPerPage = 10;

  ngOnInit(): void {
    this.loadOnus();
    this.clienteSvc.getAll().subscribe({ next: c => this.clientes = c, error: () => this.clientes = [] });
  }

  loadOnus(): void {
    this.loading.set(true);
    this.onuService.getAll().subscribe({
      next: (data) => {
        this.onus.set(data);
        this.calculateStats(data);
        this.applyFilters();
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudieron cargar las ONUs' });
      }
    });
  }

  calculateStats(onus: Onu[]): void {
    this.stats.set({
      total:        onus.length,
      disponibles:  onus.filter(o => o.estado === 'Disponible').length,
      asignadas:    onus.filter(o => o.estado === 'Asignada').length,
      enReparacion: onus.filter(o => o.estado === 'Mantenimiento' || o.estado === 'En Reparación').length,
      instalados:   onus.filter(o => o.estado === 'Instalado').length,
      observados:   onus.filter(o => o.estado === 'Observado').length,
      recogidos:    onus.filter(o => o.estado === 'Recogido').length,
      defectuosos:  onus.filter(o => o.estado === 'Defectuoso').length
    });
  }

  readonly almacenes = ALMACENES;
  selectedAlmacen = 'TODOS';

  contarAlmacen(a: string): number {
    return this.onus().filter(o => (o.almacen ?? '').trim() === a).length;
  }

  elegirAlmacen(a: string): void {
    this.selectedAlmacen = a;
    this.applyFilters();
  }

  applyFilters(): void {
    let result = [...this.onus()];
    if (this.selectedAlmacen !== 'TODOS') result = result.filter(o => (o.almacen ?? '').trim() === this.selectedAlmacen);
    if (this.selectedEstado !== 'TODOS') result = result.filter(o => o.estado === this.selectedEstado);
    if (this.selectedCondicion === 'DEFECTUOSA') result = result.filter(o => esDefectuosa(o.estado));
    if (this.selectedCondicion === 'FUNCIONA') result = result.filter(o => !esDefectuosa(o.estado));
    if (this.selectedMarca !== 'TODAS') result = result.filter(o => (o.marca ?? '').trim() === this.selectedMarca);
    if (this.selectedModelo !== 'TODOS') result = result.filter(o => (o.modelo ?? '').trim() === this.selectedModelo);
    const term = this.searchTerm.toLowerCase().trim();
    const termSimple = term.replace(/[^0-9a-z]/g, '');
    if (term) result = result.filter(o =>
      [o.serial, o.mac, o.modelo, o.marca, o.almacen, o.tipoPortador, o.portador, o.contrato]
        .some(v => {
          const t = String(v ?? '').toLowerCase();
          return t.includes(term) || (termSimple.length > 0 && t.replace(/[^0-9a-z]/g, '').includes(termSimple));
        })
    );
    this.filteredOnus.set(result);
    this.currentPage = 1;
  }

  onSearchChange(): void { this.applyFilters(); }
  onEstadoChange(): void { this.applyFilters(); }
  onMarcaChange():  void { this.marcaSel.set(this.selectedMarca); this.selectedModelo = 'TODOS'; this.applyFilters(); }
  transferir(onu: Onu): void {
    if (!onu.id) return;
    this.userService.getAll().subscribe({
      next: (users: any[]) => {
        const tecnicos = users.filter(u => cargoDe(u) === 'Técnico').map(u => nombreUsuario(u))
          .filter(n => n.trim().toLowerCase() !== String(onu.portador ?? '').trim().toLowerCase())
          .sort((a, b) => a.localeCompare(b, 'es'));
        if (!tecnicos.length) {
          Swal.fire({ icon: 'info', title: 'Sin otros técnicos', text: 'No hay otro técnico registrado al que se pueda transferir.' });
          return;
        }
        const opciones = tecnicos.map(n => `<option value="${this.esc(n)}">${this.esc(n)}</option>`).join('');
        Swal.fire({
          title: 'Transferir ONU a otro técnico',
          html: `<p style="margin:0 0 10px;font-size:13px"><b>${this.esc(onu.marca)} ${this.esc(onu.modelo)}</b> · ${this.esc(onu.serial)}<br/>Actualmente con: <b>${this.esc(onu.portador ?? '—')}</b></p>
                 <select id="tr-tec" class="swal2-select" style="width:90%"><option value="">Selecciona el técnico que recibe</option>${opciones}</select>
                 <textarea id="tr-obs" class="swal2-textarea" placeholder="Observaciones (opcional)" style="width:90%"></textarea>`,
          showCancelButton: true, confirmButtonText: 'Transferir', cancelButtonText: 'Cancelar', confirmButtonColor: '#0f766e',
          preConfirm: () => {
            const tec = (document.getElementById('tr-tec') as HTMLSelectElement).value;
            if (!tec) { Swal.showValidationMessage('Selecciona el técnico que recibe la ONU'); return false; }
            return { tec, obs: (document.getElementById('tr-obs') as HTMLTextAreaElement).value.trim() };
          }
        }).then(r => {
          if (!r.isConfirmed || !r.value) return;
          const { tec, obs } = r.value as { tec: string; obs: string };
          this.operaciones.transferir({ usuario: tec, cargo: 'Técnico', observaciones: obs || undefined, items: [{ onuId: onu.id! }] }).subscribe({
            next: () => { Swal.fire({ icon: 'success', title: 'ONU transferida', text: `Ahora está a cargo de ${tec}.`, timer: 2000, showConfirmButton: false }); this.loadOnus(); },
            error: err => Swal.fire({ icon: 'error', title: 'No se pudo transferir', text: mensajeError(err) })
          });
        });
      },
      error: () => Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudo cargar la lista de técnicos.' })
    });
  }

  private actor(): { registradoPor?: string; cargoRegistro?: string } {
    const u: any = this.auth.getCurrentUser();
    return u ? { registradoPor: nombreUsuario(u), cargoRegistro: cargoDe(u) || u?.profile?.cargo || u?.rol?.nombre || '' } : {};
  }

  asignarATecnico(onu: Onu): void {
    if (!onu.id) return;
    this.userService.getAll().subscribe({
      next: (users: any[]) => {
        const tecnicos = users.filter(u => cargoDe(u) === 'Técnico').map(u => nombreUsuario(u)).sort((a, b) => a.localeCompare(b, 'es'));
        if (!tecnicos.length) { Swal.fire({ icon: 'info', title: 'Sin técnicos', text: 'No hay técnicos registrados.' }); return; }
        const opciones = tecnicos.map(n => `<option value="${this.esc(n)}">${this.esc(n)}</option>`).join('');
        Swal.fire({
          title: 'Asignar ONU a un técnico',
          html: `<p style="margin:0 0 10px;font-size:13px"><b>${this.esc(onu.marca)} ${this.esc(onu.modelo)}</b> · ${this.esc(onu.serial)}</p>
                 <select id="as-tec" class="swal2-select" style="width:90%"><option value="">Selecciona el técnico responsable</option>${opciones}</select>
                 <textarea id="as-obs" class="swal2-textarea" placeholder="Observaciones (opcional)" style="width:90%"></textarea>`,
          showCancelButton: true, confirmButtonText: 'Asignar', cancelButtonText: 'Cancelar', confirmButtonColor: '#0f766e',
          preConfirm: () => {
            const tec = (document.getElementById('as-tec') as HTMLSelectElement).value;
            if (!tec) { Swal.showValidationMessage('Selecciona el técnico responsable'); return false; }
            return { tec, obs: (document.getElementById('as-obs') as HTMLTextAreaElement).value.trim() };
          }
        }).then(r => {
          if (!r.isConfirmed || !r.value) return;
          const { tec, obs } = r.value as { tec: string; obs: string };
          this.operaciones.asignar({ tipoDestino: 'USUARIO', usuario: tec, cargo: 'Técnico', observaciones: obs || undefined, items: [{ onuId: onu.id! }] }).subscribe({
            next: () => { Swal.fire({ icon: 'success', title: 'ONU asignada', text: `Responsable: ${tec}.`, timer: 1800, showConfirmButton: false }); this.loadOnus(); },
            error: err => Swal.fire({ icon: 'error', title: 'No se pudo asignar', text: mensajeError(err) })
          });
        });
      },
      error: () => Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudo cargar la lista de técnicos.' })
    });
  }
  retirar(onu: Onu): void {
    if (!onu.id) return;
    this.userService.getAll().subscribe({
      next: (users: any[]) => {
        const tecnicos = users.filter(u => cargoDe(u) === 'Técnico').map(u => nombreUsuario(u)).sort((a, b) => a.localeCompare(b, 'es'));
        const optTec = tecnicos.map(n => `<option value="${this.esc(n)}">${this.esc(n)}</option>`).join('');
        const optCli = this.clientes.filter(c => String(c.nombre ?? '').trim().toLowerCase() !== String(onu.portador ?? '').trim().toLowerCase())
          .map(c => `<option value="${c.id}">${this.esc(c.nombre)}${c.numeroContrato ? ' — Contrato ' + this.esc(c.numeroContrato) : ''}</option>`).join('');
        const almacenes = [ALMACEN_MANTENIMIENTO, ALMACEN_PRINCIPAL, ALMACEN_DEFECTUOSOS]
          .map(a => `<option value="${this.esc(a)}">${this.esc(a)}</option>`).join('');
        Swal.fire({
          title: 'Retirar ONU del cliente',
          width: 520,
          html: `<div style="text-align:left;font-size:13px">
              <p style="margin:0 0 8px"><b>${this.esc(onu.marca)} ${this.esc(onu.modelo)}</b> · ${this.esc(onu.serial)}<br/>Cliente actual: <b>${this.esc(onu.portador ?? '—')}</b></p>
              <label style="font-weight:700">¿A dónde va la ONU?</label>
              <select id="rt-dest" class="swal2-select" style="width:100%;margin:6px 0 8px">
                <option value="ALMACEN">Vuelve al almacén (para revisión)</option>
                <option value="TECNICO">Queda con un técnico</option>
                <option value="CLIENTE">Se reasigna a otro cliente</option>
              </select>
              <div id="rt-alm"><select id="rt-almacen" class="swal2-select" style="width:100%">${almacenes}</select></div>
              <div id="rt-tec" style="display:none"><select id="rt-tecnico" class="swal2-select" style="width:100%"><option value="">Selecciona el técnico</option>${optTec}</select></div>
              <div id="rt-cli" style="display:none"><select id="rt-cliente" class="swal2-select" style="width:100%"><option value="">Selecciona el cliente</option>${optCli}</select></div>
              <textarea id="rt-obs" class="swal2-textarea" placeholder="Motivo / observaciones (opcional)" style="width:100%;margin:8px 0 0"></textarea>
            </div>`,
          showCancelButton: true, confirmButtonText: 'Retirar', cancelButtonText: 'Cancelar', confirmButtonColor: '#0f766e',
          didOpen: () => {
            const d = document.getElementById('rt-dest') as HTMLSelectElement;
            const f = () => {
              (document.getElementById('rt-alm') as HTMLElement).style.display = d.value === 'ALMACEN' ? 'block' : 'none';
              (document.getElementById('rt-tec') as HTMLElement).style.display = d.value === 'TECNICO' ? 'block' : 'none';
              (document.getElementById('rt-cli') as HTMLElement).style.display = d.value === 'CLIENTE' ? 'block' : 'none';
            };
            d.addEventListener('change', f); f();
          },
          preConfirm: () => {
            const destino = (document.getElementById('rt-dest') as HTMLSelectElement).value;
            const almacen = (document.getElementById('rt-almacen') as HTMLSelectElement).value;
            const tecnico = (document.getElementById('rt-tecnico') as HTMLSelectElement).value;
            const cliente = (document.getElementById('rt-cliente') as HTMLSelectElement).value;
            if (destino === 'TECNICO' && !tecnico) { Swal.showValidationMessage('Selecciona el técnico'); return false; }
            if (destino === 'CLIENTE' && !cliente) { Swal.showValidationMessage('Selecciona el cliente'); return false; }
            return { destino, almacen, tecnico, cliente, obs: (document.getElementById('rt-obs') as HTMLTextAreaElement).value.trim() };
          }
        }).then(r => {
          if (!r.isConfirmed || !r.value) return;
          const v = r.value as { destino: 'ALMACEN' | 'TECNICO' | 'CLIENTE'; almacen: string; tecnico: string; cliente: string; obs: string };
          const a: any = this.actor();
          this.operaciones.retirar({
            tipoDestino: v.destino,
            almacen: v.destino === 'ALMACEN' ? v.almacen : undefined,
            usuario: v.destino === 'TECNICO' ? v.tecnico : undefined,
            clienteId: v.destino === 'CLIENTE' ? Number(v.cliente) : undefined,
            cargo: a.cargoRegistro || undefined,
            observaciones: v.obs || undefined,
            items: [{ onuId: onu.id! }]
          }).subscribe({
            next: () => { Swal.fire({ icon: 'success', title: 'ONU retirada', timer: 1800, showConfirmButton: false }); this.loadOnus(); },
            error: err => Swal.fire({ icon: 'error', title: 'No se pudo retirar', text: mensajeError(err) })
          });
        });
      },
      error: () => Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudo cargar la lista de técnicos.' })
    });
  }
  instalar(onu: Onu): void { if (onu.id) this.router.navigate(['/onus/assign', onu.id]); }
  openNew():  void { this.isEditMode = false; this.selectedOnu = null; this.showForm.set(true); }
  openEdit(onu: Onu): void { this.isEditMode = true; this.selectedOnu = onu; this.showForm.set(true); }
  closeForm(): void { this.showForm.set(false); this.selectedOnu = null; }
  onSaved():  void { this.closeForm(); this.loadOnus(); }

  deleteOnu(onu: Onu): void {
    if (onu.estado === 'Asignada' || onu.estado === 'Instalado') {
      Swal.fire({ icon: 'error', title: 'No se puede eliminar', text: 'Primero desasigna la ONU.' });
      return;
    }
    Swal.fire({
      title: '¿Eliminar ONU?',
      html: `<p><strong>${onu.marca} ${onu.modelo}</strong><br/><small>Serial: ${onu.serial}</small></p>`,
      icon: 'warning', showCancelButton: true,
      confirmButtonColor: '#ef4444', cancelButtonColor: '#6b7280',
      confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar'
    }).then(r => {
      if (r.isConfirmed && onu.id) {
        this.onuService.delete(onu.id).subscribe({
          next: () => { Swal.fire({ icon: 'success', title: 'ONU Eliminada', timer: 1500, showConfirmButton: false }); this.loadOnus(); },
          error: () => Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudo eliminar' })
        });
      }
    });
  }

  cambiarEstado(onu: Onu): void {
    const opciones = this.estadoOptions.filter(e => e.value !== 'TODOS')
      .map(e => `<option value="${e.value}" ${e.value === onu.estado ? 'selected' : ''}>${this.esc(e.label)}</option>`).join('');
    const clientes = this.clientes
      .map(c => `<option value="${c.id}">${this.esc(c.nombre)}${c.numeroContrato ? ' — Contrato ' + this.esc(c.numeroContrato) : ''}</option>`).join('');

    Swal.fire({
      title: `Cambiar Estado — ${this.esc(onu.marca)} ${this.esc(onu.modelo)}`,
      html: `
        <div style="text-align:left">
          <label for="sw-estado" style="font-weight:700;font-size:13px">Estado</label>
          <select id="sw-estado" class="swal2-select" style="width:100%;margin:6px 0 10px">${opciones}</select>
          <div id="sw-cli-box" style="display:none">
            <label for="sw-cliente" style="font-weight:700;font-size:13px">Cliente ONU donde se instala</label>
            <select id="sw-cliente" class="swal2-select" style="width:100%;margin:6px 0 4px">
              <option value="">Seleccionar cliente...</option>${clientes}
            </select>
          </div>
          <div id="sw-info" style="font-size:12.5px;color:#6b7280;margin-top:6px"></div>
        </div>`,
      showCancelButton: true, confirmButtonColor: '#1b6f6f',
      confirmButtonText: 'Cambiar', cancelButtonText: 'Cancelar',
      didOpen: () => {
        const est = document.getElementById('sw-estado') as HTMLSelectElement;
        const box = document.getElementById('sw-cli-box') as HTMLElement;
        const info = document.getElementById('sw-info') as HTMLElement;
        const porEstado = (e: string): string | null =>
          e === 'Disponible' ? ALMACEN_PRINCIPAL :
            e === 'Mantenimiento' || e === 'Observado' ? ALMACEN_MANTENIMIENTO :
              e === 'Defectuoso' ? ALMACEN_DEFECTUOSOS : null;
        const refrescar = () => {
          box.style.display = est.value === 'Instalado' ? 'block' : 'none';
          const def = porEstado(est.value);
          info.textContent = def ? `Se quitará el responsable y quedará automáticamente en «${def}».` : '';
        };
        est.addEventListener('change', refrescar);
        refrescar();
      },
      preConfirm: () => {
        const estado = (document.getElementById('sw-estado') as HTMLSelectElement).value;
        const clienteId = (document.getElementById('sw-cliente') as HTMLSelectElement | null)?.value ?? '';
        if (estado === 'Instalado' && !clienteId) {
          Swal.showValidationMessage('Selecciona el cliente donde se instala la ONU');
          return false;
        }
        return { estado, clienteId };
      }
    }).then(r => {
      if (!r.isConfirmed || !onu.id || !r.value) return;
      const { estado, clienteId } = r.value as { estado: string; clienteId: string };

      let tipoPortador = onu.tipoPortador;
      let portador = onu.portador;
      let almacen = onu.almacen;
      let contrato = onu.contrato;

      if (estado === 'Instalado') {
        const c = this.clientes.find(x => x.id === Number(clienteId));
        tipoPortador = 'Cliente';
        portador = c?.nombre ?? '';
        contrato = c?.numeroContrato ? Number(c.numeroContrato) : contrato;
        almacen = undefined;
      } else if (estado === 'Disponible' || estado === 'Mantenimiento' || estado === 'Observado' || estado === 'Defectuoso') {
        tipoPortador = undefined as any;
        portador = undefined as any;
        contrato = undefined;
        almacen = estado === 'Disponible' ? ALMACEN_PRINCIPAL : estado === 'Defectuoso' ? ALMACEN_DEFECTUOSOS : ALMACEN_MANTENIMIENTO;
      }

      this.onuService.update(onu.id, {
        marca: onu.marca, modelo: onu.modelo, serial: onu.serial, mac: onu.mac, observaciones: onu.observaciones,
        estado: estado as any, contrato, codigoQR: onu.codigoQR, tipoPortador, portador, almacen,
        ...this.actor()
      }).subscribe({
        next: () => { Swal.fire({ icon: 'success', title: `Estado: ${estado}`, timer: 1800, showConfirmButton: false }); this.loadOnus(); },
        error: (err) => Swal.fire({ icon: 'error', title: 'No se pudo actualizar', text: mensajeError(err) })
      });
    });
  }

  private esc(v: unknown): string {
    return String(v ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  viewDetails(onu: Onu): void {
    const cliente = onu.client ? `${onu.client.nombre ?? onu.client.name ?? ''} ${onu.client.apellido ?? ''}`.trim() : '';
    const base = `<div style="text-align:left;padding:8px;font-size:14px">
        <p><b>Serial:</b> ${this.esc(onu.serial)}</p>
        <p><b>MAC:</b> ${this.esc(onu.mac)}</p>
        <p><b>Estado:</b> ${this.esc(onu.estado)}</p>
        ${onu.almacen ? `<p><b>Almacén:</b> ${this.esc(onu.almacen)}</p>` : ''}
        ${onu.portador ? `<p><b>Portador:</b> ${this.esc(onu.portador)} <small>(${this.esc(onu.tipoPortador)})</small></p>` : ''}
        ${onu.contrato ? `<p><b>Contrato:</b> #${this.esc(onu.contrato)}</p>` : ''}
        ${onu.observaciones ? `<p><b>Observaciones:</b> ${this.esc(onu.observaciones)}</p>` : ''}
        ${cliente ? `<hr/><p><b>Cliente:</b> ${this.esc(cliente)}</p>` : ''}
      </div>`;
    const mostrar = (historial: OnuMovimiento[]) => {
      const filas = historial.map(m => {
        const quien = m.usuario ? `${m.usuario}${m.cargo ? ` (${m.cargo})` : ''}` : (m.cargo ?? '');
        const alm = m.almacen ? `Almacén: ${m.almacen}` : '';
        const lista = this.htmlChecklist(m);
        return `<tr>
          <td style="padding:5px 6px;white-space:nowrap">${this.esc(new Date(m.fecha).toLocaleDateString('es-BO'))}</td>
          <td style="padding:5px 6px"><b>${this.esc(TIPOS_MOVIMIENTO[m.tipo]?.nombre ?? m.tipo)}</b><br/><small style="color:#6b7280">${this.esc(TIPOS_MOVIMIENTO[m.tipo]?.grupo ?? '')}</small></td>
          <td style="padding:5px 6px">${this.esc(quien) || '—'}</td>
          <td style="padding:5px 6px">${this.esc([alm, m.detalle].filter(Boolean).join(' · ')) || '—'}${lista}</td>
        </tr>`;
      }).join('');
      const bloque = historial.length
        ? `<hr/><p style="text-align:left;margin:6px 8px"><b>Historial completo</b> <small style="color:#6b7280">(asignaciones, retiros, mantenimientos y ediciones; nada se borra)</small></p>
           <div style="max-height:240px;overflow:auto"><table style="width:100%;font-size:12px;text-align:left">
             <thead><tr style="color:#6b7280"><th style="padding:4px 6px">Fecha</th><th style="padding:4px 6px">Operación</th><th style="padding:4px 6px">Usuario (cargo)</th><th style="padding:4px 6px">Detalle</th></tr></thead>
             <tbody>${filas}</tbody></table></div>`
        : '';
      Swal.fire({ title: `${this.esc(onu.marca)} ${this.esc(onu.modelo)}`, html: base + bloque, icon: 'info', confirmButtonColor: '#1b6f6f', width: 720 });
    };

    if (!onu.id) { mostrar([]); return; }
    this.operaciones.movimientosDe(onu.id).subscribe({ next: mostrar, error: () => mostrar([]) });
  }
  private htmlChecklist(m: OnuMovimiento): string {
    if (!m.checklist) return '';
    let datos: Record<string, boolean>;
    try { datos = JSON.parse(m.checklist); } catch { return ''; }
    if (!datos || typeof datos !== 'object') return '';
    const completo = m.checklistCompleto ?? ITEMS_CHECKLIST.every(i => datos[i.clave]);
    const chip = completo
      ? '<span style="display:inline-block;padding:2px 10px;border-radius:99px;font-size:11px;font-weight:700;background:#d1fae5;color:#047857">Lista completa</span>'
      : '<span style="display:inline-block;padding:2px 10px;border-radius:99px;font-size:11px;font-weight:700;background:#fef3c7;color:#b45309">Lista con observaciones</span>';
    const items = ITEMS_CHECKLIST.map(i => datos[i.clave]
      ? `<div style="color:#047857"><i class="fas fa-check-circle"></i> ${this.esc(i.texto)}</div>`
      : `<div style="color:#b45309"><i class="fas fa-times-circle"></i> ${this.esc(i.texto)}</div>`).join('');
    return `<div style="margin-top:6px">${chip}<div style="margin-top:4px;font-size:11px">${items}</div></div>`;
  }

  getEstadoBadgeClass(estado: string): string {
    const m: any = { 'Disponible': 'badge-success', 'Asignada': 'badge-info', 'Mantenimiento': 'badge-warning', 'En Reparación': 'badge-warning', 'Instalado': 'badge-info', 'Observado': 'badge-warning', 'Recogido': 'badge-secondary', 'Defectuoso': 'badge-danger' };
    return m[estado] || 'badge-secondary';
  }

  getPaginatedOnus(): Onu[] { const s = (this.currentPage-1)*this.itemsPerPage; return this.filteredOnus().slice(s, s+this.itemsPerPage); }
}

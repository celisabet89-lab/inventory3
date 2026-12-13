import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { OnuService } from '../services/onu.service';
import { OnuOperacionesService, cargoDe, hoyISO, mensajeError, nombreUsuario } from '../services/onu-operaciones.service';
import { UserService } from '../../users/services/user.service';
import { AuthService } from '../../../core/services/auth.service';
import { ClienteOnu, ClienteOnuService } from '../services/cliente-onu.service';
import { CargoUsuario, TipoDestino } from '../services/onu-operaciones.service';
import { ChecklistInstalacion, ITEMS_CHECKLIST, Onu } from '../../../models/onu.model';
import { MENSAJE_OFFLINE, esRespuestaOffline } from '../../../core/services/offline-queue.service';

interface LineaDetalle {
  onu: Onu;
  observaciones: string;
}

@Component({
  selector: 'app-onu-asignar',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './onu-assignment.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './onu-assignment.component.css']
})
export class OnuAsignarComponent implements OnInit {
  private onuService = inject(OnuService);
  private operaciones = inject(OnuOperacionesService);
  private userService = inject(UserService);
  private clienteSvc = inject(ClienteOnuService);
  private auth = inject(AuthService);

  readonly cargos: CargoUsuario[] = ['Técnico', 'Administrador', 'Encargado'];
  clientes = signal<ClienteOnu[]>([]);

  onus = signal<Onu[]>([]);
  usuarios = signal<string[]>([]);
  private cargosPorUsuario = new Map<string, CargoUsuario | ''>();
  detalle = signal<LineaDetalle[]>([]);
  busqueda = signal('');
  cargando = signal(false);
  guardando = signal(false);

  fecha = hoyISO();
  tipoDestino: TipoDestino = 'USUARIO';
  usuario = '';
  cargo: CargoUsuario | '' = '';
  empresa = '';
  clienteId: number | null = null;
  observaciones = '';

  readonly itemsChecklist = ITEMS_CHECKLIST;
  checklist: ChecklistInstalacion = this.checklistVacio();
  observacionChecklist = '';

  private checklistVacio(): ChecklistInstalacion {
    return { onuEncendida: false, potenciaOptica: false, fibraLimpia: false, internetProbado: false, wifiConfigurado: false, clienteConforme: false };
  }
  get checklistIncompleto(): boolean {
    return this.itemsChecklist.some(i => !this.checklist[i.clave]);
  }

  filtroMarca = signal('');
  filtroModelo = signal('');
  marcasDisp = computed(() => [...new Set(this.onus().filter(o => o.estado === 'Disponible').map(o => (o.marca ?? '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'es')));
  modelosDisp = computed(() => {
    const marca = this.filtroMarca();
    if (!marca) return [];
    return [...new Set(this.onus().filter(o => o.estado === 'Disponible' && (o.marca ?? '').trim() === marca)
      .map(o => (o.modelo ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  });
  cambiarMarca(v: string): void { this.filtroMarca.set(v); this.filtroModelo.set(''); }
  disponibles = computed(() => {
    const enDetalle = new Set(this.detalle().map(l => l.onu.id));
    const t = this.busqueda().toLowerCase().trim();
    return this.onus()
      .filter(o => o.estado === 'Disponible' && !enDetalle.has(o.id))
      .filter(o => !this.filtroMarca() || (o.marca ?? '').trim() === this.filtroMarca())
      .filter(o => !this.filtroModelo() || (o.modelo ?? '').trim() === this.filtroModelo())
      .filter(o => !t || [o.id, o.marca, o.modelo, o.serial, o.mac, (o as any).almacen]
        .some(v => { const x = String(v ?? '').toLowerCase(); const ts = t.replace(/[^0-9a-z]/g, ''); return x.includes(t) || (ts.length > 0 && x.replace(/[^0-9a-z]/g, '').includes(ts)); }));
  });

  ngOnInit(): void {
    const actual = this.auth.getCurrentUser();
    if (actual) {
      this.usuario = nombreUsuario(actual);
      this.cargo = cargoDe(actual);
    }
    this.cargar();
    this.clienteSvc.getAll().subscribe({ next: c => this.clientes.set(c), error: () => this.clientes.set([]) });
    this.userService.getAll().subscribe({
      next: users => {
        users.forEach(u => this.cargosPorUsuario.set(nombreUsuario(u), cargoDe(u)));
        const nombres = new Set(users.map(nombreUsuario));
        if (this.usuario) nombres.add(this.usuario);
        this.usuarios.set([...nombres].sort((a, b) => a.localeCompare(b, 'es')));
      },
      error: () => this.usuarios.set([])
    });
  }

  alElegirUsuario(): void {
    this.cargo = this.cargosPorUsuario.get(this.usuario) ?? '';
  }

  cargar(): void {
    this.cargando.set(true);
    this.onuService.getAll().subscribe({
      next: data => { this.onus.set(data); this.cargando.set(false); },
      error: () => {
        this.cargando.set(false);
        Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudieron cargar las ONUs' });
      }
    });
  }

  agregar(onu: Onu): void {
    this.detalle.update(l => [...l, { onu, observaciones: '' }]);
  }

  quitar(linea: LineaDetalle): void {
    this.detalle.update(l => l.filter(x => x !== linea));
  }

  registrar(): void {
    let destino = '';
    if (this.tipoDestino === 'USUARIO') {
      if (!this.usuario) {
        Swal.fire({ icon: 'warning', title: 'Falta el usuario', text: 'Selecciona el usuario al que se asignan las ONUs.' });
        return;
      }
      if (!this.cargo) {
        Swal.fire({ icon: 'warning', title: 'Falta el cargo', text: 'Indica si es Técnico, Administrador o Encargado.' });
        return;
      }
      destino = `${this.cargo} ${this.usuario}`;
    } else if (this.tipoDestino === 'EMPRESA') {
      if (!this.empresa.trim()) {
        Swal.fire({ icon: 'warning', title: 'Falta la empresa', text: 'Escribe el nombre de la empresa.' });
        return;
      }
      destino = `la empresa ${this.empresa.trim()}`;
    } else {
      const c = this.clientes().find(x => x.id === Number(this.clienteId));
      if (!c) {
        Swal.fire({ icon: 'warning', title: 'Falta el cliente', text: 'Selecciona el cliente.' });
        return;
      }
      destino = `el cliente ${c.nombre}`;
    }
    if (!this.detalle().length) {
      Swal.fire({ icon: 'warning', title: 'Detalle vacío', text: 'Agrega al menos una ONU al detalle.' });
      return;
    }

    const esCliente = this.tipoDestino === 'CLIENTE';
    if (esCliente && this.checklistIncompleto && !this.observacionChecklist.trim()) {
      Swal.fire({ icon: 'warning', title: 'Falta la observación de la lista', text: 'Hay ítems sin marcar en la lista de verificación. Explica el motivo en "Observación de la lista".' });
      return;
    }

    this.guardando.set(true);
    this.operaciones.asignar({
      fecha: this.fecha,
      tipoDestino: this.tipoDestino,
      usuario: this.tipoDestino === 'USUARIO' ? this.usuario : undefined,
      cargo: this.tipoDestino === 'USUARIO' && this.cargo ? this.cargo : undefined,
      empresa: this.tipoDestino === 'EMPRESA' ? this.empresa.trim() : undefined,
      clienteId: this.tipoDestino === 'CLIENTE' && this.clienteId ? Number(this.clienteId) : undefined,
      observaciones: this.observaciones,
      checklist: esCliente ? JSON.stringify(this.checklist) : undefined,
      observacionChecklist: esCliente ? this.observacionChecklist.trim() : undefined,
      items: this.detalle().map(l => ({ onuId: l.onu.id!, observaciones: l.observaciones }))
    }).subscribe({
      next: res => {
        this.guardando.set(false);
        if (esRespuestaOffline(res)) {
          Swal.fire({ icon: 'info', title: 'Guardada sin conexión', text: MENSAJE_OFFLINE, confirmButtonColor: '#1b6f6f' });
          this.limpiarTrasEnvio();
          return;
        }
        Swal.fire({ icon: 'success', title: 'Asignación registrada', text: this.tipoDestino === 'CLIENTE' ? `${res.length} ONU(s) instaladas en ${destino}.` : `${res.length} ONU(s) asignadas a ${destino}.`, timer: 2200, showConfirmButton: false });
        this.limpiarTrasEnvio();
        this.cargar();
      },
      error: err => {
        this.guardando.set(false);
        Swal.fire({ icon: 'error', title: 'No se pudo registrar', text: mensajeError(err) });
      }
    });
  }

  private limpiarTrasEnvio(): void {
    this.detalle.set([]);
    this.observaciones = '';
    this.checklist = this.checklistVacio();
    this.observacionChecklist = '';
  }
}

import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { ClienteOnu, ClienteOnuService, TipoClienteOnu, TipoClienteOnuService } from '../services/cliente-onu.service';
import { cargoDe, mensajeError, nombreUsuario } from '../services/onu-operaciones.service';
import { ETIQUETA_TIPO, ServicioCliente, ServicioClienteService, TIPOS_ACTIVIDAD, TipoServicio } from '../services/servicio-cliente.service';
import { OnuService } from '../services/onu.service';
import { MarcaOnuService, MarcaOnu } from '../services/marca-onu.service';
import { ModeloOnuService, ModeloOnu } from '../services/modelo-onu.service';
import { AsignacionMaterial, MaterialTecnicoService } from '../../products/services/material-tecnico.service';
import { Onu } from '../../../models/onu.model';
import { UserService } from '../../users/services/user.service';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-cliente-onu-list',
  standalone: true,
  imports: [FormsModule, DatePipe, PageSizeComponent, PagerComponent],
  templateUrl: './cliente-onu-list.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './cliente-onu-list.component.css', '../../../shared/components/formato-usuarios.css']
})
export class ClienteOnuListComponent implements OnInit {
  private svc = inject(ClienteOnuService);
  private tiposSvc = inject(TipoClienteOnuService);
  private servicioSvc = inject(ServicioClienteService);
  private userSvc = inject(UserService);
  private auth = inject(AuthService);
  private onuSvc = inject(OnuService);
  private marcaSvc = inject(MarcaOnuService);
  private modeloSvc = inject(ModeloOnuService);
  private matSvc = inject(MaterialTecnicoService);
  readonly tiposActividad = TIPOS_ACTIVIDAD;
  readonly etiquetaTipo = ETIQUETA_TIPO;

  histCliente = signal<ClienteOnu | null>(null);
  servicios = signal<ServicioCliente[]>([]);
  cargandoHist = signal(false);
  guardandoServ = signal(false);
  tecnicos = signal<string[]>([]);
  formServ = signal<TipoServicio | null>(null);
  editServId: number | null = null;
  servForm = { fecha: '', tecnico: '', detalle: '', barrio: '', tipo: 'MANTENIMIENTO' as TipoServicio,
    marca: '', modelo: '', onuId: null as number | null, defectuosa: false, onuAnteriorId: null as number | null };
  onusAll = signal<Onu[]>([]);
  marcas = signal<MarcaOnu[]>([]);
  modelosAll = signal<ModeloOnu[]>([]);
  misMateriales = signal<AsignacionMaterial[]>([]);
  usoMat: Record<number, number> = {};
  readonly esTecnico = this.auth.rol() === 'TECNICO';
  readonly puedeEditar = true;
  readonly hoy = new Date().toISOString().slice(0, 10);
  readonly puedeBorrar = this.auth.rol() === 'ADMIN' || this.auth.rol() === 'ENCARGADO';

  instalacion = computed(() => this.servicios().find(s => s.tipo === 'INSTALACION') ?? null);
  mantenimientos = computed(() => this.servicios().filter(s => s.tipo !== 'INSTALACION'));
  modelosDeMarca = computed(() => {
    const m = this.servForm.marca;
    return this.modelosAll().filter(x => (x.marca?.nombre ?? '').toLowerCase() === m.toLowerCase());
  });
  onusDisponibles = computed(() => {
    const f = this.servForm;
    return this.onusAll().filter(o => o.estado === 'Disponible'
      && (!f.marca || o.marca?.toLowerCase() === f.marca.toLowerCase())
      && (!f.modelo || o.modelo?.toLowerCase() === f.modelo.toLowerCase()));
  });
  onuActual = computed(() => {
    const c = this.histCliente();
    if (!c?.numeroContrato) return null;
    return this.onusAll().find(o => o.estado === 'Instalado' && o.contrato === c.numeroContrato) ?? null;
  });

  abrirHistorial(c: ClienteOnu): void {
    if (c.id == null) return;
    this.histCliente.set(c);
    this.servicios.set([]);
    this.formServ.set(null);
    this.cargarHistorial(c.id);
    this.cargarOnus();
    if (!this.tecnicos().length) {
      this.userSvc.getAll().subscribe({
        next: (us: any[]) => this.tecnicos.set(us.filter(u => cargoDe(u) === 'Técnico').map(u => nombreUsuario(u))
          .sort((a, b) => a.localeCompare(b, 'es'))),
        error: () => {}
      });
    }
  }

  cerrarHistorial(): void { this.histCliente.set(null); this.formServ.set(null); }

  cambiarCliente(id: string): void {
    const c = this.clientes().find(x => String(x.id) === id);
    if (c) this.abrirHistorial(c);
  }

  private cargarOnus(): void {
    this.onuSvc.getAll().subscribe({ next: l => this.onusAll.set(l ?? []), error: () => {} });
    if (!this.marcas().length) this.marcaSvc.getAll().subscribe({ next: m => this.marcas.set(m ?? []), error: () => {} });
    if (!this.modelosAll().length) this.modeloSvc.getAll().subscribe({ next: m => this.modelosAll.set(m ?? []), error: () => {} });
  }

  alElegirMarca(): void { this.servForm.modelo = ''; this.servForm.onuId = null; }
  alElegirModelo(): void { this.servForm.onuId = null; }

  editarClienteDesdeHistorial(): void {
    const c = this.histCliente();
    if (c) this.editar(c);
  }

  private cargarHistorial(id: number): void {
    this.cargandoHist.set(true);
    this.servicioSvc.getAll(id).subscribe({
      next: l => { this.servicios.set(l ?? []); this.cargandoHist.set(false); },
      error: () => { this.cargandoHist.set(false); Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudo cargar el historial del cliente.' }); }
    });
  }

  private miId(): number | undefined {
    const u: any = this.auth.getCurrentUser();
    return u?.idUser ?? u?.idUsuario ?? u?.userId ?? u?.id;
  }

  private formVacio(tipo: TipoServicio) {
    const yo: any = this.auth.getCurrentUser();
    const miNombre = yo ? nombreUsuario(yo) : '';
    this.servForm = { fecha: this.hoy, tecnico: cargoDe(yo) === 'Técnico' ? miNombre : '', detalle: '',
      barrio: this.histCliente()?.direccion ?? '', tipo, marca: '', modelo: '', onuId: null, defectuosa: false,
      onuAnteriorId: this.onuActual()?.id ?? null };
    this.usoMat = {};
    this.misMateriales.set([]);
    const id = this.miId();
    if (this.esTecnico && id != null && tipo !== 'CAMBIO_ONU') {
      this.matSvc.getAll(id).subscribe({ next: l => this.misMateriales.set((l ?? []).filter(a => (a.pendiente ?? 0) > 0)), error: () => {} });
    }
  }

  nuevoServicio(tipo: TipoServicio): void {
    this.editServId = null;
    this.formVacio(tipo);
    this.formServ.set(tipo);
  }

  editarServicio(s: ServicioCliente): void {
    this.editServId = s.id ?? null;
    this.formVacio(s.tipo);
    this.servForm = { ...this.servForm, fecha: s.fecha, tecnico: s.tecnico, detalle: s.detalle ?? '', barrio: s.barrio ?? '', tipo: s.tipo };
    this.misMateriales.set([]);
    this.formServ.set(s.tipo);
  }

  guardarServicio(): void {
    const c = this.histCliente(); const modo = this.formServ();
    if (!c?.id || !modo || this.guardandoServ()) return;
    const f = this.servForm;
    const aviso = (text: string) => Swal.fire({ icon: 'warning', title: 'Revisa los datos', text });
    if (!f.fecha) return void aviso('Indica la fecha.');
    if (f.fecha > this.hoy) return void aviso('La fecha no puede ser futura.');
    if (!f.tecnico.trim()) return void aviso('Indica el técnico responsable.');
    const yo: any = this.auth.getCurrentUser();
    const quien = yo ? nombreUsuario(yo) : undefined;
    const ok = () => { this.guardandoServ.set(false); this.formServ.set(null); this.editServId = null; this.cargarHistorial(c.id!); this.cargarOnus(); };
    const ko = (e: any) => { this.guardandoServ.set(false); Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: mensajeError(e) }); };

    if (this.editServId != null) {
      const tipo = modo === 'CAMBIO_ONU' ? 'CAMBIO_ONU' : f.tipo;
      if (tipo === 'MANTENIMIENTO' && !f.detalle.trim()) return void aviso('Describe el mantenimiento realizado.');
      this.guardandoServ.set(true);
      this.servicioSvc.update(this.editServId, { clienteId: c.id, tipo, fecha: f.fecha, tecnico: f.tecnico.trim(),
        detalle: f.detalle.trim(), barrio: f.barrio.trim() }).subscribe({ next: ok, error: ko });
      return;
    }

    if (modo === 'CAMBIO_ONU') {
      if (!f.onuId) return void aviso('Selecciona la ONU que se instalará.');
      this.guardandoServ.set(true);
      this.servicioSvc.cambioOnu({ clienteId: c.id, onuNuevaId: f.onuId, onuAnteriorId: f.onuAnteriorId, tecnico: f.tecnico.trim(),
        fecha: f.fecha, barrio: f.barrio.trim(), detalle: f.detalle.trim(), defectuosa: f.defectuosa, registradoPor: quien })
        .subscribe({ next: ok, error: ko });
      return;
    }
    if (modo === 'MANTENIMIENTO' && !f.detalle.trim()) return void aviso('Describe el mantenimiento realizado.');
    this.guardandoServ.set(true);
    this.servicioSvc.create({ clienteId: c.id, tipo: modo, fecha: f.fecha, tecnico: f.tecnico.trim(), detalle: f.detalle.trim(),
      barrio: f.barrio.trim(), onuId: modo === 'INSTALACION' ? f.onuId : null, registradoPor: quien }).subscribe({
      next: () => this.descontarMateriales(c, modo, f.detalle.trim(), ok),
      error: ko
    });
  }

  private descontarMateriales(c: ClienteOnu, tipo: TipoServicio, detalle: string, fin: () => void): void {
    const lineas = this.misMateriales().filter(a => (this.usoMat[a.id] ?? 0) > 0);
    if (!lineas.length) return fin();
    let pendientes = lineas.length;
    const errores: string[] = [];
    for (const a of lineas) {
      this.matSvc.registrarUso(a.id, { cantidad: Number(this.usoMat[a.id]), tipo: tipo === 'INSTALACION' ? 'INSTALACION' : 'MANTENIMIENTO',
        clienteId: c.id!, detalle } as any).subscribe({
        next: () => { if (--pendientes === 0) this.terminarMateriales(errores, fin); },
        error: e => { errores.push(`${a.producto?.articulo ?? 'Material'}: ${mensajeError(e)}`); if (--pendientes === 0) this.terminarMateriales(errores, fin); }
      });
    }
  }

  private terminarMateriales(errores: string[], fin: () => void): void {
    if (errores.length) Swal.fire({ icon: 'warning', title: 'Actividad guardada, pero faltó descontar material', text: errores.join(' · ') });
    fin();
  }

  eliminarServicio(s: ServicioCliente): void {
    if (s.id == null) return;
    Swal.fire({
      title: s.tipo === 'INSTALACION' ? '¿Eliminar la instalación?' : s.tipo === 'CAMBIO_ONU' ? '¿Eliminar este cambio de ONU?' : '¿Eliminar este mantenimiento?',
      text: s.tipo === 'CAMBIO_ONU' ? 'Se borra solo el registro del historial del cliente; los movimientos de las ONUs se conservan.' : undefined,
      icon: 'warning', showCancelButton: true, confirmButtonColor: '#ef4444', confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar'
    }).then(r => {
      if (!r.isConfirmed) return;
      this.servicioSvc.delete(s.id!).subscribe({
        next: () => this.cargarHistorial(this.histCliente()!.id!),
        error: e => Swal.fire({ icon: 'error', title: 'No se pudo eliminar', text: mensajeError(e) })
      });
    });
  }


  clientes = signal<ClienteOnu[]>([]);
  tipos = signal<TipoClienteOnu[]>([]);
  busqueda = signal('');
  conContrato = computed(() => this.clientes().filter(c => c.numeroContrato !== null && c.numeroContrato !== undefined).length);
  porPagina = signal(10);
  pagina = signal(1);
  cargando = signal(false);
  guardando = signal(false);
  /** true tras el primer intento de guardar: activa los avisos de campo */
  intento = signal(false);

  formAbierto = signal(false);
  editandoId: number | null = null;
  form: ClienteOnu = this.vacio();
  tipoId: number | null = null;

  filtrados = computed(() => {
    const t = this.busqueda().toLowerCase().trim();
    return this.clientes().filter(c => !t || [c.id, c.nombre, c.ci, c.celular, c.direccion, c.numeroContrato, this.nombreTipo(c)]
      .some(v => String(v ?? '').toLowerCase().includes(t)));
  });
  visibles = computed(() => {
    const i = (this.pagina() - 1) * this.porPagina();
    return this.filtrados().slice(i, i + this.porPagina());
  });

  ngOnInit(): void {
    this.tiposSvc.getAll().subscribe({ next: t => this.tipos.set(t), error: () => {} });
    this.cargar();
  }

  contratoSugerido = computed(() =>
    this.clientes().reduce((m, c) => Math.max(m, Number(c.numeroContrato) || 0), 0) + 1);

  errores(): Record<string, string> {
    return this.validar();
  }

  private validar(): Record<string, string> {
    const e: Record<string, string> = {};
    const f = this.form;
    if (!f.nombre?.trim()) e['nombre'] = 'El nombre es obligatorio';
    else if (f.nombre.trim().length < 3) e['nombre'] = 'Mínimo 3 caracteres';
    if (f.celular && !/^\+?\d{6,15}$/.test(String(f.celular).replace(/[\s-]/g, ''))) e['celular'] = 'Celular inválido (6 a 15 dígitos)';
    if (f.ubicacion && !this.esUrl(f.ubicacion) && f.ubicacion.length < 5) e['ubicacion'] = 'Pega el enlace de Google Maps';
    const n = f.numeroContrato as unknown;
    if (n !== null && n !== '' && n !== undefined) {
      const num = Number(n);
      if (!Number.isInteger(num) || num <= 0) e['numeroContrato'] = 'Número de contrato inválido';
      else if (this.clientes().some(c => Number(c.numeroContrato) === num && c.id !== this.editandoId)) e['numeroContrato'] = 'Ese contrato ya pertenece a otro cliente';
    }
    return e;
  }

  tipoSeleccionado(): TipoClienteOnu | null {
    return this.tipos().find(t => t.id === this.tipoId) ?? null;
  }

  usarContratoSugerido(): void {
    this.form.numeroContrato = this.contratoSugerido();
  }

  private vacio(): ClienteOnu {
    return { nombre: '', ci: '', celular: '', direccion: '', ubicacion: '', fechaNacimiento: null, numeroContrato: null };
  }

  cargar(): void {
    this.cargando.set(true);
    this.svc.getAll().subscribe({
      next: d => { this.clientes.set(d); this.cargando.set(false); },
      error: () => { this.cargando.set(false); Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudieron cargar los clientes' }); }
    });
  }

  nombreTipo(c: ClienteOnu): string {
    return (c.tipoCliente as TipoClienteOnu | null | undefined)?.nombre ?? '';
  }
  colorTipo(c: ClienteOnu): string {
    return (c.tipoCliente as TipoClienteOnu | null | undefined)?.color ?? '#9ca3af';
  }

  buscar(t: string): void { this.busqueda.set(t); this.pagina.set(1); }

  nuevo(): void {
    this.editandoId = null;
    this.form = this.vacio();
    this.form.numeroContrato = this.contratoSugerido();
    this.tipoId = null;
    this.intento.set(false);
    this.formAbierto.set(true);
  }

  editar(c: ClienteOnu): void {
    this.editandoId = c.id ?? null;
    this.form = { ...c };
    this.tipoId = (c.tipoCliente as TipoClienteOnu | null | undefined)?.id ?? null;
    this.intento.set(false);
    this.formAbierto.set(true);
  }

  cerrar(): void { this.formAbierto.set(false); }

  guardar(): void {
    this.intento.set(true);
    const errores = this.validar();
    if (Object.keys(errores).length) {
      Swal.fire({ icon: 'warning', title: 'Revisa el formulario', text: Object.values(errores).join('. '), confirmButtonColor: '#1b6f6f' });
      return;
    }
    const contrato = this.form.numeroContrato as unknown;
    const body: ClienteOnu = {
      ...this.form,
      nombre: this.form.nombre.trim(),
      numeroContrato: contrato === null || contrato === '' || contrato === undefined ? null : Number(contrato),
      fechaNacimiento: this.form.fechaNacimiento || null,
      tipoCliente: this.tipoId ? { id: Number(this.tipoId) } : null
    };
    this.guardando.set(true);
    this.svc.existe((body.ci ?? '').toString().trim(), body.numeroContrato, this.editandoId ?? undefined).subscribe({
      next: r => {
        if (r?.duplicado) {
          this.guardando.set(false);
          Swal.fire({ icon: 'warning', title: 'Este cliente ya existe',
            text: [r.ci, r.contrato].filter(Boolean).join('. ') || 'Ya hay un cliente con ese CI o número de contrato.',
            confirmButtonColor: '#1b6f6f' });
        } else this.enviarCliente(body);
      },
      error: () => this.enviarCliente(body)   // si falla la consulta, el servidor igual valida
    });
  }

  private enviarCliente(body: ClienteOnu): void {
    const peticion = this.editandoId ? this.svc.update(this.editandoId, body) : this.svc.create(body);
    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.cerrar();
        Swal.fire({ icon: 'success', title: 'Guardado', timer: 1500, showConfirmButton: false });
        this.cargar();
      },
      error: err => {
        this.guardando.set(false);
        Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: mensajeError(err) });
      }
    });
  }

  eliminar(c: ClienteOnu): void {
    Swal.fire({
      icon: 'warning', title: '¿Eliminar cliente?', text: c.nombre,
      showCancelButton: true, confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc2626'
    }).then(r => {
      if (!r.isConfirmed || !c.id) return;
      this.svc.delete(c.id).subscribe({
        next: () => this.cargar(),
        error: err => Swal.fire({ icon: 'error', title: 'No se pudo eliminar', text: mensajeError(err) })
      });
    });
  }

  fechaCorta(f?: string | null): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f ?? '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
  }

  esUrl(u?: string): boolean { return /^https?:\/\//i.test(u ?? ''); }
}

import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { AuthService } from '../../../core/services/auth.service';
import { UserService } from '../../users/services/user.service';
import { ProductService } from '../services/product.service';
import { OnuOperacionesService, cargoDe, mensajeError, nombreUsuario } from '../../onus/services/onu-operaciones.service';
import { OnuService } from '../../onus/services/onu.service';
import { Onu } from '../../../models/onu.model';
import { AsignacionMaterial, DevolucionMaterial, MaterialTecnicoService, UsoMaterial } from '../services/material-tecnico.service';
import { BuscarClienteComponent } from '../../../shared/components/buscar-cliente.component';
import { ClienteOnu } from '../../onus/services/cliente-onu.service';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { PaginarPipe } from '../../../shared/pipes/paginar.pipe';
import { imprimirRecibo, usuarioEmisor } from '../../../shared/documento/recibo.util';

declare const BarcodeDetector: any;

import { MENSAJE_OFFLINE, esRespuestaOffline } from '../../../core/services/offline-queue.service';

@Component({
  selector: 'app-material-tecnico',
  standalone: true,
  imports: [FormsModule, DatePipe, BuscarClienteComponent, PageSizeComponent, PagerComponent, PaginarPipe],
  templateUrl: '../material-tecnico/material-tecnico.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', '../material-tecnico/material-tecnico.component.css', '../../../shared/components/formato-usuarios.css']
})
export class MaterialTecnicoComponent implements OnInit, OnDestroy {
  private svc = inject(MaterialTecnicoService);
  private auth = inject(AuthService);
  private onuSvc = inject(OnuService);
  private onuOps = inject(OnuOperacionesService);
  private userSvc = inject(UserService);
  private productSvc = inject(ProductService);

  /** El técnico solo ve y gestiona lo que tiene a su nombre. */
  readonly esTecnico = this.auth.rol() === 'TECNICO';

  asignaciones = signal<AsignacionMaterial[]>([]);
  tecnicos = signal<{ id: number; nombre: string }[]>([]);
  materiales = signal<any[]>([]);

  // ---- ONU's que se entregan junto con el material ----
  onusTodas = signal<Onu[]>([]);
  onusElegidas = signal<Onu[]>([]);
  codigoOnu = signal('');
  busquedaOnu = signal('');
  /** Cambia cada vez que se escribe en la MAC, para filtrar la lista en vivo. */
  macTick = signal(0);
  selectorOnuAbierto = signal(false);
  /** ONU's disponibles que aún no se eligieron. */
  onusDisponibles = computed(() => {
    const elegidas = new Set(this.onusElegidas().map(o => o.id));
    const t = this.busquedaOnu().toLowerCase().trim();
    this.macTick();
    const macParcial = this.macParts.join('').toLowerCase();
    return this.onusTodas()
      .filter(o => o.estado === 'Disponible' && !elegidas.has(o.id))
      .filter(o => !macParcial || String(o.mac ?? '').toLowerCase().replace(/[^0-9a-z]/g, '').includes(macParcial))
      .filter(o => !t || [o.id, o.marca, o.modelo, o.serial, o.mac, o.codigoQR]
        .some(v => String(v ?? '').toLowerCase().includes(t) || String(v ?? '').toLowerCase().replace(/[^0-9a-z]/g, '').includes(t.replace(/[^0-9a-z]/g, ''))));
  });
  cargando = signal(false);
  guardando = signal(false);
  formAbierto = signal(false);

  busqueda = signal('');
  filtroEstado = signal('');
  filtroTecnico = signal<number | ''>('');
  pagina = signal(1);
  tamano = signal(10);
  detalleAbierto = signal<any | null>(null);

  form = { tecnicoId: 0 };

  /** Carrito de materiales de la entrega actual. */
  lineas = signal<{ productoId: number; cantidad: number }[]>([]);
  nuevoMaterial = { productoId: 0, cantidad: 1 };
  busquedaMat = signal('');
  codigoEscaneado = signal('');

  /** Material elegido en la lista (método, no computed: `nuevoMaterial` no es un signal). */
  materialElegido(): any | null {
    return this.materiales().find(m => m.idProducto === Number(this.nuevoMaterial.productoId)) ?? null;
  }

  /** Materiales aún no agregados al carrito (y filtrados por la búsqueda). */
  disponibles = computed(() => {
    const usados = new Set(this.lineas().map(l => l.productoId));
    const t = this.busquedaMat().toLowerCase().trim();
    return this.materiales().filter(m => !usados.has(m.idProducto) && (!t || String(m.articulo).toLowerCase().includes(t)));
  });

  /** Todos los materiales con stock (filtrados por la búsqueda) para la lista de la izquierda. */
  listaMateriales = computed(() => {
    const t = this.busquedaMat().toLowerCase().trim();
    return this.materiales().filter(m => !t || `${m.articulo} ${m.descripcion ?? ''}`.toLowerCase().includes(t));
  });
  cantidadEnCarrito(id: number): number { return this.lineas().find(l => l.productoId === id)?.cantidad ?? 0; }
  /** Un clic = una unidad más del material (sin pasar del stock). */
  clicMaterial(m: any): void {
    const stock = m.unidad ?? 0;
    const actual = this.cantidadEnCarrito(m.idProducto);
    if (actual + 1 > stock) { Swal.fire({ icon: 'warning', title: 'Stock insuficiente', text: `Solo hay ${stock} de ${m.articulo}.`, timer: 1800, showConfirmButton: false }); return; }
    if (actual) this.cambiarCantidad(m.idProducto, actual + 1);
    else this.lineas.update(l => [...l, { productoId: m.idProducto, cantidad: 1 }]);
  }

  /** Lo que se muestra bajo el buscador: como máximo 5 materiales. */
  sugeridos = computed(() => this.disponibles().slice(0, 5));

  elegirMaterial(m: any): void {
    this.nuevoMaterial = { productoId: m.idProducto, cantidad: 1 };
  }

  lineasDetalle = computed(() => this.lineas().map(l => {
    const m = this.materiales().find(x => x.idProducto === l.productoId);
    return { ...l, articulo: m?.articulo ?? '—', foto: m?.foto as string | undefined, stock: (m?.unidad ?? 0) as number };
  }));
  totalUnidades = computed(() => this.lineas().reduce((s, l) => s + (Number(l.cantidad) || 0), 0));

  filtradas = computed(() => {
    const t = this.busqueda().toLowerCase().trim();
    const est = this.filtroEstado();
    const tec = this.filtroTecnico();
    return this.asignaciones().filter(a =>
      (!est || a.estado === est) &&
      (!tec || a.tecnicoId === Number(tec)) &&
      (!t || `${a.tecnicoNombre} ${a.producto?.articulo ?? ''} ${a.destino ?? ''}`.toLowerCase().includes(t)));
  });

  /** Una sola fila por entrega: mismo técnico, quien entrega y minuto de registro. */
  totalEnPoder = computed(() => this.asignaciones().reduce((n, a) => n + (a.pendiente || 0), 0));
  sinConfirmar = computed(() => this.asignaciones().filter(a => !a.fechaConfirmacion && (a.pendiente || 0) > 0).length);

  grupos = computed(() => {
    const mapa = new Map<string, { clave: string; items: AsignacionMaterial[] }>();
    for (const a of this.filtradas()) {
      const clave = `${a.tecnicoId}|${a.asignadoPor ?? ''}|${(a.fecha ?? '').slice(0, 16)}`;
      const g = mapa.get(clave) ?? { clave, items: [] };
      g.items.push(a);
      mapa.set(clave, g);
    }
    return Array.from(mapa.values());
  });

  /** Una sola fila por técnico con todo lo que tiene a su cargo. */
  filas = computed(() => {
    const mapa = new Map<number, { tecnicoId: number; tecnicoNombre: string; items: AsignacionMaterial[] }>();
    for (const a of this.filtradas()) {
      const f = mapa.get(a.tecnicoId) ?? { tecnicoId: a.tecnicoId, tecnicoNombre: a.tecnicoNombre, items: [] };
      f.items.push(a);
      mapa.set(a.tecnicoId, f);
    }
    return Array.from(mapa.values()).map(f => {
      const items = [...f.items].sort((x, y) => (y.fecha ?? '').localeCompare(x.fecha ?? ''));
      const sum = (k: (a: AsignacionMaterial) => number) => items.reduce((n, a) => n + (k(a) || 0), 0);
      const sinConfirmar = items.filter(a => !a.fechaConfirmacion && (a.pendiente || 0) > 0).length;
      const enPoder = sum(a => Math.max(a.pendiente ?? 0, 0));
      return {
        ...f, items,
        ultima: items[0]?.fecha, asignadoPor: items[0]?.asignadoPor,
        entregado: sum(a => a.cantidad), usado: sum(a => a.cantidadUsada), devuelto: sum(a => a.cantidadDevuelta),
        porValidar: sum(a => a.cantidadPorValidar ?? 0), enPoder, sinConfirmar,
        materiales: new Set(items.map(a => a.producto?.idProducto)).size,
        conSaldo: items.filter(a => (a.pendiente || 0) > 0),
        onus: this.onusDe(f.tecnicoNombre)
      };
    }).sort((a, b) => a.tecnicoNombre.localeCompare(b.tecnicoNombre, 'es'));
  });

  resumen = computed(() => {
    const l = this.asignaciones();
    return {
      entregas: l.length,
      enManos: l.reduce((s, a) => s + Math.max(a.pendiente ?? 0, 0), 0),
      usado: l.reduce((s, a) => s + (a.cantidadUsada ?? 0), 0),
      devuelto: l.reduce((s, a) => s + (a.cantidadDevuelta ?? 0), 0)
    };
  });

  private get miId(): number | undefined {
    const u: any = this.auth.getCurrentUser();
    return u?.idUser ?? u?.idUsuario ?? u?.userId ?? u?.id;
  }

  ngOnInit(): void {
    this.cargar();
    this.cargarDevoluciones();
    if (!this.esTecnico) this.cargarCatalogos();
  }

  cargar(): void {
    this.cargando.set(true);
    this.svc.getAll(this.esTecnico ? this.miId : undefined).subscribe({
      next: d => { this.asignaciones.set(d); this.cargando.set(false); this.cargarOnusTecnicos(); },
      error: e => {
        this.cargando.set(false);
        Swal.fire({ icon: 'error', title: 'Error', text: mensajeError(e, 'No se pudieron cargar las asignaciones') });
      }
    });
  }

  private cargarOnusTecnicos(): void {
    this.onuSvc.getAll().subscribe({ next: o => this.onusTodas.set(o), error: () => {} });
  }

  /** ONU's que el técnico tiene a su cargo (asignadas o recogidas por él). */
  onusDe(nombre: string): Onu[] {
    const n = (nombre ?? '').trim().toLowerCase();
    return this.onusTodas().filter(o => (o.tipoPortador ?? '').toLowerCase().startsWith('técnico')
      && (o.portador ?? '').trim().toLowerCase() === n);
  }

  /** Los productos de categoría ONU no son material: las ONU's se entregan por su MAC. */
  private esCategoriaOnu(p: any): boolean {
    const c = p?.categoria;
    const nombre = typeof c === 'string' ? c : (c?.nombre ?? c?.name ?? '');
    return /\bonus?\b/i.test(String(nombre).replace(/['’]/g, ''));
  }

  private cargarCatalogos(): void {
    this.userSvc.getAll().subscribe({
      next: (us: any[]) => this.tecnicos.set(
        us.filter(u => cargoDe(u) === 'Técnico')
          .map(u => ({ id: (u.idUser ?? u.idUsuario ?? u.id) as number, nombre: nombreUsuario(u) }))
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))),
      error: () => {}
    });
    this.onuSvc.getAll().subscribe({ next: o => this.onusTodas.set(o), error: () => {} });
    this.productSvc.getAll().subscribe({
      next: ps => this.materiales.set(ps.filter(p => (p.unidad ?? 0) > 0 && !this.esCategoriaOnu(p)).sort((a, b) => String(a.articulo).localeCompare(String(b.articulo), 'es'))),
      error: () => {}
    });
  }

  nueva(): void {
    this.form = { tecnicoId: 0 };
    this.lineas.set([]);
    this.nuevoMaterial = { productoId: 0, cantidad: 1 };
    this.busquedaMat.set('');
    this.onusElegidas.set([]);
    this.macParts = ['', '', '', '', '', ''];
    this.onuSvc.getAll().subscribe({ next: o => this.onusTodas.set(o), error: () => {} });
    this.formAbierto.set(true);
  }

  cancelar(): void { this.formAbierto.set(false); }

  agregarLinea(): void {
    const m = this.materialElegido();
    const cant = Number(this.nuevoMaterial.cantidad);
    if (!m) { Swal.fire({ icon: 'warning', title: 'Falta el material', text: 'Elige un material para agregarlo.' }); return; }
    if (!cant || cant <= 0) { Swal.fire({ icon: 'warning', title: 'Cantidad inválida', text: 'Debe ser mayor a 0.' }); return; }
    if (cant > (m.unidad ?? 0)) { Swal.fire({ icon: 'warning', title: 'Stock insuficiente', text: `Solo hay ${m.unidad} de ${m.articulo}.` }); return; }
    this.lineas.update(l => [...l, { productoId: m.idProducto, cantidad: cant }]);
    this.nuevoMaterial = { productoId: 0, cantidad: 1 };
    this.busquedaMat.set('');
  }

  quitarLinea(productoId: number): void {
    this.lineas.update(l => l.filter(x => x.productoId !== productoId));
  }

  cambiarCantidad(productoId: number, valor: number): void {
    this.lineas.update(l => l.map(x => x.productoId === productoId ? { ...x, cantidad: valor } : x));
  }

  asignar(): void {
    const tec = this.tecnicos().find(t => t.id === Number(this.form.tecnicoId));
    if (!tec) { Swal.fire({ icon: 'warning', title: 'Falta el técnico', text: 'Elige a quién se le entrega el material.' }); return; }

    // Si dejó un material elegido sin pulsar "Agregar", lo incluimos.
    if (this.nuevoMaterial.productoId) this.agregarLinea();
    const detalle = this.lineasDetalle();
    if (!detalle.length && !this.onusElegidas().length) { Swal.fire({ icon: 'warning', title: 'Entrega vacía', text: 'Agrega al menos un material o una ONU.' }); return; }
    const mala = detalle.find(l => !l.cantidad || l.cantidad <= 0 || l.cantidad > l.stock);
    if (mala) { Swal.fire({ icon: 'warning', title: 'Revisa las cantidades', text: `${mala.articulo}: ingresa entre 1 y ${mala.stock}.` }); return; }

    this.confirmarEntrega(tec, detalle).then(ok => { if (ok) this.enviarEntrega(tec, detalle); });
  }

  /** Ventana emergente de confirmación: qué se entrega, a quién y cuánto queda en el almacén principal. */
  private async confirmarEntrega(tec: { id: number; nombre: string }, detalle: { articulo: string; cantidad: number; stock: number }[]): Promise<boolean> {
    const filas = detalle.map(l => `<tr><td style="text-align:left;padding:4px 8px">${l.articulo}</td>
      <td style="padding:4px 8px"><b>${l.cantidad}</b></td><td style="padding:4px 8px">${l.stock}</td>
      <td style="padding:4px 8px;color:${l.stock - l.cantidad <= 0 ? '#dc2626' : '#166534'}"><b>${l.stock - Number(l.cantidad)}</b></td></tr>`).join('');
    const onus = this.onusElegidas().length;
    const r = await Swal.fire({
      icon: 'question', title: 'Confirmar entrega de material', width: 640,
      html: `<p style="margin:0 0 8px">Técnico: <b>${tec.nombre}</b></p>
        <table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="background:#f3f4f6">
        <th style="text-align:left;padding:4px 8px">Material</th><th>Entrega</th><th>Almacén principal</th><th>Quedará</th></tr></thead><tbody>${filas}</tbody></table>
        ${onus ? `<p style="margin:8px 0 0">+ ${onus} ONU(s)</p>` : ''}
        <p style="margin:10px 0 0;color:#6b7280;font-size:13px">La cantidad se descuenta automáticamente del stock del almacén principal y queda registrada a nombre del técnico.</p>`,
      showCancelButton: true, confirmButtonText: 'Sí, entregar', cancelButtonText: 'Revisar', confirmButtonColor: '#1b6f6f'
    });
    return r.isConfirmed;
  }

  private enviarEntrega(tec: { id: number; nombre: string }, detalle: { productoId: number; articulo: string; cantidad: number; stock: number }[]): void {
    const yo: any = this.auth.getCurrentUser();
    const base = { tecnicoId: tec.id, tecnicoNombre: tec.nombre, asignadoPor: nombreUsuario(yo), cargoAsignador: cargoDe(yo) };
    this.guardando.set(true);

    // Una asignación por material; se envían en paralelo y se informa cuáles fallaron.
    const onus = this.onusElegidas();
    const pedidoOnus$ = onus.length
      ? this.onuOps.asignar({
        tipoDestino: 'USUARIO', usuario: tec.nombre, cargo: 'Técnico',
        items: onus.map(o => ({ onuId: o.id!, observaciones: '' }))
      }).pipe(map(r => ({ ok: true, error: '', offline: esRespuestaOffline(r) })), catchError(e => of({ ok: false, error: mensajeError(e), offline: false })))
      : of({ ok: true, error: '', offline: false });

    forkJoin([
      detalle.length ? forkJoin(detalle.map(l =>
        this.svc.asignar({ ...base, productoId: l.productoId, cantidad: Number(l.cantidad) }).pipe(
          map(r => ({ ok: true, articulo: l.articulo, error: '', offline: esRespuestaOffline(r) })),
          catchError(e => of({ ok: false, articulo: l.articulo, error: mensajeError(e), offline: false }))
        )
      )) : of([] as { ok: boolean; articulo: string; error: string; offline: boolean }[]),
      pedidoOnus$
    ]).subscribe(([res, resOnu]) => {
      this.guardando.set(false);
      const fallos = res.filter(r => !r.ok);
      const ok = res.length - fallos.length;
      if (!resOnu.ok) {
        Swal.fire({ icon: 'error', title: 'No se entregaron las ONU\'s', text: resOnu.error });
      } else if (onus.length) {
        this.onusElegidas.set([]);
      }
      const sinConexion = resOnu.offline || res.some(r => r.offline);
      if (!fallos.length && resOnu.ok && sinConexion) {
        this.formAbierto.set(false);
        this.lineas.set([]);
        Swal.fire({ icon: 'info', title: 'Guardada sin conexión', text: MENSAJE_OFFLINE, confirmButtonColor: '#1b6f6f' });
      } else if (!fallos.length && resOnu.ok) {
        this.formAbierto.set(false);
        Swal.fire({ icon: 'success', title: 'Entrega registrada', text: `${ok} material(es)` + (onus.length ? ` y ${onus.length} ONU(s)` : '') + ` para ${tec.nombre}`, timer: 2000, showConfirmButton: false });
      } else if (fallos.length) {
        // Se conservan en el carrito solo los que fallaron para reintentar.
        const fallaron = new Set(detalle.filter(l => fallos.some(f => f.articulo === l.articulo)).map(l => l.productoId));
        this.lineas.update(l => l.filter(x => fallaron.has(x.productoId)));
        Swal.fire({
          icon: ok ? 'warning' : 'error',
          title: ok ? `Entregados ${ok}, fallaron ${fallos.length}` : 'No se pudo entregar',
          html: fallos.map(f => `<div style="text-align:left"><b>${f.articulo}:</b> ${f.error}</div>`).join('')
        });
      }
      this.cargar();
      this.cargarCatalogos();
    });
  }

  /** El técnico confirma que recibió físicamente el material. */
  async confirmar(a: AsignacionMaterial): Promise<void> {
    const r = await Swal.fire({
      title: 'Confirmar recepción',
      text: `¿Recibiste ${a.cantidad} × ${a.producto?.articulo ?? 'material'}?`,
      icon: 'question', showCancelButton: true, confirmButtonColor: '#1b6f6f',
      confirmButtonText: 'Sí, lo recibí', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    this.svc.confirmar(a.id, nombreUsuario(this.auth.getCurrentUser() as any)).subscribe({
      next: () => this.cargar(),
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo confirmar', text: mensajeError(e) })
    });
  }

  /** El técnico confirma de una vez todo lo que recibió y aún no confirmó. */
  async confirmarFila(fila: { items: AsignacionMaterial[] }): Promise<void> {
    const pend = fila.items.filter(a => !a.fechaConfirmacion && (a.pendiente || 0) > 0);
    if (!pend.length) return;
    const r = await Swal.fire({
      title: 'Confirmar recepción', icon: 'question', showCancelButton: true, confirmButtonColor: '#1b6f6f',
      html: `¿Recibiste este material?<br><br>` + pend.map(a => `${a.cantidad} × ${a.producto?.articulo ?? 'material'}`).join('<br>'),
      confirmButtonText: 'Sí, lo recibí', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    const yo = nombreUsuario(this.auth.getCurrentUser() as any);
    forkJoin(pend.map(a => this.svc.confirmar(a.id, yo).pipe(catchError(() => of(null))))).subscribe(() => this.cargar());
  }

  /** Escáner (lector USB o teclado): al pulsar Enter busca el producto por su código de barras. */
  escanear(): void {
    const codigo = this.codigoEscaneado().trim();
    if (!codigo) return;
    this.codigoEscaneado.set('');
    const m = this.materiales().find(x => String(x.codigoBarras ?? '').trim() === codigo);
    if (!m) { Swal.fire({ icon: 'warning', title: 'Código no encontrado', text: `Ningún material con stock tiene el código ${codigo}.`, timer: 2200, showConfirmButton: false }); return; }
    const actual = this.lineas().find(l => l.productoId === m.idProducto);
    if (actual) {
      if (actual.cantidad + 1 > (m.unidad ?? 0)) { Swal.fire({ icon: 'warning', title: 'Stock insuficiente', text: `Solo hay ${m.unidad} de ${m.articulo}.` }); return; }
      this.cambiarCantidad(m.idProducto, actual.cantidad + 1);
    } else {
      this.lineas.update(l => [...l, { productoId: m.idProducto, cantidad: 1 }]);
    }
  }

  // ---- MAC en 6 bloques (XX:XX:XX:XX:XX:XX) ----
  readonly macIdx = [0, 1, 2, 3, 4, 5];
  macParts: string[] = ['', '', '', '', '', ''];
  scannerAbierto = signal(false);
  @ViewChild('videoEl') videoEl?: ElementRef<HTMLVideoElement>;
  private stream: MediaStream | null = null;
  private scanInterval: any = null;

  macValor(i: number): string { return this.macParts[i]; }

  alEscribirMac(ev: Event, i: number): void {
    const input = ev.target as HTMLInputElement;
    const limpio = (input.value ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (limpio.length > 2) { this.ponerMac(limpio); return; }   // pegaron la MAC completa
    this.macParts[i] = limpio;
    input.value = limpio;
    this.macTick.update(n => n + 1);
    if (limpio.length === 2 && i < 5) {
      (document.querySelectorAll('.mt-mac-part')[i + 1] as HTMLInputElement | undefined)?.focus();
    }
    this.buscarSiCompleta();
  }

  alPegarMac(ev: ClipboardEvent): void {
    const texto = ev.clipboardData?.getData('text') ?? '';
    const limpio = texto.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (limpio.length >= 12) { ev.preventDefault(); this.ponerMac(limpio); }
  }

  private ponerMac(valor: string): void {
    const limpio = (valor ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    for (let i = 0; i < 6; i++) this.macParts[i] = limpio.substring(i * 2, i * 2 + 2);
    this.macTick.update(n => n + 1);
    this.buscarSiCompleta();
  }

  private buscarSiCompleta(): void {
    if (this.macParts.some(p => p.length !== 2)) return;
    const mac = this.macParts.join('');
    this.macParts = ['', '', '', '', '', ''];
    this.macTick.update(n => n + 1);
    this.agregarOnuPorCodigo(mac);
  }

  /** Busca por MAC (sin importar los separadores), serial, QR o código interno. */
  private agregarOnuPorCodigo(codigo: string, reintento = false): void {
    const norm = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    const c = norm(codigo);
    const o = this.onusTodas().find(x => [x.mac, x.serial, x.codigoQR, x.id].some(v => norm(v) === c));
    if (!o) {
      if (!reintento) {
        // Puede ser una ONU recién registrada: se recarga la lista y se vuelve a buscar.
        this.onuSvc.getAll().subscribe({
          next: l => { this.onusTodas.set(l); this.agregarOnuPorCodigo(codigo, true); },
          error: () => this.agregarOnuPorCodigo(codigo, true)
        });
        return;
      }
      Swal.fire({ icon: 'warning', title: 'ONU no encontrada', text: `No hay ninguna ONU registrada con el código ${codigo}. Revisa la MAC o elige de la lista de disponibles.` });
      return;
    }
    if (o.estado !== 'Disponible') { Swal.fire({ icon: 'warning', title: 'ONU no disponible', text: `Esa ONU está en estado «${o.estado}»${o.almacen ? ' (' + o.almacen + ')' : ''}.` }); return; }
    if (this.onusElegidas().some(x => x.id === o.id)) { Swal.fire({ icon: 'info', title: 'Ya agregada', timer: 1500, showConfirmButton: false }); return; }
    this.onusElegidas.update(l => [...l, o]);
  }

  // ---- Cámara ----
  async abrirCamara(): Promise<void> {
    this.scannerAbierto.set(true);
    setTimeout(() => this.iniciarCamara(), 150);
  }

  private async iniciarCamara(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const video = this.videoEl?.nativeElement;
      if (!video) return;
      video.srcObject = this.stream;
      await video.play();
      if (typeof BarcodeDetector === 'undefined') {
        Swal.fire({ icon: 'warning', title: 'Escáner no disponible', text: 'Usa Chrome o Edge, o escribe la MAC.' });
        this.cerrarCamara(); return;
      }
      const detector = new BarcodeDetector({ formats: ['code_128', 'code_39', 'qr_code', 'ean_13', 'data_matrix'] });
      this.scanInterval = setInterval(async () => {
        if (video.readyState < 2) return;
        try {
          const r = await detector.detect(video);
          if (r.length) {
            if (navigator.vibrate) navigator.vibrate(150);
            const valor = String(r[0].rawValue);
            this.cerrarCamara();
            this.agregarOnuPorCodigo(valor);
          }
        } catch {}
      }, 300);
    } catch {
      Swal.fire({ icon: 'error', title: 'Sin acceso a la cámara', text: 'Permite el acceso a la cámara en tu navegador.' });
      this.cerrarCamara();
    }
  }

  cerrarCamara(): void {
    if (this.scanInterval) { clearInterval(this.scanInterval); this.scanInterval = null; }
    if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
    this.scannerAbierto.set(false);
  }

  ngOnDestroy(): void { this.cerrarCamara(); }

  abrirSelectorOnu(): void { this.macParts = ['', '', '', '', '', '']; this.busquedaOnu.set(''); this.selectorOnuAbierto.set(true); }
  cerrarSelectorOnu(): void { this.selectorOnuAbierto.set(false); }
  agregarOnu(o: Onu): void { this.onusElegidas.update(l => [...l, o]); }
  quitarOnu(o: Onu): void { this.onusElegidas.update(l => l.filter(x => x.id !== o.id)); }

  // ---- Registrar uso (instalación / mantenimiento) ----
  usoAbierto = signal<AsignacionMaterial | null>(null);
  usoForm = { tipo: '' as '' | 'INSTALACION' | 'MANTENIMIENTO' | 'OTROS', cantidad: 1, detalle: '', zona: '' };
  usoCliente = signal<ClienteOnu | null>(null);
  ahora = signal(new Date());

  /** Materiales del técnico: cada uno con la cantidad usada en este trabajo (0 = no se usó). */
  usoLineas = signal<{ a: AsignacionMaterial; cantidad: number }[]>([]);

  /** Abre "Registrar uso" con TODOS los materiales que el técnico tiene a su cargo. */
  abrirUso(fila: { conSaldo: AsignacionMaterial[] }): void {
    if (!fila.conSaldo.length) { Swal.fire({ icon: 'info', title: 'Sin material', text: 'El técnico no tiene material a su cargo.' }); return; }
    this.usoForm = { tipo: '', cantidad: 1, detalle: '', zona: '' };
    this.usoCliente.set(null);
    this.ahora.set(new Date());
    this.usoLineas.set(fila.conSaldo.map(a => ({ a, cantidad: 0 })));
    this.usoAbierto.set(fila.conSaldo[0]);
  }
  cantidadUso(id: number, v: any): void {
    this.usoLineas.update(l => l.map(x => x.a.id === id ? { ...x, cantidad: Math.max(0, Math.floor(Number(v) || 0)) } : x));
  }
  totalUso = computed(() => this.usoLineas().reduce((n, x) => n + (x.cantidad || 0), 0));
  cerrarUso(): void { this.usoAbierto.set(null); this.usoLineas.set([]); }

  guardarUso(): void {
    const f = this.usoForm, c = this.usoCliente();
    const lineas = this.usoLineas().filter(x => x.cantidad > 0);
    if (!f.tipo) { Swal.fire({ icon: 'warning', title: 'Falta el tipo', text: 'Indica si es una instalación o un mantenimiento.' }); return; }
    const otros = f.tipo === 'OTROS', zona = f.zona.trim();
    if (otros && !zona) { Swal.fire({ icon: 'warning', title: 'Falta la zona', text: 'Escribe la zona donde se usó el material (ej. Quillacollo).' }); return; }
    if (!otros && !c?.id) { Swal.fire({ icon: 'warning', title: 'Falta el cliente', text: 'Busca y elige el cliente al que se destinó el material.' }); return; }
    if (!lineas.length) { Swal.fire({ icon: 'warning', title: 'Sin materiales', text: 'Indica la cantidad usada de al menos un material.' }); return; }
    const mala = lineas.find(x => x.cantidad > x.a.pendiente);
    if (mala) { Swal.fire({ icon: 'warning', title: 'Cantidad inválida', text: `${mala.a.producto?.articulo}: máximo ${mala.a.pendiente}.` }); return; }
    this.guardando.set(true);
    forkJoin(lineas.map(x => this.svc.registrarUso(x.a.id, { cantidad: x.cantidad, tipo: f.tipo as any, ...(otros ? { zona } : { clienteId: c!.id as number }), detalle: f.detalle.trim() })
      .pipe(map(() => ({ ok: true, txt: `${x.cantidad} × ${x.a.producto?.articulo}` })),
        catchError(e => of({ ok: false, txt: `${x.a.producto?.articulo}: ${mensajeError(e)}` }))))).subscribe(res => {
      this.guardando.set(false);
      const bien = res.filter(r => r.ok), mal = res.filter(r => !r.ok);
      this.cerrarUso(); this.cargar();
      if (mal.length) Swal.fire({ icon: bien.length ? 'warning' : 'error', title: bien.length ? 'Registrado con errores' : 'No se pudo registrar', html: (bien.length ? `<b>Registrado:</b><br>${bien.map(r => r.txt).join('<br>')}<br><br>` : '') + `<b>Con error:</b><br>${mal.map(r => r.txt).join('<br>')}` });
      else Swal.fire({ icon: 'success', title: 'Uso registrado', html: `${f.tipo === 'INSTALACION' ? 'Instalación' : otros ? 'Otros' : 'Mantenimiento'} · ${otros ? 'Zona ' + zona : c!.nombre}<br>${bien.map(r => r.txt).join('<br>')}`, timer: 2800, showConfirmButton: false });
    });
  }

  // ---- Devolver (queda pendiente hasta que el encargado la valide) ----
  async devolver(fila: { tecnicoNombre: string; conSaldo: AsignacionMaterial[] }): Promise<void> {
    if (!fila.conSaldo.length) { Swal.fire({ icon: 'info', title: 'Sin material', text: 'El técnico no tiene material a su cargo.' }); return; }
    const yo = nombreUsuario(this.auth.getCurrentUser() as any);
    const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
    const filas = fila.conSaldo.map(x => `<tr>
        <td style="text-align:left;padding:6px 8px">${esc(x.producto?.articulo ?? '')}</td>
        <td style="text-align:center;padding:6px 8px"><b>${x.pendiente}</b></td>
        <td style="padding:6px 8px"><input type="number" min="0" max="${x.pendiente}" value="0" data-dev="${x.id}" style="width:80px;padding:6px;border:1px solid #d1d5db;border-radius:8px;text-align:center"></td></tr>`).join('');
    const r = await Swal.fire({
      title: 'Devolver material al almacén', width: 640,
      html: `<p style="margin:0 0 10px;color:#6b7280">Material a cargo de <b>${esc(fila.tecnicoNombre)}</b>. Escribe la cantidad de cada material que devuelves (0 = no devuelve).</p>
             <div style="max-height:320px;overflow:auto;border:1px solid #e5e7eb;border-radius:10px">
               <table style="width:100%;border-collapse:collapse;font-size:14px">
                 <thead><tr style="background:#f0f7f7;color:#0f4f4f"><th style="text-align:left;padding:8px">Material</th><th style="padding:8px">En su poder</th><th style="padding:8px">Devuelve</th></tr></thead>
                 <tbody>${filas}</tbody></table></div>
             <input id="sw-det" type="text" class="swal2-input" placeholder="Motivo (opcional)">
             <p style="margin:10px 0 0;font-size:13px;color:#92400e">El stock <b>no aumenta</b> hasta que el encargado o administrador confirme que recibió el material físicamente.</p>`,
      showCancelButton: true, confirmButtonText: 'Solicitar devolución', cancelButtonText: 'Cancelar', confirmButtonColor: '#1b6f6f',
      preConfirm: () => {
        const lineas: { id: number; cant: number }[] = [];
        for (const x of fila.conSaldo) {
          const inp = document.querySelector(`input[data-dev="${x.id}"]`) as HTMLInputElement | null;
          const cant = Math.floor(Number(inp?.value) || 0);
          if (cant < 0 || cant > x.pendiente) { Swal.showValidationMessage(`${x.producto?.articulo}: ingresa entre 0 y ${x.pendiente}`); return false; }
          if (cant > 0) lineas.push({ id: x.id, cant });
        }
        if (!lineas.length) { Swal.showValidationMessage('Indica la cantidad de al menos un material'); return false; }
        return { lineas, det: (document.getElementById('sw-det') as HTMLInputElement).value.trim() };
      }
    });
    if (!r.isConfirmed || !r.value) return;
    const { lineas, det } = r.value as { lineas: { id: number; cant: number }[]; det: string };
    forkJoin(lineas.map(l => this.svc.devolver(l.id, l.cant, det, yo).pipe(
      map(() => ({ ok: true, txt: '' })), catchError(e => of({ ok: false, txt: mensajeError(e) }))))).subscribe(res => {
      this.cargar(); this.cargarDevoluciones();
      const mal = res.filter(x => !x.ok);
      if (mal.length) Swal.fire({ icon: 'warning', title: 'Devolución con errores', text: `${res.length - mal.length} de ${res.length} registradas. ${mal[0].txt}` });
      else Swal.fire({ icon: 'info', title: 'Devolución pendiente de validar', text: 'Queda registrada a tu nombre. El stock se actualiza cuando el almacén confirme la recepción.', timer: 2800, showConfirmButton: false });
    });
  }

  // ---- Devoluciones por validar (encargado / admin) ----
  devolucionesAbierto = signal(false);
  devoluciones = signal<DevolucionMaterial[]>([]);
  filtroDev = signal<'PENDIENTE' | ''>('PENDIENTE');
  pendientesDev = computed(() => this.devoluciones().filter(d => d.estado === 'PENDIENTE').length);
  devolucionesVista = computed(() => this.devoluciones().filter(d => !this.filtroDev() || d.estado === this.filtroDev()));

  cargarDevoluciones(): void {
    this.svc.devoluciones(undefined, this.esTecnico ? this.miId : undefined).subscribe({ next: d => this.devoluciones.set(d), error: () => {} });
  }
  abrirDevoluciones(): void { this.cargarDevoluciones(); this.devolucionesAbierto.set(true); }

  async validarDev(d: DevolucionMaterial): Promise<void> {
    const r = await Swal.fire({
      icon: 'question', title: 'Confirmar recepción física',
      html: `¿Recibiste <b>${d.cantidad} × ${d.producto}</b> devueltos por <b>${d.devueltoPor || d.tecnicoNombre}</b>?<br><small>Al confirmar, el stock del almacén principal aumenta.</small>`,
      showCancelButton: true, confirmButtonText: 'Sí, lo recibí', cancelButtonText: 'Cancelar', confirmButtonColor: '#1b6f6f'
    });
    if (!r.isConfirmed) return;
    this.svc.validarDevolucion(d.id, nombreUsuario(this.auth.getCurrentUser() as any)).subscribe({
      next: () => { this.cargarDevoluciones(); this.cargar(); this.cargarCatalogos(); },
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo validar', text: mensajeError(e) })
    });
  }

  async rechazarDev(d: DevolucionMaterial): Promise<void> {
    const r = await Swal.fire({
      icon: 'warning', title: 'Rechazar devolución', input: 'text', inputPlaceholder: 'Motivo del rechazo',
      text: 'El material vuelve a figurar en poder del técnico y el stock no cambia.',
      showCancelButton: true, confirmButtonText: 'Rechazar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc2626'
    });
    if (!r.isConfirmed) return;
    this.svc.rechazarDevolucion(d.id, nombreUsuario(this.auth.getCurrentUser() as any), String(r.value ?? '')).subscribe({
      next: () => { this.cargarDevoluciones(); this.cargar(); },
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo rechazar', text: mensajeError(e) })
    });
  }

  // ---- Historial de uso ----
  historialAbierto = signal(false);
  usos = signal<UsoMaterial[]>([]);
  usoTipo = signal('');
  usoTexto = signal('');
  usoTecnico = signal<number | ''>('');
  usosVista = computed(() => {
    const t = this.usoTexto().toLowerCase().trim();
    return this.usos().filter(u => (!this.usoTipo() || u.tipo === this.usoTipo()) &&
      (!t || `${u.clienteNombre ?? ''} ${u.zona ?? ''} ${u.clienteCi ?? ''} ${u.numeroContrato ?? ''} ${u.producto?.articulo ?? ''} ${u.tecnicoNombre}`.toLowerCase().includes(t)));
  });
  usoTotal = computed(() => this.usosVista().reduce((s, u) => s + (u.cantidad || 0), 0));

  abrirHistorial(): void {
    this.historialAbierto.set(true);
    const tid = this.esTecnico ? this.miId : (Number(this.usoTecnico()) || undefined);
    this.svc.usos({ tecnicoId: tid }).subscribe({ next: u => this.usos.set(u), error: e => Swal.fire({ icon: 'error', title: 'Error', text: mensajeError(e) }) });
  }
  cambiarTecnicoUso(v: number | ''): void { this.usoTecnico.set(v); this.abrirHistorial(); }

  async anular(a: AsignacionMaterial): Promise<void> {
    const r = await Swal.fire({
      title: '¿Anular la entrega?', text: `Los ${a.cantidad} ${a.producto?.articulo ?? ''} vuelven al stock.`,
      icon: 'warning', showCancelButton: true, confirmButtonColor: '#dc2626', confirmButtonText: 'Sí, anular', cancelButtonText: 'Cancelar'
    });
    if (!r.isConfirmed) return;
    this.svc.anular(a.id).subscribe({
      next: () => { this.cargar(); this.cargarCatalogos(); },
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo anular', text: mensajeError(e) })
    });
  }

  /** Acta de entrega: TODO lo entregado al técnico, incluidas las ONU's. */
  imprimirActa(fila: { tecnicoId: number; tecnicoNombre: string; items: AsignacionMaterial[]; onus: Onu[]; ultima?: string; asignadoPor?: string }): void {
    const fmt = (f?: string) => f ? new Date(f).toLocaleString('es-BO') : '—';
    const a0 = fila.items[0];
    imprimirRecibo({
      titulo: 'Acta de entrega de material',
      numero: `MT-T${fila.tecnicoId}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
      emitidoPor: usuarioEmisor(),
      datos: [
        { etiqueta: 'Técnico', valor: fila.tecnicoNombre },
        { etiqueta: 'Última entrega', valor: fmt(fila.ultima) },
        { etiqueta: 'Entregado por', valor: [a0?.asignadoPor, a0?.cargoAsignador && `(${a0.cargoAsignador})`].filter(Boolean).join(' ') || '—' }
      ],
      tablas: [
        {
          titulo: 'Material entregado',
          columnas: [{ texto: 'Fecha' }, { texto: 'Material' }, { texto: 'Entregado', num: true }, { texto: 'Usado', num: true }, { texto: 'Devuelto', num: true }, { texto: 'En poder', num: true }],
          filas: fila.items.map(a => [fmt(a.fecha), a.producto?.articulo ?? '—', a.cantidad, a.cantidadUsada, a.cantidadDevuelta, a.pendiente]),
          vacio: 'Sin material entregado'
        },
        {
          titulo: "ONU's a su cargo",
          columnas: [{ texto: 'Marca' }, { texto: 'Modelo' }, { texto: 'Serie' }, { texto: 'MAC' }, { texto: 'Estado' }],
          filas: fila.onus.map(o => [o.marca, o.modelo, o.serial, o.mac, o.estado]),
          vacio: "Sin ONU's a su cargo"
        }
      ],
      firmas: ['Entregó (almacén)', 'Recibí conforme (técnico)']
    });
  }

  /** Líneas de la bitácora sin la de "Entrega de N a técnico" (se muestra quién entregó). */
  lineasBitacora(a: AsignacionMaterial): string[] {
    return (a.bitacora ?? '').split('\n').map(l => l.trim()).filter(l => l && !/—\s*(Entrega de|Recepción confirmada)\s/i.test(l));
  }

  /** "Ver bitácora": todo lo entregado al técnico y las ONU's a su cargo. */
  ver(fila: any): void { this.detalleAbierto.set(fila); }
  cerrarDetalle(): void { this.detalleAbierto.set(null); }

  etiqueta(e: string): string {
    return e === 'CERRADO' ? 'Cerrado' : e === 'PARCIAL' ? 'En uso' : 'Entregado';
  }
  claseEstado(e: string): string {
    return e === 'CERRADO' ? 'badge-secondary' : e === 'PARCIAL' ? 'badge-warning' : 'badge-info';
  }
  puedeConfirmar(a: AsignacionMaterial): boolean { return this.esTecnico && !a.fechaConfirmacion; }
  puedeAnular(a: AsignacionMaterial): boolean { return !this.esTecnico && !a.cantidadUsada && !a.cantidadDevuelta; }
}

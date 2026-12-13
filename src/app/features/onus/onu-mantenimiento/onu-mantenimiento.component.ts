import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgClass } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { OnuService } from '../services/onu.service';
import { OnuOperacionesService, hoyISO, mensajeError } from '../services/onu-operaciones.service';
import { ALMACENES, ESTADOS_MANTENIMIENTO } from '../onu.constants';
import { Onu } from '../../../models/onu.model';

type EstadoDiagnostico = 'Disponible' | 'Defectuoso' | 'Observado' | 'Mantenimiento';

import { MENSAJE_OFFLINE, esRespuestaOffline } from '../../../core/services/offline-queue.service';

@Component({
  selector: 'app-onu-mantenimiento',
  standalone: true,
  imports: [FormsModule, NgClass, PageSizeComponent, PagerComponent],
  templateUrl: './onu-mantenimiento.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './onu-mantenimiento.component.css']
})
export class OnuMantenimientoComponent implements OnInit {
  private onuService = inject(OnuService);
  private operaciones = inject(OnuOperacionesService);

  readonly almacenes = ALMACENES;
  readonly estadosResultado: EstadoDiagnostico[] = ['Disponible', 'Defectuoso', 'Observado', 'Mantenimiento'];

  onus = signal<Onu[]>([]);
  busqueda = signal('');
  porPagina = signal(10);
  pagina = signal(1);
  cargando = signal(false);
  guardando = signal(false);

  readonly resultados: { valor: EstadoDiagnostico; icono: string; texto: string; clase: string }[] = [
    { valor: 'Disponible',    icono: 'fa-circle-check',        texto: 'Funciona bien: vuelve al stock',   clase: 'ok' },
    { valor: 'Mantenimiento', icono: 'fa-screwdriver-wrench',  texto: 'Sigue en reparación',              clase: 'warn' },
    { valor: 'Observado',     icono: 'fa-eye',                 texto: 'Requiere seguimiento',             clase: 'info' },
    { valor: 'Defectuoso',    icono: 'fa-circle-xmark',        texto: 'No tiene arreglo',                 clase: 'bad' }
  ];

  readonly pruebasBase = [
    'Potencia óptica correcta', 'Puertos LAN funcionan', 'WiFi emite señal', 'LEDs normales',
    'Enciende y arranca', 'Firmware restablecido', 'Conectores limpios', 'Daño físico visible'
  ];
  pruebas = signal<string[]>([]);
  readonly maxDiagnostico = 500;

  seleccionada = signal<Onu | null>(null);
  fecha = hoyISO();
  estadoNuevo: EstadoDiagnostico | '' = '';
  diagnostico = '';
  almacen = '';

  enMantenimiento = computed(() => {
    const t = this.busqueda().toLowerCase().trim();
    return this.onus()
      .filter(o => ESTADOS_MANTENIMIENTO.includes(o.estado as string))
      .filter(o => !t || [o.id, o.marca, o.modelo, o.serial, o.mac, o.estado, o.observaciones]
        .some(v => { const x = String(v ?? '').toLowerCase(); const ts = t.replace(/[^0-9a-z]/g, ''); return x.includes(t) || (ts.length > 0 && x.replace(/[^0-9a-z]/g, '').includes(ts)); }));
  });


  visibles = computed(() => {
    const inicio = (this.pagina() - 1) * this.porPagina();
    return this.enMantenimiento().slice(inicio, inicio + this.porPagina());
  });

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.onuService.getAll().subscribe({
      next: data => { this.onus.set(data); this.cargando.set(false); this.pagina.set(1); },
      error: () => {
        this.cargando.set(false);
        Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudieron cargar las ONUs' });
      }
    });
  }

  buscar(texto: string): void {
    this.busqueda.set(texto);
    this.pagina.set(1);
  }

  claseEstado(estado: string): string {
    if (estado === 'Recogido') return 'badge-secondary';
    return 'badge-warning';
  }

  alternarPrueba(p: string): void {
    this.pruebas.update(l => l.includes(p) ? l.filter(x => x !== p) : [...l, p]);
  }

  elegirResultado(e: EstadoDiagnostico): void {
    this.estadoNuevo = e;
    if (e !== 'Disponible') this.almacen = '';
  }
  private textoDiagnostico(): string {
    const base = this.diagnostico.trim();
    const marcadas = this.pruebas();
    return marcadas.length ? `${base}\nPruebas: ${marcadas.join('; ')}.` : base;
  }

  abrir(onu: Onu): void {
    this.pruebas.set([]);
    this.seleccionada.set(onu);
    this.fecha = hoyISO();
    this.estadoNuevo = '';
    this.diagnostico = '';
    this.almacen = '';
  }
  cerrar(): void {
    this.seleccionada.set(null);
  }
  diagnosticar(): void {
    const onu = this.seleccionada();
    if (!onu?.id) return;
    if (!this.estadoNuevo) {
      Swal.fire({ icon: 'warning', title: 'Falta el estado', text: 'Selecciona el estado de la ONU.' });
      return;}
    if (!this.diagnostico.trim()) {
      Swal.fire({ icon: 'warning', title: 'Falta el diagnóstico', text: 'Describe el diagnóstico.' });
      return;
    }
    if (this.estadoNuevo === 'Disponible' && !this.almacen) {
      Swal.fire({ icon: 'warning', title: 'Falta el almacén', text: 'Elige el almacén destino para dejarla disponible.' });
      return;
    }

    this.guardando.set(true);
    this.operaciones.diagnosticar({
      fecha: this.fecha,
      onuId: onu.id,
      estadoNuevo: this.estadoNuevo,
      diagnostico: this.textoDiagnostico(),
      almacen: this.almacen || undefined
    }).subscribe({
      next: res => {
        this.guardando.set(false);
        this.cerrar();
        if (esRespuestaOffline(res)) {
          Swal.fire({ icon: 'info', title: 'Guardado sin conexión', text: MENSAJE_OFFLINE, confirmButtonColor: '#1b6f6f' });
          return;
        }
        Swal.fire({ icon: 'success', title: 'Diagnóstico registrado', text: `La ONU quedó como "${this.estadoNuevo}".`, timer: 2000, showConfirmButton: false });
        this.cargar();
      },
      error: err => {
        this.guardando.set(false);
        Swal.fire({ icon: 'error', title: 'No se pudo registrar', text: mensajeError(err) });
      }
    });
  }
}

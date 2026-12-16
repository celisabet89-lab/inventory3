import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { UserService } from '../../users/services/user.service';
import { cargoDe, nombreUsuario } from '../../onus/services/onu-operaciones.service';
import { ClienteOnuService } from '../../onus/services/cliente-onu.service';
import { UsoMaterial, UsoMaterialService } from '../services/uso-material.service';
import { TablaExportable, exportarExcel, exportarPdf } from '../../../shared/exportar/exportar.util';
import { hoyISO, primerDiaMesISO } from '../services/report.builders';

type Vista = 'TECNICO' | 'CLIENTE' | 'ZONA' | 'DETALLE';
@Component({
  selector: 'app-consumo-usuario',
  standalone: true,
  imports: [FormsModule, DatePipe, RouterLink],
  templateUrl: './consumo-usuario.component.html',
  styleUrls: ['../../../shared/components/formato-usuarios.css', './consumo-usuario.component.css']
})
export class ConsumoUsuarioComponent implements OnInit {
  private usos = inject(UsoMaterialService);
  private users = inject(UserService);
  private clientesSvc = inject(ClienteOnuService);
  tecnicos = signal<{ id: number; nombre: string; rol: string }[]>([]);
  todos = signal<UsoMaterial[]>([]);
  zonaDeCliente = signal<Map<number, string>>(new Map());
  tecnicoSel = signal<number | ''>('');
  zonaSel = signal<string>('');
  cargando = signal(false);

  get tecnicoId(): number | '' { return this.tecnicoSel(); }
  set tecnicoId(v: number | '') { this.tecnicoSel.set(v === null ? '' : v); }
  mes = '';
  tipo: '' | 'INSTALACION' | 'MANTENIMIENTO' = '';
  desde = primerDiaMesISO();
  hasta = hoyISO();
  vista = signal<Vista>('TECNICO');
  clienteSel = signal<string>('');

  ngOnInit(): void {
    this.users.getAll().pipe(catchError(() => of([] as any[]))).subscribe(us => {
      const lista = (us as any[]).filter(u => cargoDe(u) !== '')
        .map(u => ({ id: (u.idUser ?? u.idUsuario ?? u.id) as number, nombre: nombreUsuario(u), rol: cargoDe(u) as string }));
      this.tecnicos.set(lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
      this.consultar();
    });
    this.clientesSvc.getAll().pipe(catchError(() => of([] as any[]))).subscribe(cs => {
      const m = new Map<number, string>();
      for (const c of cs as any[]) { const z = (c.direccion ?? c.ubicacion ?? '').toString().trim(); if (c.id != null && z) m.set(c.id, z); }
      this.zonaDeCliente.set(m);
    });
  }
  alElegirMes(): void {
    if (!this.mes) return;
    const [a, m] = this.mes.split('-').map(Number);
    const pad = (n: number) => String(n).padStart(2, '0');
    this.desde = `${a}-${pad(m)}-01`;
    this.hasta = `${a}-${pad(m)}-${pad(new Date(a, m, 0).getDate())}`;
    this.consultar();
  }

  rolDe(r: UsoMaterial): string { return this.tecnicos().find(t => t.id === r.tecnicoId)?.rol || 'Sin rol'; }
  zonaDe(r: UsoMaterial): string { return r.zona || (r.clienteId != null ? this.zonaDeCliente().get(r.clienteId) : '') || 'Sin zona'; }
  totalDeTodos(): number { return this.todos().reduce((n, r) => n + (r.cantidad ?? 0), 0); }
  totalDe(id: number): number { return this.todos().filter(r => r.tecnicoId === id).reduce((n, r) => n + (r.cantidad ?? 0), 0); }

  registros = computed(() => {
    const t = this.tecnicoSel(), z = this.zonaSel();
    return this.todos().filter(r => (t === '' || r.tecnicoId === t) && (!z || this.zonaDe(r) === z));
  });

  zonas = computed(() => [...new Set(this.todos().map(r => this.zonaDe(r)))].sort((a, b) => a.localeCompare(b, 'es')));

  consultar(): void {
    if (this.desde && this.hasta && this.desde > this.hasta) {
      Swal.fire('Período inválido', 'La fecha inicial no puede ser posterior a la final.', 'warning');
      return;
    }
    this.cargando.set(true);
    this.usos.listar({ tipo: this.tipo, desde: this.desde, hasta: this.hasta })
      .pipe(catchError(() => { Swal.fire('Error', 'No se pudo cargar el consumo.', 'error'); return of([] as UsoMaterial[]); }))
      .subscribe(l => {
        this.todos.set((l ?? []).sort((a, b) => (b.fechaHora ?? '').localeCompare(a.fechaHora ?? '')));
        this.clienteSel.set('');
        this.cargando.set(false);
      });
  }

  limpiar(): void {
    this.tecnicoId = ''; this.zonaSel.set(''); this.mes = ''; this.tipo = ''; this.desde = primerDiaMesISO(); this.hasta = hoyISO();
    this.consultar();
  }

  nombreProducto(r: UsoMaterial): string {
    return typeof r.producto === 'string' ? r.producto : (r.producto?.articulo ?? '—');
  }
  contrato(r: UsoMaterial): string {
    const c = r.clienteContrato ?? r.numeroContrato;
    return c == null ? '' : String(c);
  }
  claveCliente(r: UsoMaterial): string { return r.clienteNombre || (r.zona ? 'Zona ' + r.zona : 'Sin cliente'); }
  etiquetaTipo(t: string): string { return t === 'INSTALACION' ? 'Instalación' : t === 'OTROS' ? 'Otros' : 'Mantenimiento'; }

  totalUnidades = computed(() => this.registros().reduce((n, r) => n + (r.cantidad ?? 0), 0));
  totalInstalacion = computed(() => this.registros().filter(r => r.tipo === 'INSTALACION').reduce((n, r) => n + r.cantidad, 0));
  totalMantenimiento = computed(() => this.registros().filter(r => r.tipo === 'MANTENIMIENTO').reduce((n, r) => n + r.cantidad, 0));
  porTecnico = computed(() => {
    const m = new Map<string, { nombre: string; rol: string; total: number; inst: number; mant: number; clientes: Set<string>; materiales: Map<string, number> }>();
    for (const r of this.registros()) {
      const k = r.tecnicoNombre || 'Sin nombre';
      const e = m.get(k) ?? { nombre: k, rol: this.rolDe(r), total: 0, inst: 0, mant: 0, clientes: new Set<string>(), materiales: new Map<string, number>() };
      e.total += r.cantidad;
      if (r.tipo === 'INSTALACION') e.inst += r.cantidad; else e.mant += r.cantidad;
      e.clientes.add(this.claveCliente(r));
      e.materiales.set(this.nombreProducto(r), (e.materiales.get(this.nombreProducto(r)) ?? 0) + r.cantidad);
      m.set(k, e);
    }
    return [...m.values()].map(e => ({ ...e, nClientes: e.clientes.size, topMateriales: [...e.materiales.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3) }))
      .sort((a, b) => b.total - a.total);
  });
  porCliente = computed(() => {
    const m = new Map<string, { cliente: string; ci: string; contrato: string; filas: Map<string, { tecnico: string; material: string; cantidad: number; inst: number; mant: number }> }>();
    for (const r of this.registros()) {
      const k = this.claveCliente(r);
      const e = m.get(k) ?? { cliente: k, ci: r.clienteCi ?? '', contrato: this.contrato(r), filas: new Map() };
      const fk = r.tecnicoNombre + '|' + this.nombreProducto(r);
      const f = e.filas.get(fk) ?? { tecnico: r.tecnicoNombre, material: this.nombreProducto(r), cantidad: 0, inst: 0, mant: 0 };
      f.cantidad += r.cantidad;
      if (r.tipo === 'INSTALACION') f.inst += r.cantidad; else f.mant += r.cantidad;
      e.filas.set(fk, f);
      m.set(k, e);
    }
    return [...m.values()].map(e => {
      const filas = [...e.filas.values()].sort((a, b) => b.cantidad - a.cantidad);
      return { cliente: e.cliente, ci: e.ci, contrato: e.contrato, filas, total: filas.reduce((n, f) => n + f.cantidad, 0) };
    }).sort((a, b) => a.cliente.localeCompare(b.cliente, 'es'));
  });

  clientesVisibles = computed(() => {
    const s = this.clienteSel();
    return s ? this.porCliente().filter(c => c.cliente === s) : this.porCliente();
  });
  porRol = computed(() => {
    const m = new Map<string, { rol: string; total: number; inst: number; mant: number; usuarios: Set<string> }>();
    for (const r of this.registros()) {
      const k = this.rolDe(r);
      const e = m.get(k) ?? { rol: k, total: 0, inst: 0, mant: 0, usuarios: new Set<string>() };
      e.total += r.cantidad; e.usuarios.add(r.tecnicoNombre);
      if (r.tipo === 'INSTALACION') e.inst += r.cantidad; else e.mant += r.cantidad;
      m.set(k, e);
    }
    return [...m.values()].map(e => ({ ...e, nUsuarios: e.usuarios.size })).sort((a, b) => b.total - a.total);
  });
  porZona = computed(() => {
    const m = new Map<string, { zona: string; total: number; clientes: Set<string>; filas: Map<string, { cliente: string; material: string; cantidad: number }> }>();
    for (const r of this.registros()) {
      const z = this.zonaDe(r);
      const e = m.get(z) ?? { zona: z, total: 0, clientes: new Set<string>(), filas: new Map() };
      const cli = this.claveCliente(r), mat = this.nombreProducto(r), fk = cli + '|' + mat;
      const f = e.filas.get(fk) ?? { cliente: cli, material: mat, cantidad: 0 };
      f.cantidad += r.cantidad; e.total += r.cantidad; e.clientes.add(cli); e.filas.set(fk, f); m.set(z, e);
    }
    return [...m.values()].map(e => ({ zona: e.zona, total: e.total, nClientes: e.clientes.size,
      filas: [...e.filas.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, 'es') || b.cantidad - a.cantidad) }))
      .sort((a, b) => b.total - a.total);
  });
  exportar(formato: 'EXCEL' | 'PDF', general = false): void {
    const l = this.registros();
    if (!l.length) { Swal.fire('Sin datos', 'No hay consumo para los filtros elegidos.', 'info'); return; }
    const sel = this.tecnicos().find(t => t.id === this.tecnicoId);
    const uno = !general && !!sel;
    const titulo = uno ? `Consumo de materiales - ${sel!.nombre}` : 'Consumo general de materiales - todos los usuarios';
    const tabla: TablaExportable = {
      titulo,
      subtitulo: [`Período: ${this.desde || 'inicio'} a ${this.hasta || 'hoy'}`, `Tipo: ${this.tipo ? this.etiquetaTipo(this.tipo) : 'Instalación y mantenimiento'}`, ...(this.zonaSel() ? [`Zona: ${this.zonaSel()}`] : [])],
      resumen: [
        { etiqueta: 'Total consumido', valor: String(l.reduce((n, r) => n + r.cantidad, 0)) },
        { etiqueta: 'En instalaciones', valor: String(l.filter(r => r.tipo === 'INSTALACION').reduce((n, r) => n + r.cantidad, 0)) },
        { etiqueta: 'En mantenimientos', valor: String(l.filter(r => r.tipo === 'MANTENIMIENTO').reduce((n, r) => n + r.cantidad, 0)) }
      ],
      columnas: ['Fecha y hora', 'Usuario', 'Rol', 'Material', 'Cantidad', 'Tipo', 'Cliente', 'Zona', 'CI', 'Contrato', 'Detalle'],
      columnasNumericas: [4], columnasEnteras: [4],
      filas: l.map(r => [this.fecha(r.fechaHora), r.tecnicoNombre, this.rolDe(r), this.nombreProducto(r), r.cantidad, this.etiquetaTipo(r.tipo),
        r.clienteNombre ?? '', this.zonaDe(r), r.clienteCi ?? '', this.contrato(r), r.detalle ?? '']),
      totales: ['TOTAL', '', '', '', l.reduce((n, r) => n + r.cantidad, 0), '', '', '', '', '', '']
    };
    this.emitir(tabla, formato, uno ? sel!.nombre : 'general');
  }
  exportarResumen(formato: 'EXCEL' | 'PDF'): void {
    const filas: (string | number)[][] = [];
    for (const c of this.clientesVisibles()) for (const f of c.filas)
      filas.push([c.cliente, c.ci, c.contrato, f.tecnico, f.material, f.inst, f.mant, f.cantidad]);
    if (!filas.length) { Swal.fire('Sin datos', 'No hay consumo para los filtros elegidos.', 'info'); return; }
    const sel = this.tecnicos().find(t => t.id === this.tecnicoId);
    this.emitir({
      titulo: 'Material usado por cliente' + (sel ? ' - ' + sel.nombre : ''),
      subtitulo: [`Período: ${this.desde || 'inicio'} a ${this.hasta || 'hoy'}`],
      resumen: [{ etiqueta: 'Total del técnico (todos sus clientes)', valor: String(this.totalUnidades()) }],
      columnas: ['Cliente', 'CI', 'Contrato', 'Técnico', 'Material', 'Instalación', 'Mantenimiento', 'Total'],
      columnasNumericas: [5, 6, 7], columnasEnteras: [5, 6, 7], filas,
      totales: ['TOTAL', '', '', '', '', this.totalInstalacion(), this.totalMantenimiento(), this.totalUnidades()]
    }, formato, 'por_cliente');
  }

  private emitir(t: TablaExportable, formato: 'EXCEL' | 'PDF', sufijo: string): void {
    if (formato === 'EXCEL') exportarExcel(t, `Consumo_${sufijo.replace(/\s+/g, '_')}_${this.hasta || hoyISO()}`);
    else if (!exportarPdf(t)) Swal.fire('Ventana bloqueada', 'Permite las ventanas emergentes para ver el PDF.', 'warning');
  }

  private fecha(iso: string): string {
    const d = new Date(iso);
    return isNaN(+d) ? (iso ?? '') : d.toLocaleString('es-BO');
  }
}

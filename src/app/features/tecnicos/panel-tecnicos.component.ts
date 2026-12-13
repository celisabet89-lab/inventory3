import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../core/services/auth.service';
import { UserService } from '../users/services/user.service';
import { OnuService } from '../onus/services/onu.service';
import { cargoDe, nombreUsuario } from '../onus/services/onu-operaciones.service';
import { AsignacionMaterial, MaterialTecnicoService, UsoMaterial } from '../products/services/material-tecnico.service';

interface Tecnico { id: number; nombre: string; }

interface ResumenTecnico {
  tecnico: Tecnico;
  entregado: number; usado: number; devuelto: number; enPoder: number;
  onus: number; entregas: number; ultima: string;
}
interface Gasto { fecha: string; tecnico: string; material: string; cantidad: number; detalle: string; destino: string; }
interface ResumenMaterial { material: string; entregado: number; usado: number; devuelto: number; enPoder: number; }
@Component({
  selector: 'app-panel-tecnicos',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './panel-tecnicos.component.html',
  styleUrls: ['../../shared/components/formato-usuarios.css', './panel-tecnicos.component.css']
})
export class PanelTecnicosComponent implements OnInit {
  private auth = inject(AuthService);
  private userSvc = inject(UserService);
  private onuSvc = inject(OnuService);
  private matSvc = inject(MaterialTecnicoService);

  readonly esTecnico = this.auth.rol() === 'TECNICO';

  cargando = signal(false);
  tecnicos = signal<Tecnico[]>([]);
  asignaciones = signal<AsignacionMaterial[]>([]);
  onus = signal<any[]>([]);

  tecnicoSel = signal<number | ''>('');
  desde = signal('');
  hasta = signal('');
  busqueda = signal('');

  private get miId(): number | undefined {
    const u: any = this.auth.getCurrentUser();
    return u?.idUser ?? u?.idUsuario ?? u?.userId ?? u?.id;
  }

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    forkJoin({
      users: this.esTecnico ? of([] as any[]) : this.userSvc.getAll().pipe(catchError(() => of([] as any[]))),
      asig: this.matSvc.getAll(this.esTecnico ? this.miId : undefined).pipe(catchError(() => of([] as AsignacionMaterial[]))),
      onus: this.onuSvc.getAll().pipe(catchError(() => of([] as any[]))),
      usos: this.matSvc.usos(this.esTecnico && this.miId ? { tecnicoId: this.miId } : {}).pipe(catchError(() => of([] as UsoMaterial[])))
    }).subscribe(({ users, asig, onus, usos }) => {
      this.usos.set(usos ?? []);
      let lista: Tecnico[];
      if (this.esTecnico) {
        const yo: any = this.auth.getCurrentUser();
        lista = [{ id: this.miId ?? 0, nombre: yo ? nombreUsuario(yo) : 'Yo' }];
        this.tecnicoSel.set(lista[0].id);
      } else {
        lista = (users as any[]).filter(u => cargoDe(u) === 'Técnico')
          .map(u => ({ id: (u.idUser ?? u.idUsuario ?? u.id) as number, nombre: nombreUsuario(u) }));
        for (const a of asig) if (!lista.some(t => t.id === a.tecnicoId)) lista.push({ id: a.tecnicoId, nombre: a.tecnicoNombre });
        lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      }
      this.tecnicos.set(lista);
      this.asignaciones.set(asig ?? []);
      this.onus.set(onus ?? []);
      this.cargando.set(false);
    });
  }

  usos = signal<UsoMaterial[]>([]);

  private base = computed(() => {
    const t = this.tecnicoSel();
    return this.asignaciones().filter(a => t === '' || a.tecnicoId === Number(t));
  });

  private onusDe(t: Tecnico): number {
    const n = t.nombre.trim().toLowerCase();
    return this.onus().filter(o => String(o.tipoPortador ?? '').toLowerCase().startsWith('t')
      && String(o.portador ?? '').trim().toLowerCase() === n
      && ['Asignada', 'Recogido'].includes(o.estado)).length;
  }

  resumenes = computed<ResumenTecnico[]>(() => {
    const sel = this.tecnicoSel();
    return this.tecnicos().filter(t => sel === '' || t.id === Number(sel)).map(t => {
      const l = this.asignaciones().filter(a => a.tecnicoId === t.id);
      const fechas = l.map(a => a.fecha).filter(Boolean).sort();
      return {
        tecnico: t,
        entregado: l.reduce((s, a) => s + (a.cantidad ?? 0), 0),
        usado: l.reduce((s, a) => s + (a.cantidadUsada ?? 0), 0),
        devuelto: l.reduce((s, a) => s + (a.cantidadDevuelta ?? 0), 0),
        enPoder: l.reduce((s, a) => s + Math.max(a.pendiente ?? 0, 0), 0),
        onus: this.onusDe(t),
        entregas: l.length,
        ultima: fechas.length ? fechas[fechas.length - 1] : ''
      };
    });
  });

  totales = computed(() => {
    const r = this.resumenes();
    return {
      tecnicos: r.length,
      entregado: r.reduce((s, x) => s + x.entregado, 0),
      usado: r.reduce((s, x) => s + x.usado, 0),
      devuelto: r.reduce((s, x) => s + x.devuelto, 0),
      enPoder: r.reduce((s, x) => s + x.enPoder, 0),
      onus: r.reduce((s, x) => s + x.onus, 0)
    };
  });

  porMaterial = computed<ResumenMaterial[]>(() => {
    const m = new Map<string, ResumenMaterial>();
    for (const a of this.base()) {
      const nombre = a.producto?.articulo ?? 'Material';
      const r = m.get(nombre) ?? { material: nombre, entregado: 0, usado: 0, devuelto: 0, enPoder: 0 };
      r.entregado += a.cantidad ?? 0; r.usado += a.cantidadUsada ?? 0; r.devuelto += a.cantidadDevuelta ?? 0;
      r.enPoder += Math.max(a.pendiente ?? 0, 0);
      m.set(nombre, r);
    }
    return [...m.values()].sort((a, b) => b.usado - a.usado || a.material.localeCompare(b.material, 'es'));
  });

  maxUsado = computed(() => Math.max(1, ...this.porMaterial().map(m => m.usado)));

  gastos = computed<Gasto[]>(() => {
    // Fuente principal: registros de uso (instalación/mantenimiento, con cliente, fecha y hora)
    const t = this.tecnicoSel();
    const reales = this.usos().filter(u => t === '' || u.tecnicoId === Number(t));
    if (reales.length) {
      return reales.map(u => ({
        fecha: u.fechaHora, tecnico: u.tecnicoNombre, material: u.producto?.articulo ?? 'Material', cantidad: Number(u.cantidad),
        detalle: (u.tipo === 'INSTALACION' ? 'Instalación' : 'Mantenimiento') + (u.detalle ? ' · ' + u.detalle : ''),
        destino: u.clienteNombre ?? ''
      })).sort((x, y) => y.fecha.localeCompare(x.fecha));
    }
    const out: Gasto[] = [];
    const re = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}) — Usado (\d+)(?: · (.*))?$/;
    for (const a of this.base()) {
      for (const linea of String(a.bitacora ?? '').split('\n')) {
        const m = re.exec(linea.trim());
        if (!m) continue;
        out.push({
          fecha: `${m[3]}-${m[2]}-${m[1]}T${m[4]}`,
          tecnico: a.tecnicoNombre, material: a.producto?.articulo ?? 'Material',
          cantidad: Number(m[5]), detalle: (m[6] ?? '').trim(), destino: a.destino ?? ''
        });
      }
    }
    return out.sort((x, y) => y.fecha.localeCompare(x.fecha));
  });

  gastosFiltrados = computed(() => {
    const d = this.desde(), h = this.hasta(), t = this.busqueda().toLowerCase().trim();
    return this.gastos().filter(g => {
      const dia = g.fecha.slice(0, 10);
      return (!d || dia >= d) && (!h || dia <= h)
        && (!t || [g.material, g.detalle, g.destino, g.tecnico].some(v => v.toLowerCase().includes(t)));
    });
  });

  totalGastado = computed(() => this.gastosFiltrados().reduce((s, g) => s + g.cantidad, 0));

  enPoderDetalle = computed(() => this.base().filter(a => (a.pendiente ?? 0) > 0)
    .sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '')));

  elegir(id: number | ''): void { this.tecnicoSel.set(id); }
}

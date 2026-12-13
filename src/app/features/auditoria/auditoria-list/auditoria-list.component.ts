import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { AuditoriaService, RegistroAuditoria, VerificacionAuditoria } from '../auditoria.service';

@Component({
  selector: 'app-auditoria-list',
  standalone: true,
  imports: [FormsModule, DatePipe, PageSizeComponent, PagerComponent],
  templateUrl: './auditoria-list.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './auditoria-list.component.css']
})
export class AuditoriaListComponent implements OnInit {
  private svc = inject(AuditoriaService);

  registros = signal<RegistroAuditoria[]>([]);
  total = signal(0);
  cargando = signal(false);
  error = signal('');

  pagina = signal(1);
  tamano = signal(10);

  usuario = '';
  desde = '';
  hasta = '';

  verificando = signal(false);
  verificacion = signal<VerificacionAuditoria | null>(null);
  errorVerificacion = signal('');

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.svc.listar({ page: this.pagina() - 1, size: this.tamano(), usuario: this.usuario, desde: this.desde, hasta: this.hasta }).subscribe({
      next: p => {
        this.registros.set(p.content ?? []);
        this.total.set(p.totalElements ?? 0);
        this.cargando.set(false);
      },
      error: () => {
        this.registros.set([]);
        this.total.set(0);
        this.cargando.set(false);
        this.error.set('No se pudo cargar el registro de auditoría.');
      }
    });
  }

  buscar(): void {
    this.pagina.set(1);
    this.cargar();
  }

  limpiar(): void {
    this.usuario = '';
    this.desde = '';
    this.hasta = '';
    this.buscar();
  }

  cambiarPagina(p: number): void {
    if (p === this.pagina()) return;
    this.pagina.set(p);
    this.cargar();
  }

  cambiarTamano(t: number): void {
    if (t === this.tamano()) return;
    this.tamano.set(t);
    this.pagina.set(1);
    this.cargar();
  }

  verificar(): void {
    this.verificando.set(true);
    this.verificacion.set(null);
    this.errorVerificacion.set('');
    this.svc.verificar().subscribe({
      next: v => { this.verificacion.set(v); this.verificando.set(false); },
      error: () => { this.errorVerificacion.set('No se pudo verificar la integridad.'); this.verificando.set(false); }
    });
  }

  claseMetodo(m: string): string {
    switch ((m ?? '').toUpperCase()) {
      case 'POST': return 'm-post';
      case 'PUT': return 'm-put';
      case 'PATCH': return 'm-put';
      case 'DELETE': return 'm-delete';
      case 'GET': return 'm-get';
      default: return 'm-otro';
    }
  }

  claseEstado(e: number): string {
    if (e >= 500) return 'e-error';
    if (e >= 400) return 'e-aviso';
    return 'e-ok';
  }

  huella(h?: string): string {
    return h ? h.substring(0, 8) : '—';
  }
}

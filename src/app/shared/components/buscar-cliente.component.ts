import { Component, OnDestroy, input, output, signal } from '@angular/core';
import { inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { ClienteOnu, ClienteOnuService } from '../../features/onus/services/cliente-onu.service';
@Component({
  selector: 'app-buscar-cliente',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="bc">
      @if (seleccionado(); as c) {
        <div class="bc-sel">
          <div><b>{{ c.nombre }}</b>
            <small>CI: {{ c.ci || '—' }} · Contrato: {{ c.numeroContrato ?? '—' }}</small></div>
          <button type="button" class="bc-x" aria-label="Quitar cliente" (click)="limpiar()">×</button>
        </div>
      } @else {
        <input type="text" autocomplete="off" [placeholder]="placeholder()" [ngModel]="texto()"
               (ngModelChange)="escribir($event)" name="bc-q" aria-label="Buscar cliente" />
        @if (texto().trim()) {
          <div class="bc-lista" role="listbox">
            @for (c of resultados(); track c.id) {
              <button type="button" class="bc-op" role="option" (click)="elegir(c)">
                <b>{{ c.nombre }}</b><small>CI: {{ c.ci || '—' }} · Contrato: {{ c.numeroContrato ?? '—' }}</small>
              </button>
            } @empty {
              <div class="bc-vacio">{{ buscando() ? 'Buscando...' : 'Sin resultados' }}</div>
            }
          </div>
        }
      }
    </div>`,
  styles: [`
    .bc input{width:100%;padding:9px 12px;border:1px solid #d1d5db;border-radius:8px;font-size:14px;box-sizing:border-box}
    .bc-lista{border:1px solid #e5e7eb;border-radius:8px;margin-top:4px;max-height:200px;overflow:auto;background:#fff;text-align:left}
    .bc-op{display:flex;flex-direction:column;width:100%;padding:8px 12px;border:0;background:none;text-align:left;cursor:pointer;border-bottom:1px solid #f3f4f6}
    .bc-op:hover{background:#f0fdfa}
    .bc small{color:#6b7280;font-size:12px}
    .bc-vacio{padding:10px 12px;color:#6b7280;font-size:13px}
    .bc-sel{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border:1px solid #1b6f6f;border-radius:8px;background:#f0fdfa;text-align:left}
    .bc-sel div{display:flex;flex-direction:column}
    .bc-x{border:0;background:none;font-size:20px;cursor:pointer;color:#6b7280}
  `]
})
export class BuscarClienteComponent implements OnDestroy {
  private svc = inject(ClienteOnuService);
  placeholder = input('Buscar por CI, contrato o nombre...');
  elegido = output<ClienteOnu | null>();

  texto = signal('');
  resultados = signal<ClienteOnu[]>([]);
  buscando = signal(false);
  seleccionado = signal<ClienteOnu | null>(null);
  private q$ = new Subject<string>();
  private sub = this.q$.pipe(
    debounceTime(250), distinctUntilChanged(),
    switchMap(q => { if (!q.trim()) { this.buscando.set(false); return of([] as ClienteOnu[]); }
      this.buscando.set(true); return this.svc.buscar(q).pipe(catchError(() => of([] as ClienteOnu[]))); })
  ).subscribe(r => { this.resultados.set(r); this.buscando.set(false); });

  escribir(v: string): void { this.texto.set(v); this.q$.next(v); }
  elegir(c: ClienteOnu): void { this.seleccionado.set(c); this.elegido.emit(c); }
  limpiar(): void { this.seleccionado.set(null); this.texto.set(''); this.resultados.set([]); this.elegido.emit(null); }
  ngOnDestroy(): void { this.sub.unsubscribe(); }
}

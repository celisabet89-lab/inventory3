import { Component, computed, effect, input, model } from '@angular/core';
@Component({
  selector: 'app-page-size',
  standalone: true,
  template: `
    <label class="ps-wrap">
      <span>Mostrar</span>
      <select class="ps-select" [value]="size()" (change)="cambiar($any($event.target).value)">
        @for (o of opciones(); track o) { <option [value]="o" [selected]="o === size()">{{ o }}</option> }
      </select>
      <span>Registros por Página</span>
    </label>
  `,
  styles: [`
    :host { display: inline-block; }
    .ps-wrap { display: inline-flex; align-items: center; gap: 10px; font-size: 14px; color: #374151; margin: 0; }
    .ps-select { height: 38px; min-width: 76px; padding: 0 28px 0 14px; border: 1.5px solid #1b6f6f; border-radius: 10px;
      background: #fff; color: #111827; font-size: 14px; cursor: pointer; outline: none; }
    .ps-select:focus { box-shadow: 0 0 0 3px rgba(27,111,111,.18); }
  `]
})
export class PageSizeComponent {
  size = model<number>(10);
  page = model<number>(1);
  opciones = input<number[]>([10, 50, 100, 1000]);

  cambiar(v: string): void {
    this.size.set(Number(v));
    this.page.set(1);
  }
}
@Component({
  selector: 'app-pager',
  standalone: true,
  template: `
    <div class="pg-bar">
      <span class="pg-info">
        @if (total() === 0) { Sin registros } @else { Mostrando {{ desde() }} a {{ hasta() }} de {{ total() }} registros }
      </span>
      @if (paginas() > 1) {
        <nav class="pg-nav" aria-label="Paginación">
          <button type="button" class="pg-btn" [disabled]="page() === 1" (click)="ir(page() - 1)" aria-label="Anterior">‹</button>
          @for (p of numeros(); track $index) {
            @if (p === 0) { <span class="pg-dots">…</span> }
            @else { <button type="button" class="pg-btn" [class.activo]="p === page()" (click)="ir(p)">{{ p }}</button> }
          }
          <button type="button" class="pg-btn" [disabled]="page() === paginas()" (click)="ir(page() + 1)" aria-label="Siguiente">›</button>
        </nav>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .pg-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 12px 4px; }
    .pg-info { font-size: 13px; color: #64748b; }
    .pg-nav { display: inline-flex; gap: 6px; align-items: center; }
    .pg-btn { min-width: 38px; height: 38px; padding: 0 10px; border: 1px solid #e5e7eb; background: #fff; color: #374151;
      border-radius: 10px; font-size: 14px; cursor: pointer; transition: all .15s; }
    .pg-btn:hover:not(:disabled):not(.activo) { border-color: #1b6f6f; color: #1b6f6f; }
    .pg-btn.activo { background: #1b6f6f; border-color: #1b6f6f; color: #fff; font-weight: 600; }
    .pg-btn:disabled { opacity: .45; cursor: not-allowed; }
    .pg-dots { color: #94a3b8; padding: 0 2px; }
  `]
})
export class PagerComponent {
  page = model<number>(1);
  total = input<number>(0);
  size = input<number>(10);

  paginas = computed(() => Math.max(1, Math.ceil(this.total() / (this.size() || 10))));
  desde = computed(() => this.total() === 0 ? 0 : (this.page() - 1) * this.size() + 1);
  hasta = computed(() => Math.min(this.page() * this.size(), this.total()));

  numeros = computed<number[]>(() => {
    const n = this.paginas(), p = this.page();
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
    const set = new Set<number>([1, n, p - 1, p, p + 1]);
    const lista = [...set].filter(x => x >= 1 && x <= n).sort((a, b) => a - b);
    const out: number[] = [];
    lista.forEach((x, i) => { if (i > 0 && x - lista[i - 1] > 1) out.push(0); out.push(x); });
    return out;
  });

  constructor() {
    effect(() => { if (this.page() > this.paginas()) this.page.set(this.paginas()); }, { allowSignalWrites: true });
  }
  ir(p: number): void { if (p >= 1 && p <= this.paginas()) this.page.set(p); }
}

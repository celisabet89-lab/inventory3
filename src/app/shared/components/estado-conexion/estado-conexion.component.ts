import { Component, computed, inject } from '@angular/core';
import { OfflineQueueService } from '../../../core/services/offline-queue.service';
@Component({
  selector: 'app-estado-conexion',
  standalone: true,
  template: `
    @if (visible()) {
      <div class="ec-barra" role="status" aria-live="polite">
        <span class="ec-texto">
          @if (!cola.enLinea()) {
            <i class="fas fa-wifi ec-ico"></i><b>Sin conexión</b>
          }
          @if (cola.pendientes() > 0) {
            <span>{{ cola.pendientes() === 1 ? '1 operación pendiente de enviar' : cola.pendientes() + ' operaciones pendientes de enviar' }}</span>
          }
        </span>
        @if (cola.pendientes() > 0) {
          <button type="button" class="ec-btn" (click)="enviar()" [disabled]="!cola.enLinea() || cola.sincronizando()">
            {{ cola.sincronizando() ? 'Enviando...' : 'Enviar ahora' }}
          </button>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .ec-barra { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      padding: 8px 20px; background: #fef3c7; color: #92400e; border-bottom: 1px solid #fcd34d; font-size: 13px; }
    .ec-texto { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .ec-ico { font-size: 13px; }
    .ec-btn { border: 1px solid #b45309; background: #fff; color: #92400e; border-radius: 8px; padding: 5px 12px;
      font-size: 12px; font-weight: 700; cursor: pointer; }
    .ec-btn:hover:not(:disabled) { background: #fde68a; }
    .ec-btn:disabled { opacity: .55; cursor: not-allowed; }
  `]
})
export class EstadoConexionComponent {
  cola = inject(OfflineQueueService);
  visible = computed(() => !this.cola.enLinea() || this.cola.pendientes() > 0);

  enviar(): void {
    void this.cola.sincronizar();
  }
}

import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { Injectable, NgZone, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';

export const REENVIO_COLA = new HttpContextToken<boolean>(() => false);
export const MENSAJE_OFFLINE = 'Sin conexión. La operación quedó guardada y se enviará al volver la red.';
export interface OperacionPendiente {
  id: number;
  metodo: 'POST' | 'PUT';
  url: string;
  cuerpo: unknown;
  fecha: string;
  intentos: number;
  etiqueta: string;
}
export function esRespuestaOffline(res: unknown): boolean {
  return !!res && typeof res === 'object' && (res as any).offline === true;
}

const BD = 'sinlimite-offline';
const ALMACEN = 'cola';
@Injectable({ providedIn: 'root' })
export class OfflineQueueService {
  private http = inject(HttpClient);
  private zone = inject(NgZone);

  readonly pendientes = signal(0);
  readonly enLinea = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly sincronizando = signal(false);

  private respaldo: OperacionPendiente[] = [];
  private bd: Promise<IDBDatabase | null> | null = null;
  private secuencia = Date.now();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.zone.run(() => { this.enLinea.set(true); void this.sincronizarSiHaySesion(); }));
      window.addEventListener('offline', () => this.zone.run(() => this.enLinea.set(false)));
    }
    void this.iniciar();
  }

  private async iniciar(): Promise<void> {
    await this.refrescar();
    if (this.pendientes() > 0) await this.sincronizarSiHaySesion();
  }

  private haySesion(): boolean {
    try {
      return !!(localStorage.getItem('token') ?? sessionStorage.getItem('token'));
    } catch {
      return false;
    }
  }

  private async sincronizarSiHaySesion(): Promise<void> {
    if (this.haySesion()) await this.sincronizar();
  }

  private abrir(): Promise<IDBDatabase | null> {
    if (this.bd) return this.bd;
    this.bd = new Promise(resolve => {
      try {
        if (typeof indexedDB === 'undefined') { resolve(null); return; }
        const req = indexedDB.open(BD, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(ALMACEN, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.bd;
  }

  private async operar<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    const db = await this.abrir();
    if (!db) throw new Error('sin-indexeddb');
    return new Promise<T | undefined>((resolve, reject) => {
      try {
        const tx = db.transaction(ALMACEN, modo);
        const req = fn(tx.objectStore(ALMACEN));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) {
        reject(e);
      }
    });
  }

  private async leerTodo(): Promise<OperacionPendiente[]> {
    let lista: OperacionPendiente[];
    try {
      lista = ((await this.operar('readonly', s => s.getAll())) as OperacionPendiente[] | undefined) ?? [];
    } catch {
      lista = [];
    }
    const ids = new Set(lista.map(o => o.id));
    const todo = [...lista, ...this.respaldo.filter(o => !ids.has(o.id))];
    return todo.sort((a, b) => a.id - b.id);
  }

  private async guardar(op: OperacionPendiente): Promise<void> {
    try {
      await this.operar('readwrite', s => s.put(op));
    } catch {
      this.respaldo = [...this.respaldo.filter(o => o.id !== op.id), op];
    }
  }

  private async borrar(id: number): Promise<void> {
    this.respaldo = this.respaldo.filter(o => o.id !== id);
    try {
      await this.operar('readwrite', s => s.delete(id));
    } catch {
      /* sin IndexedDB: ya se quitó del respaldo */
    }
  }

  private async refrescar(): Promise<void> {
    this.pendientes.set((await this.leerTodo()).length);
  }

  async encolar(metodo: 'POST' | 'PUT', url: string, cuerpo: unknown, etiqueta: string): Promise<void> {
    this.secuencia += 1;
    await this.guardar({ id: this.secuencia, metodo, url, cuerpo, fecha: new Date().toISOString(), intentos: 0, etiqueta });
    await this.refrescar();
  }

  async listar(): Promise<OperacionPendiente[]> {
    return this.leerTodo();
  }

  async sincronizar(): Promise<void> {
    if (this.sincronizando() || !this.enLinea()) return;
    this.sincronizando.set(true);
    let enviadas = 0;
    const avisos: string[] = [];
    let sesionVencida = false;
    let conservadas = 0;
    try {
      for (const op of await this.leerTodo()) {
        try {
          await firstValueFrom(this.http.request(op.metodo, op.url, {
            body: op.cuerpo,
            context: new HttpContext().set(REENVIO_COLA, true)
          }));
          await this.borrar(op.id);
          enviadas++;
        } catch (e) {
          const err = e as HttpErrorResponse;
          const s = err?.status ?? 0;
          if (s === 401) { sesionVencida = true; break; }
          if (s >= 400 && s < 500 && s !== 408 && s !== 429) {
            await this.borrar(op.id);
            avisos.push(`${op.etiqueta}: ${err?.error?.message || 'el servidor rechazó la operación'}`);
          } else {
            await this.guardar({ ...op, intentos: op.intentos + 1 });
            conservadas++;
            if (s === 0) break; // sigue sin red: se conserva el orden
          }
        }
      }
    } finally {
      this.sincronizando.set(false);
      await this.refrescar();
    }

    if (sesionVencida) {
      void Swal.fire({ icon: 'warning', title: 'Sesión vencida', text: 'Inicia sesión de nuevo para enviar las operaciones pendientes.', confirmButtonColor: '#1b6f6f' });
    } else if (avisos.length) {
      void Swal.fire({
        icon: 'warning',
        title: 'Algunas operaciones no se aceptaron',
        html: avisos.map(a => `<div style="text-align:left">${this.esc(a)}</div>`).join(''),
        confirmButtonColor: '#1b6f6f'
      });
    } else if (enviadas > 0) {
      void Swal.fire({
        toast: true, position: 'top-end', icon: 'success', showConfirmButton: false, timer: 3000,
        title: `${enviadas} operación(es) enviada(s)` + (conservadas ? `, ${conservadas} siguen pendientes` : '')
      });
    }
  }

  private esc(v: string): string {
    return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
}

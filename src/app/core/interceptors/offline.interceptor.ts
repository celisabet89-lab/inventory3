import { HttpErrorResponse, HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, catchError, from, mergeMap, of, throwError } from 'rxjs';
import { MENSAJE_OFFLINE, OfflineQueueService, REENVIO_COLA } from '../services/offline-queue.service';

const RUTAS: { patron: RegExp; etiqueta: string }[] = [
  { patron: /\/api\/onu-operaciones\/asignar\/?$/, etiqueta: 'Asignación de ONUs' },
  { patron: /\/api\/onu-operaciones\/recojo\/?$/, etiqueta: 'Recojo de ONUs' },
  { patron: /\/api\/onu-operaciones\/diagnostico\/?$/, etiqueta: 'Diagnóstico de ONU' },
  { patron: /\/api\/onu-operaciones(\/|$)/, etiqueta: 'Operación de ONUs' },
  { patron: /\/api\/materiales-tecnico(\/|$)/, etiqueta: 'Material de técnico' },
  { patron: /\/api\/movements\/?$/, etiqueta: 'Movimiento de stock' }
];

function etiquetaDe(url: string): string | null {
  let ruta = url;
  try { ruta = new URL(url, 'http://local').pathname; } catch { /* se usa tal cual */ }
  return RUTAS.find(r => r.patron.test(ruta))?.etiqueta ?? null;
}

function serializable(cuerpo: unknown): boolean {
  return cuerpo === null || cuerpo === undefined || typeof cuerpo === 'object' && !(cuerpo instanceof FormData) && !(cuerpo instanceof Blob);
}

export const offlineInterceptor: HttpInterceptorFn = (req, next) => {
  const cola = inject(OfflineQueueService);
  const etiqueta = (req.method === 'POST' || req.method === 'PUT') && !req.context.get(REENVIO_COLA)
    ? etiquetaDe(req.url) : null;

  if (!etiqueta || !serializable(req.body)) return next(req);

  const guardar = (): Observable<HttpEvent<unknown>> =>
    from(cola.encolar(req.method as 'POST' | 'PUT', req.url, req.body, etiqueta)).pipe(
      mergeMap(() => of(new HttpResponse<unknown>({
        status: 202,
        statusText: 'Accepted',
        url: req.url,
        body: { offline: true, message: MENSAJE_OFFLINE }
      })))
    );

  if (typeof navigator !== 'undefined' && navigator.onLine === false) return guardar();

  return next(req).pipe(
    catchError((error: unknown) =>
      error instanceof HttpErrorResponse && error.status === 0 ? guardar() : throwError(() => error))
  );
};

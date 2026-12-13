import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'paginar', standalone: true })
export class PaginarPipe implements PipeTransform {
  transform<T>(items: readonly T[] | null | undefined, pagina: number, tamano: number): T[] {
    if (!items) return [];
    const t = tamano > 0 ? tamano : 10;
    const maxPag = Math.max(1, Math.ceil(items.length / t));
    const p = Math.min(Math.max(1, pagina || 1), maxPag);
    return items.slice((p - 1) * t, p * t);
  }
}

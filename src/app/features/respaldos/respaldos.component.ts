import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import Swal from 'sweetalert2';
import { environment } from '../../../environments/environment';
import { PageSizeComponent, PagerComponent } from '../../shared/components/paginacion/paginacion.component';
import { PaginarPipe } from '../../shared/pipes/paginar.pipe';

interface Copia { nombre: string; bytes: number; fecha: string; }
interface Prueba {
  archivo: string; fecha: string; exitoso: boolean; mensaje: string;
  tablasRestauradas?: number; registrosRestaurados?: number; registrosActuales?: number;
  tablasFaltantes?: string[]; duracionSegundos?: number;
}
@Component({
  selector: 'app-respaldos',
  standalone: true,
  imports: [DatePipe, DecimalPipe, PageSizeComponent, PagerComponent, PaginarPipe],
  templateUrl: './respaldos.component.html',
  styleUrls: ['../../shared/onu-pantalla.css', './respaldos.component.css']
})
export class RespaldosComponent implements OnInit {
  private http = inject(HttpClient);
  private api = `${environment.apiUrl}/backup`;

  copias = signal<Copia[]>([]);
  pruebas = signal<Prueba[]>([]);
  cargando = signal(false);
  creando = signal(false);
  verificando = signal<string | null>(null);
  resultado = signal<Prueba | null>(null);
  error = signal('');

  pagina = signal(1);
  tamano = signal(10);

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.http.get<Copia[]>(this.api).subscribe({
      next: l => { this.copias.set(l ?? []); this.cargando.set(false); },
      error: e => { this.copias.set([]); this.cargando.set(false); this.error.set(this.mensaje(e, 'No se pudo cargar la lista de copias.')); }
    });
    this.http.get<Prueba[]>(`${this.api}/pruebas`).subscribe({
      next: l => this.pruebas.set((l ?? []).slice().reverse().slice(0, 8)),
      error: () => this.pruebas.set([])
    });
  }

  crear(): void {
    this.creando.set(true);
    this.http.post<Copia>(this.api, {}).subscribe({
      next: c => {
        this.creando.set(false);
        Swal.fire({ icon: 'success', title: 'Copia creada', text: c?.nombre ?? '', timer: 2200, showConfirmButton: false });
        this.cargar();
      },
      error: e => { this.creando.set(false); Swal.fire({ icon: 'error', title: 'No se pudo crear la copia', text: this.mensaje(e, 'Revisa la configuración de mysqldump en el servidor.') }); }
    });
  }

  descargar(c: Copia): void {
    this.http.get(`${this.api}/${encodeURIComponent(c.nombre)}/descargar`, { responseType: 'blob' }).subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = c.nombre; a.click();
        URL.revokeObjectURL(url);
      },
      error: e => Swal.fire({ icon: 'error', title: 'No se pudo descargar', text: this.mensaje(e, 'Inténtalo de nuevo.') })
    });
  }

  verificar(c: Copia): void {
    this.verificando.set(c.nombre);
    this.resultado.set(null);
    this.http.post<Prueba>(`${this.api}/${encodeURIComponent(c.nombre)}/verificar`, {}).subscribe({
      next: r => { this.verificando.set(null); this.resultado.set(r); this.cargar(); },
      error: e => { this.verificando.set(null); Swal.fire({ icon: 'error', title: 'No se pudo verificar', text: this.mensaje(e, 'Inténtalo de nuevo.') }); }
    });
  }

  tamanoLegible(bytes: number): string {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return bytes + ' B';
  }

  private mensaje(e: any, porDefecto: string): string {
    return e?.error?.message || porDefecto;
  }
}

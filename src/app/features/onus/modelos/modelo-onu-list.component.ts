import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { MarcaOnu, MarcaOnuService } from '../services/marca-onu.service';
import { ModeloOnu, ModeloOnuService } from '../services/modelo-onu.service';
import { mensajeError } from '../services/onu-operaciones.service';

@Component({
  selector: 'app-modelo-onu-list',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './modelo-onu-list.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css']
})
export class ModeloOnuListComponent implements OnInit {
  private svc = inject(ModeloOnuService);
  private marcaSvc = inject(MarcaOnuService);

  modelos = signal<ModeloOnu[]>([]);
  marcas = signal<MarcaOnu[]>([]);
  busqueda = signal('');
  filtroMarca = signal<number | ''>('');
  cargando = signal(false);
  guardando = signal(false);

  formAbierto = signal(false);
  editandoId: number | null = null;
  form: { nombre: string; descripcion: string; marcaId: number | ''; foto: string | null } = { nombre: '', descripcion: '', marcaId: '', foto: null };

  filtrados = computed(() => {
    const t = this.busqueda().toLowerCase().trim();
    const mid = this.filtroMarca();
    return this.modelos()
      .filter(m => !mid || m.marca?.id === Number(mid))
      .filter(m => !t || `${m.nombre} ${m.descripcion ?? ''} ${m.marca?.nombre ?? ''}`.toLowerCase().includes(t))
      .sort((a, b) => (a.marca?.nombre ?? '').localeCompare(b.marca?.nombre ?? '', 'es') || a.nombre.localeCompare(b.nombre, 'es'));
  });

  ngOnInit(): void {
    this.marcaSvc.getAll().subscribe({
      next: d => this.marcas.set([...d].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))),
      error: () => this.marcas.set([])
    });
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.svc.getAll().subscribe({
      next: d => { this.modelos.set(d); this.cargando.set(false); },
      error: () => { this.cargando.set(false); Swal.fire({ icon: 'error', title: 'Error', text: 'No se pudieron cargar los modelos' }); }
    });
  }

  nuevo(): void {
    this.editandoId = null;
    this.form = { nombre: '', descripcion: '', marcaId: this.filtroMarca() || '', foto: null };
    this.formAbierto.set(true);
  }

  editar(m: ModeloOnu): void {
    this.editandoId = m.id ?? null;
    this.form = { nombre: m.nombre, descripcion: m.descripcion ?? '', marcaId: m.marca?.id ?? '', foto: m.foto ?? null };
    this.formAbierto.set(true);
  }

  alElegirFoto(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { Swal.fire({ icon: 'warning', title: 'Archivo no válido', text: 'Elige una imagen.' }); return; }
    if (f.size > 2 * 1024 * 1024) { Swal.fire({ icon: 'warning', title: 'Imagen muy pesada', text: 'Máximo 2 MB.' }); return; }
    const r = new FileReader();
    r.onload = () => { this.form.foto = String(r.result); };
    r.readAsDataURL(f);
  }

  quitarFoto(): void { this.form.foto = null; }

  cancelar(): void { this.formAbierto.set(false); }

  guardar(): void {
    if (!this.form.marcaId) {
      Swal.fire({ icon: 'warning', title: 'Falta la marca', text: 'Elige la marca del modelo.' });
      return;
    }
    if (!this.form.nombre?.trim()) {
      Swal.fire({ icon: 'warning', title: 'Falta el nombre', text: 'Escribe el nombre del modelo.' });
      return;
    }
    const body: ModeloOnu = {
      nombre: this.form.nombre.trim(),
      descripcion: this.form.descripcion?.trim() || undefined,
      marca: { id: Number(this.form.marcaId) },
      foto: this.form.foto
    };
    this.guardando.set(true);
    const peticion = this.editandoId ? this.svc.update(this.editandoId, body) : this.svc.create(body);
    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.formAbierto.set(false);
        Swal.fire({ icon: 'success', title: 'Guardado', timer: 1400, showConfirmButton: false });
        this.cargar();
      },
      error: err => {
        this.guardando.set(false);
        Swal.fire({ icon: 'error', title: 'No se pudo guardar', text: mensajeError(err) });
      }
    });
  }

  eliminar(m: ModeloOnu): void {
    Swal.fire({
      icon: 'warning', title: '¿Eliminar modelo?', text: `${m.marca?.nombre ?? ''} ${m.nombre}`,
      showCancelButton: true, confirmButtonText: 'Sí, eliminar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc2626'
    }).then(r => {
      if (!r.isConfirmed || !m.id) return;
      this.svc.delete(m.id).subscribe({
        next: () => this.cargar(),
        error: err => Swal.fire({ icon: 'error', title: 'No se pudo eliminar', text: mensajeError(err) })
      });
    });
  }
}

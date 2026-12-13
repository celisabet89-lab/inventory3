import { Component, OnInit, inject, signal, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ProveedorService } from '../service/proveedor.service';
import Swal from 'sweetalert2';
import { LugarVentaService } from '../../clients/services/lugar-venta.service';

@Component({
  selector: 'app-proveedor-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './proveedor-form.component.html',
  styleUrls: ['./proveedor-form.component.css']
})
export class ProveedorFormComponent implements OnInit {
  @Input() proveedorId: number | null = null;
  @Input() isEdit: boolean = false;
  @Output() saved = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  private fb = inject(FormBuilder);
  private proveedorService = inject(ProveedorService);

  private lugarSvc = inject(LugarVentaService);
  lugares = signal<any[]>([]);
  proveedorForm!: FormGroup;
  isEditMode = signal(false);
  loading = signal(false);

  paises = [
    'Bolivia',
    'Argentina',
    'Brasil',
    'Chile',
    'Colombia',
    'Ecuador',
    'Paraguay',
    'Perú',
    'Uruguay',
    'Venezuela',
    'México',
    'España',
    'Estados Unidos',
    'China',
    'Japón',
    'Alemania',
    'Francia',
    'Italia',
    'Reino Unido',
    'Otro'
  ];

  estados = ['ACTIVO', 'INACTIVO'];

  ngOnInit(): void {
    this.initForm();
    this.lugarSvc.getAll().subscribe({ next: d => this.lugares.set(d), error: () => this.lugares.set([]) });
    if (this.proveedorId) {
      this.isEditMode.set(true);
      this.loadProveedor(this.proveedorId);
    }
  }

  initForm(): void {
    this.proveedorForm = this.fb.group({
      empresa: ['', [Validators.required, Validators.minLength(3)]],
      pais: ['Bolivia', Validators.required],
      contacto: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      telefono: ['', [Validators.required, Validators.pattern(/^[0-9+\s\-]{7,20}$/)]],
      ciNit: ['', Validators.pattern(/^[0-9A-Za-z.\-\s]{5,20}$/)],
      direccion: ['', [Validators.required, Validators.minLength(5)]],
      idLugarVenta: [null],
      observaciones: ['']
    });
  }

  loadProveedor(id: number): void {
    this.loading.set(true);

    this.proveedorService.getById(id).subscribe({
      next: (p: any) => {
        if (!p.telefono) {
          this.proveedorForm.get('telefono')?.setValidators([Validators.pattern(/^[0-9+\s\-]{7,20}$/)]);
          this.proveedorForm.get('telefono')?.updateValueAndValidity({ emitEvent: false });
        }
        this.proveedorForm.patchValue({
          empresa: p.empresa,
          pais: p.pais || 'Bolivia',
          contacto: p.contacto,
          email: p.email,
          telefono: p.telefono ?? '',
          ciNit: p.ciNit ?? '',
          direccion: p.direccion,
          idLugarVenta: p.lugarVenta?.idLugarVenta ?? null,
          observaciones: p.observaciones ?? ''
        });
        this.loading.set(false);
      },
      error: (err) => {
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: 'No se pudo cargar el proveedor'
        });
        this.loading.set(false);
        this.cancelled.emit();
      }
    });
  }

  onSubmit(): void {
    if (this.proveedorForm.invalid) {
      Object.keys(this.proveedorForm.controls).forEach(k =>
        this.proveedorForm.get(k)?.markAsTouched()
      );
      const nombres: Record<string, string> = { empresa: 'Empresa', contacto: 'Contacto', email: 'Email', telefono: 'Celular', direccion: 'Dirección' };
      const errors = Object.keys(nombres).filter(k => this.proveedorForm.get(k)?.errors).map(k => nombres[k]);

      Swal.fire({
        icon: 'warning',
        title: 'Formulario incompleto',
        confirmButtonColor: '#1b6f6f',
        text: `Completa los campos requeridos: ${errors.join(', ')}`
      });
      return;
    }

    this.loading.set(true);
    const v = this.proveedorForm.value;

    const data: any = {
      empresa: String(v.empresa).trim(),
      pais: v.pais,
      contacto: String(v.contacto).trim(),
      email: String(v.email).trim().toLowerCase(),
      telefono: String(v.telefono ?? '').trim() || null,
      ciNit: String(v.ciNit ?? '').trim() || null,
      direccion: String(v.direccion).trim(),
      idLugarVenta: v.idLugarVenta ?? null,
      observaciones: v.observaciones || null
    };

    const operation = (this.isEditMode() && this.proveedorId)
      ? this.proveedorService.update(this.proveedorId, data)
      : this.proveedorService.create(data);

    operation.subscribe({
      next: (response) => {
        Swal.fire({
          icon: 'success',
          title: this.isEditMode() ? 'Proveedor actualizado' : 'Proveedor creado',
          text: `${v.empresa} registrado correctamente`,
          timer: 2000,
          showConfirmButton: false
        });
        this.saved.emit();
      },
      error: (err) => {
        let errorMsg = 'No se pudo guardar el proveedor';
        if (typeof err.error === 'string' && err.error) {
          errorMsg = err.error;
        } else if (err.error?.message) {
          errorMsg = err.error.message;
        } else if (err.message) {
          errorMsg = err.message;
        }
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: errorMsg
        });
        this.loading.set(false);
      }
    });
  }

  cancel(): void {
    this.cancelled.emit();
  }

  iniciales(): string {
    const e = String(this.proveedorForm?.get('empresa')?.value ?? '').trim();
    return e ? e.split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase() : '?';
  }

  setEstado(valor: string): void {
    this.proveedorForm.patchValue({ estado: valor });
    this.proveedorForm.get('estado')?.markAsDirty();
  }

  get obsLength(): number {
    return String(this.proveedorForm?.get('observaciones')?.value ?? '').length;
  }

  hasError(f: string, e: string): boolean {
    const c = this.proveedorForm.get(f);
    return !!(c && c.hasError(e) && c.touched);
  }

  getError(f: string): string {
    const c = this.proveedorForm.get(f);
    if (!c?.errors) return '';

    if (c.errors['required']) return 'Campo obligatorio';
    if (c.errors['minlength']) return `Mínimo ${c.errors['minlength'].requiredLength} caracteres`;
    if (c.errors['email']) return 'Email inválido';
    if (c.errors['pattern']) {
      return f === 'ciNit' ? 'CI/NIT inválido (5 a 20 caracteres)' : 'Formato inválido';
    }
    return 'Inválido';
  }
}

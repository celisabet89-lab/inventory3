import { Component, OnInit, OnChanges, Input, Output, EventEmitter, inject, signal, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ClientService } from '../services/client.service';
import { LugarVentaService } from '../services/lugar-venta.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-client-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './client-form.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './client-form.component.css']
})
export class ClientFormComponent implements OnInit, OnChanges {
  @Input() client: any = null;
  @Input() isEdit = false;
  @Output() saved = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  private fb = inject(FormBuilder);
  private clientSvc = inject(ClientService);
  private lugarSvc = inject(LugarVentaService);

  form!: FormGroup;
  saving = signal(false);
  lugares = signal<any[]>([]);

  ngOnInit(): void {
    this.buildForm();
    this.lugarSvc.getAll().subscribe({
      next: data => this.lugares.set(data ?? []),
      error: error => console.error('Error cargando lugares:', error)
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.form) return;
    if (changes['client'] || changes['isEdit']) this.resetForm();
  }

  buildForm(): void {
    this.form = this.fb.group({
      nombre: ['', [Validators.required, Validators.minLength(2)]],
      apellido: ['', [Validators.required, Validators.minLength(2)]],
      ci: [''],
      telefono: [null, Validators.pattern(/^\d{6,15}$/)],
      gmail: ['', Validators.email],
      direccion: [''],
      zona: [''],
      estado: ['ACTIVO'],
      observaciones: [''],
      idLugarVenta: [null]
    });
    this.resetForm();
  }

  resetForm(): void {
    if (!this.form) return;
    this.form.reset({
      nombre: '',
      apellido: '',
      ci: '',
      telefono: null,
      gmail: '',
      direccion: '',
      zona: '',
      estado: 'ACTIVO',
      observaciones: '',
      idLugarVenta: null
    });
    this.form.markAsPristine();
    this.form.markAsUntouched();
    this.ajustarTelefono();

    if (this.isEdit && this.client) {
      this.form.patchValue({
        nombre: this.client.nombre || '',
        apellido: this.client.apellido || '',
        ci: this.client.ci || '',
        telefono: this.client.telefono || null,
        gmail: this.client.gmail || '',
        direccion: this.client.direccion || '',
        zona: this.client.zona || '',
        estado: this.client.estado || 'ACTIVO',
        observaciones: this.client.observaciones || '',
        idLugarVenta: this.client.lugarVenta?.idLugarVenta ?? this.client.idLugarVenta ?? null
      });
    }
  }

  nombreCompleto(): string {
    return `${this.form?.value?.nombre ?? ''} ${this.form?.value?.apellido ?? ''}`.trim();
  }

  iniciales(): string {
    const nombre = String(this.form?.value?.nombre ?? '').trim().charAt(0);
    const apellido = String(this.form?.value?.apellido ?? '').trim().charAt(0);
    return (nombre + apellido).toUpperCase() || '?';
  }

  setEstado(valor: 'ACTIVO' | 'INACTIVO'): void {
    this.form.patchValue({ estado: valor });
    this.form.get('estado')?.markAsDirty();
  }

  hasError(field: string, type?: string): boolean {
    const control = this.form.get(field);
    return !!(control && control.touched && (type ? control.hasError(type) : control.invalid));
  }

  getError(field: string): string {
    const errors = this.form.get(field)?.errors;
    if (!errors) return '';
    if (errors['required']) return 'Campo obligatorio';
    if (errors['minlength']) return `Mínimo ${errors['minlength'].requiredLength} caracteres`;
    if (errors['email']) return 'Correo inválido';
    if (errors['pattern']) return 'Solo dígitos (6 a 15)';
    return 'Valor inválido';
  }

  private ajustarTelefono(): void {
    const control = this.form.get('telefono');
    if (!control) return;
    const exigir = !this.isEdit || !!this.client?.telefono;
    control.setValidators(exigir
      ? [Validators.required, Validators.pattern(/^\d{6,15}$/)]
      : [Validators.pattern(/^\d{6,15}$/)]);
    control.updateValueAndValidity({ emitEvent: false });
  }

  getLugarSeleccionado(): any {
    const id = this.form.value.idLugarVenta;
    return id ? this.lugares().find(lugar => lugar.idLugarVenta == id) ?? null : null;
  }

  guardar(): void {
    if (this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    const value = this.form.value;
    const body = {
      nombre: value.nombre,
      apellido: value.apellido,
      ci: value.ci || '',
      telefono: value.telefono ? Number(value.telefono) : null,
      gmail: value.gmail || '',
      direccion: value.direccion || '',
      zona: value.zona || '',
      estado: value.estado,
      observaciones: value.observaciones || '',
      idLugarVenta: value.idLugarVenta ? Number(value.idLugarVenta) : null
    };

    const idEdit = this.client?.idCliente ?? this.client?.id;
    const operation = this.isEdit && idEdit
      ? this.clientSvc.update(idEdit, body)
      : this.clientSvc.create(body);

    operation.subscribe({
      next: () => {
        this.saving.set(false);
        Swal.fire({
          icon: 'success',
          title: this.isEdit ? 'Cliente actualizado' : 'Cliente creado',
          timer: 1400,
          showConfirmButton: false
        });
        this.saved.emit();
      },
      error: error => {
        this.saving.set(false);
        const mensaje = typeof error?.error === 'string' && error.error.trim()
          ? error.error
          : error?.error?.message || 'Error del servidor';
        Swal.fire({ icon: 'error', title: 'Error al guardar', text: mensaje });
      }
    });
  }

  cancelar(): void {
    this.cancelled.emit();
  }
}

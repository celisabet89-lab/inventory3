import { CommonModule } from '@angular/common';
import {
  Component,
  OnInit,
  inject,
  signal
} from '@angular/core';
import {
  FormsModule,
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators
} from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { PagoService } from '../../pago/service/pago.service';
import { PedidoService, ProductoProveedor } from '../../pedidos/pedido.service';
import Swal from 'sweetalert2';
import { Router } from '@angular/router';
import { MovementsService } from '../services/movements.service';
import {
  ProductService
} from '../../products/services/product.service';
import { Product } from '../../../models/product.model';
import { ClientService } from '../../clients/services/client.service';
import { ProveedorService } from '../../proveedor/service/proveedor.service';
import { Proveedor } from '../../../models/proveedor.model';
import { AuthService } from '../../../core/services/auth.service';
export interface DetalleItem {
  seq: number;
  idProducto: number;
  articulo: string;
  descripcion: string;
  foto: string;
  uMedida: string;
  almacen: string;
  cantidad: number;
  precio: number;
  descuento: number;
  liquido: number;
  subtotal: number;
  _product: Product;
  costos?: ProductoProveedor[];
}
@Component({
  selector: 'app-movimientos',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule
  ],
  templateUrl: 'movements-list.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', 'movements-list.component.css']
})
export class MovementsListComponent implements OnInit {
  private productService = inject(ProductService);
  private movementsService = inject(MovementsService);
  private clientService = inject(ClientService);
  private proveedorService = inject(ProveedorService);
  private authService = inject(AuthService);
  private fb = inject(FormBuilder);
  private pagoService = inject(PagoService);
  private pedidoService = inject(PedidoService);
  pagarAlGuardar = true;
  montoPagoInicial: number | null = null;
  private router = inject(Router);
  products = signal<Product[]>([]);
  filteredProducts = signal<Product[]>([]);
  clientes = signal<any[]>([]);
  proveedores = signal<Proveedor[]>([]);
  loadingProducts = signal(true);
  loading = signal(false);
  tipoMovimiento: 'entrada' | 'salida' = 'entrada';
  productSearch = '';
  detalle: DetalleItem[] = [];
  nextSeq = 1;
  movForm!: FormGroup;
  today = new Date()
    .toISOString()
    .split('T')[0];
  ngOnInit(): void {
    this.initForm();
    this.loadProducts();
    this.loadClientes();
    this.loadProveedores();
  }
  abrirReporteGeneral(): void {
    this.router.navigate([
      '/stock/movements/report'
    ]);
  }
  loadClientes(): void {
    this.clientService.getAll().subscribe({
      next: (data: any[]) => {
        const clientesActivos =
          (data ?? []).filter(cliente =>
            !cliente.estado ||
            String(cliente.estado)
              .toUpperCase() === 'ACTIVO'
          );
        this.clientes.set(
          clientesActivos
        );
      },
      error: () => {
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: 'No se pudieron cargar los clientes'
        });
      }
    });
  }
  loadProveedores(): void {
    this.proveedorService.getAll().subscribe({
      next: (data: Proveedor[]) => {
        const proveedoresActivos =
          (data ?? []).filter(proveedor =>
            !proveedor.estado ||
            String(proveedor.estado)
              .toUpperCase() === 'ACTIVO'
          );
        this.proveedores.set(
          proveedoresActivos
        );
      },
      error: () => {
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: 'No se pudieron cargar los proveedores'
        });
      }
    });
  }
  nombreCliente(cliente: any): string {
    if (!cliente) {
      return '';
    }
    const nombre =
      cliente.nombre ??
      cliente.name ??
      cliente.nombres ??
      '';
    const apellido =
      cliente.apellido ??
      cliente.lastName ??
      cliente.apellidos ??
      '';
    const completo =
      `${nombre} ${apellido}`.trim();
    if (completo) {
      return completo;
    }
    return (
      cliente.razonSocial ??
      cliente.empresa ??
      cliente.descripcion ??
      cliente.email ??
      ''
    );
  }
  onClienteSeleccionado(event: Event): void {
    const select =
      event.target as HTMLSelectElement;
    const nombreSeleccionado =
      select.value;
    const cliente =
      this.clientes().find(c =>
        this.nombreCliente(c) === nombreSeleccionado
      );
    this.movForm.patchValue({
      contraparte:
      nombreSeleccionado,
      nitCi:
        cliente?.ci ??
        cliente?.nit ??
        cliente?.nitCi ??
        ''
    });
  }
  nombreProveedor(proveedor: any): string {
    if (!proveedor) {
      return '';
    }
    return (
      proveedor.empresa ??
      proveedor.nombre ??
      proveedor.name ??
      proveedor.razonSocial ??
      ''
    );
  }
  setTipo(
    tipo: 'entrada' | 'salida'
  ): void {
    if (tipo === this.tipoMovimiento) {
      return;
    }
    if (this.detalle.length > 0) {
      Swal.fire({
        title: '¿Cambiar tipo?',
        text: 'Se limpiará el detalle actual.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonColor:
          tipo === 'entrada'
            ? '#1b6f6f'
            : '#4f46e5',
        confirmButtonText:
          'Sí, cambiar',
        cancelButtonText:
          'No'
      }).then(result => {
        if (result.isConfirmed) {
          this.tipoMovimiento = tipo;
          this.resetForm(false);
        }
      });
    } else {
      this.tipoMovimiento = tipo;
      this.resetForm(false);
    }
  }
  initForm(): void {
    this.movForm =
      this.fb.group({
        codigo: [
          {
            value: this.generateCodigo(),
            disabled: true
          }
        ],
        fecha: [
          this.today,
          Validators.required
        ],
        contraparte: [
          '',
          Validators.required
        ],
        fechaLimite: [
          ''
        ],
        externoNombre: [
          ''
        ],
        externoTelefono: [
          ''
        ],
        nitCi: [
          ''
        ],
        formaPago: [
          'CONTADO',
          Validators.required
        ],
        tipoMoneda: [
          'BOLIVIANOS',
          Validators.required
        ],
        glosa: [
          ''
        ]
      });
  }
  generateCodigo(): string {
    const prefix =
      this.tipoMovimiento === 'entrada'
        ? 'C'
        : 'V';
    const numero =
      Math.floor(
        10000 +
        Math.random() * 90000
      );
    return prefix + numero;
  }
  loadProducts(): void {
    this.loadingProducts.set(true);
    this.productService.getAll().subscribe({
      next: (data: Product[]) => {
        const productos =
          data ?? [];
        this.products.set(productos);
        this.filteredProducts.set(
          productos
        );
        this.loadingProducts.set(false);
      },
      error: () => {
        this.loadingProducts.set(false);
        Swal.fire({
          icon: 'error',
          title: 'Error',
          text: 'No se pudieron cargar los productos'
        });
      }
    });
  }
  onProductSearch(): void {
    const term =
      this.productSearch
        .toLowerCase()
        .trim();
    if (!term) {
      this.filteredProducts.set(
        this.products()
      );
      return;
    }
    this.filteredProducts.set(
      this.products().filter(p =>
        p.articulo
          ?.toLowerCase()
          .includes(term)
        ||
        p.descripcion
          ?.toLowerCase()
          .includes(term)
        ||
        p.codigoQR
          ?.toLowerCase()
          .includes(term)
        ||
        p.codigoBarras
          ?.toLowerCase()
          .includes(term)
      )
    );
  }
  getStockDisponible(
    p: Product
  ): number {
    const enDetalle =
      this.detalle
        .filter(d =>
          d.idProducto ===
          p.idProducto!
        )
        .reduce(
          (acc, d) =>
            acc + d.cantidad,
          0
        );
    return (
      (p.unidad ?? 0) -
      enDetalle
    );
  }
  getStockClass(
    p: Product
  ): string {
    const stock =
      this.getStockDisponible(p);
    if (stock <= 0) {
      return 'stock-zero';
    }
    if (stock <= 5) {
      return 'stock-low';
    }
    return 'stock-ok';
  }
  addProducto(
    p: Product
  ): void {
    if (
      this.tipoMovimiento === 'salida' &&
      this.getStockDisponible(p) <= 0
    ) {
      Swal.fire({
        icon: 'warning',
        title: 'Sin stock',
        text:
          `No hay stock disponible para "${p.articulo}"`,
        timer: 1500,
        showConfirmButton: false
      });
      return;
    }
    const existing =
      this.detalle.find(d =>
        d.idProducto ===
        p.idProducto!
      );
    if (existing) {
      if (
        this.tipoMovimiento === 'salida' &&
        this.getStockDisponible(p) <= 0
      ) {
        return;
      }
      existing.cantidad++;
      this.recalcItem(existing);
      return;
    }
    const precio =
      p.precio ?? 0;
    this.detalle = [
      ...this.detalle,
      {
        seq: this.nextSeq++,
        idProducto:
          p.idProducto!,
        articulo:
          p.articulo ?? '',
        descripcion:
          p.descripcion ??
          p.articulo ??
          '',
        foto:
          p.foto ?? '',
        uMedida:
          'Unidad',
        almacen:
          'Principal',
        cantidad:
          1,
        precio,
        descuento:
          0,
        liquido:
        precio,
        subtotal:
        precio,
        _product:
        p
      }
    ];
    if (this.tipoMovimiento === 'entrada') this.cargarCostos(p.idProducto!);
  }
  private cargarCostos(idProducto: number): void {
    this.pedidoService.vinculos({ productoId: idProducto }).subscribe({
      next: lista => {
        const costos = [...(lista ?? [])].sort((a, b) => Number(a.precioCompra) - Number(b.precioCompra));
        const item = this.detalle.find(d => d.idProducto === idProducto);
        if (!item) return;
        item.costos = costos;
        if (costos.length && (!item.precio || item.precio === (item._product.precio ?? 0))) {
          item.precio = Number(costos[0].precioCompra);
          this.recalcItem(item);
        }
      },
      error: () => {  }
    });
  }
  totalDetalle(): number {
    return this.detalle.reduce((s, d) => s + (d.subtotal ?? 0), 0);
  }
  recalcItem(
    item: DetalleItem
  ): void {
    item.cantidad =
      Math.max(
        1,
        Number(item.cantidad) || 1
      );
    item.precio =
      Math.max(
        0,
        Number(item.precio) || 0
      );
    item.descuento =
      Math.min(
        100,
        Math.max(
          0,
          Number(item.descuento) || 0
        )
      );
    item.liquido =
      item.precio *
      (
        1 -
        item.descuento / 100
      );
    item.subtotal =
      item.liquido *
      item.cantidad;
    this.detalle = [
      ...this.detalle
    ];
  }
  removeItem(
    seq: number
  ): void {
    this.detalle =
      this.detalle.filter(
        d => d.seq !== seq
      );
  }
  getTotal(): number {
    return this.detalle.reduce(
      (total, item) =>
        total +
        item.subtotal,
      0
    );
  }
  private getUsuarioActualId(): number | null {
    const usuario =
      this.authService.getCurrentUser();
    if (!usuario) {
      return null;
    }
    const id =
      usuario.id ??
      usuario.userId ??
      usuario.idUser ??
      usuario.idUsuario;
    if (
      id === null ||
      id === undefined
    ) {
      return null;
    }
    const numero =
      Number(id);
    if (
      !Number.isFinite(numero)
    ) {
      return null;
    }
    return numero;
  }
  readonly EXTERNO = '__EXTERNO__';
  get esExterno(): boolean {
    return this.movForm.get('contraparte')?.value === this.EXTERNO;
  }
  guardar(): void {
    if (this.esExterno && !String(this.movForm.get('externoNombre')?.value ?? '').trim()) {
      this.movForm.get('externoNombre')?.markAsTouched();
      Swal.fire({
        icon: 'warning',
        title: 'Falta el nombre',
        text: this.tipoMovimiento === 'entrada'
          ? 'Escribe el nombre de la tienda o proveedor externo.'
          : 'Escribe el nombre del cliente externo.'
      });
      return;
    }
    if (this.movForm.invalid) {
      Object.keys(
        this.movForm.controls
      ).forEach(key => {
        this.movForm
          .get(key)
          ?.markAsTouched();
      });
      Swal.fire({
        icon: 'warning',
        title:
          'Completa los campos requeridos'
      });
      return;
    }
    if (!this.detalle.length) {
      Swal.fire({
        icon: 'warning',
        title:
          'Sin productos',
        text:
          'Agrega al menos un producto'
      });
      return;
    }
    const userId =
      this.getUsuarioActualId();
    if (userId === null) {
      Swal.fire({
        icon: 'error',
        title:
          'Usuario no identificado',
        text:
          'No se pudo identificar al usuario que está registrando este movimiento. Inicia sesión nuevamente.'
      });
      return;
    }
    if (
      this.tipoMovimiento === 'salida'
    ) {
      const sinStock =
        this.detalle.filter(item =>
          item.cantidad >
          (item._product.unidad ?? 0)
        );
      if (sinStock.length) {
        Swal.fire({
          icon: 'error',
          title:
            'Stock insuficiente',
          html:
            sinStock
              .map(item =>
                `<b>${item.articulo}</b>: ` +
                `pedido <b>${item.cantidad}</b>, ` +
                `disponible <b>${item._product.unidad ?? 0}</b>`
              )
              .join('<br/>')
        });
        return;
      }
    }
    this.loading.set(true);
    const v =
      this.movForm.getRawValue();
    const observaciones =
      String(
        v.glosa ?? ''
      ).trim();
    const codigo =
      String(
        v.codigo ?? ''
      ).trim();
    const formaPago =
      String(
        v.formaPago ?? ''
      ).trim();
    const esPagoAPlazos =
      formaPago.toUpperCase() === 'CRÉDITO' ||
      formaPago.toUpperCase() === 'A PLAZOS';
    const estadoPago =
      this.tipoMovimiento === 'salida'
        ? (esPagoAPlazos ? 'PENDIENTE' : 'PAGADO')
        : 'PENDIENTE';
    this.guardarSecuencial(
      v,
      codigo,
      observaciones,
      formaPago,
      estadoPago,
      userId
    );
  }
  private async guardarSecuencial(
    v: any,
    codigo: string,
    observaciones: string,
    formaPago: string,
    estadoPago: string,
    userId: number
  ): Promise<void> {
    try {
      for (
        const item of this.detalle
        ) {
        const movimiento = {
          idProducto:
          item.idProducto,
          cantidad:
          item.cantidad,
          tipo:
            this.tipoMovimiento
              .toUpperCase(),
          codigo:
          codigo,
          responsable:
            v.contraparte === this.EXTERNO
              ? String(v.externoNombre ?? '').trim()
              : v.contraparte,
          externo:
            v.contraparte === this.EXTERNO,
          contactoExterno:
            v.contraparte === this.EXTERNO
              ? (String(v.externoTelefono ?? '').trim() || null)
              : null,
          observaciones:
            observaciones || null,
          userId:
          userId,
          formaPago:
            formaPago || null,
          estadoPago:
            estadoPago || null,
          total:
            item.subtotal ?? 0
        };
        await firstValueFrom(
          this.movementsService
            .create(movimiento));
      }
      let avisoPago = '';
      if (this.tipoMovimiento === 'entrada' && this.pagarAlGuardar && codigo) {
        const totalCompra = this.detalle.reduce((s, d) => s + (d.subtotal ?? 0), 0);
        const pedido = Number(this.montoPagoInicial);
        const monto = pedido > 0 ? Math.min(pedido, totalCompra) : totalCompra;
        const parcial = monto < totalCompra - 0.01;
        if (monto > 0) {
          try {
            await firstValueFrom(this.pagoService.create({
              codigoCompra: codigo, monto, formaPago,
              observaciones: parcial ? 'Pago parcial registrado al guardar la compra' : 'Pago completo registrado al guardar la compra'
            }));
            avisoPago = parcial ? ' — Pago parcial registrado (queda saldo pendiente)' : ' — Pago completo registrado';
          } catch (e: any) {
            avisoPago = ' — La compra se guardó, pero el pago no: regístralo en Pagos ('
              + (e?.error?.message ?? e?.error ?? 'error') + ')';
          }
        } else {
          avisoPago = ' — Sin costo: no se registró pago';
        }
      }
      this.loading.set(false);
      Swal.fire({
        icon: 'success',
        title:
          this.tipoMovimiento === 'entrada'
            ? '¡Compra registrada!'
            : '¡Venta registrada!',
        html:
          `<b>${this.detalle.length}</b> ` +
          `producto(s) procesado(s) — ` +
          `Stock actualizado` + avisoPago,
        timer: 2200,
        showConfirmButton: false
      });
      this.resetForm(true);
    }
    catch (err: any) {
      this.loading.set(false);
      const backendMsg =
        err?.error?.message ||
        err?.message ||
        '';
      Swal.fire({
        icon: 'error',
        title:
          'Error al guardar',
        text:
          backendMsg ||
          'No se pudo registrar el movimiento. Verifica el stock disponible.'
      });
    }
  }
  cancelar(): void {
    if (!this.detalle.length) {
      this.resetForm(true);
      return;
    }
    Swal.fire({
      title:
        '¿Cancelar?',
      text:
        'Se perderán los productos del detalle.',
      icon:
        'question',
      showCancelButton:
        true,
      confirmButtonColor:
        '#ef4444',
      confirmButtonText:
        'Sí, cancelar',
      cancelButtonText:
        'No, volver'
    }).then(result => {
      if (result.isConfirmed) {
        this.resetForm(true);
      }
    });
  }
  private resetForm(
    reloadProducts: boolean
  ): void {
    this.detalle = [];
    this.nextSeq = 1;
    this.productSearch = '';
    this.movForm.reset({
      codigo:
        this.generateCodigo(),
      fecha:
      this.today,
      contraparte:
        '',
      fechaLimite:
        '',
      externoNombre:
        '',
      externoTelefono:
        '',
      nitCi:
        '',
      formaPago:
        this.tipoMovimiento === 'entrada'
          ? 'CRÉDITO'
          : 'CONTADO',
      tipoMoneda:
        'BOLIVIANOS',
      glosa:
        ''
    });
    if (reloadProducts) {
      this.loadProducts();
    }
  }
  hasError(
    field: string,
    error: string
  ): boolean {
    const control =
      this.movForm.get(field);
    return !!(
      control?.hasError(error) &&
      control.touched);
  }
  formatCurrency(
    value: number
  ): string {
    return new Intl.NumberFormat(
      'es-BO',
      {
        style: 'currency',
        currency: 'BOB',
        minimumFractionDigits: 2
      }
    ).format(value);
  }
}

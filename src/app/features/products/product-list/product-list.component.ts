import { AuthService } from '../../../core/services/auth.service';
import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, takeUntil, finalize } from 'rxjs';
import { ProductService } from '../services/product.service';
import { CategoriaService } from '../services/Categoria.service';
import { UnidadMedidaService } from '../services/unidadMedida.servise';
import { ProductFormComponent } from '../product-form/product-form.component';
import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { PaginarPipe } from '../../../shared/pipes/paginar.pipe';
import { ExistingService } from '../../stock/services/existing.service';
import { ProveedorService } from '../../proveedor/service/proveedor.service';
import { ProductoProveedorService, ProductoProveedor, HistorialPrecio } from '../services/producto-proveedor.service';
import Swal from 'sweetalert2';

interface Categoria {
  idCategoria: number;
  nombre: string;
  color?: string;
  icono?: string;
}

interface UnidadMedida {
  idUnidad: number;
  nombre: string;
  abreviatura: string;
}

interface Product {
  idProducto?: number;
  articulo: string;
  descripcion?: string;
  precio: number;
  unidad: number;
  codigoBarras?: string;
  foto?: string;
  categoria?: Categoria;
  unidadMedida?: UnidadMedida;
  marca?: string;
  modelo?: string;
  tipoProducto?: string;
  longitud?: number;
  grosor?: number;
  costoCompra?: number;
}

interface DashboardStats {
  totalProductos: number;
  productosBajos: number;
  conExistencias: number;
  sinExistencias: number;
  categorias: number;
  valorTotal: number;
}

@Component({
  selector: 'app-product-list',
  standalone: true,
  imports: [CommonModule, FormsModule, ProductFormComponent, PageSizeComponent, PagerComponent, PaginarPipe],
  templateUrl: './product-list.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './product-list.component.css', '../../../shared/components/formato-usuarios.css']
})
export class ProductListComponent implements OnInit, OnDestroy {
  private productSvc = inject(ProductService);
  readonly puedeEditar = inject(AuthService).canEdit();
  private categoriaSvc = inject(CategoriaService);
  private unidadSvc = inject(UnidadMedidaService);
  private existingSvc = inject(ExistingService);
  private proveedorSvc = inject(ProveedorService);
  private ppSvc = inject(ProductoProveedorService);

  products = signal<Product[]>([]);
  filteredProducts = signal<Product[]>([]);
  loading = signal(false);
  loadingCatalogs = signal(false);

  searchTerm = '';
  selectedCategory = 'Todas';
  selectedUnidad = 'Todas';
  private searchSubject = new Subject<string>();
  private destroy$ = new Subject<void>();

  categoriasDB = signal<Categoria[]>([]);
  unidadesDB = signal<UnidadMedida[]>([]);

  showForm = signal(false);
  selectedProduct: Product | null = null;
  isEditMode = false;

  stats = signal<DashboardStats>({
    totalProductos: 0,
    productosBajos: 0,
    conExistencias: 0,
    sinExistencias: 0,
    categorias: 0,
    valorTotal: 0
  });

  pagina = signal(1);
  tamano = signal(10);

  private categoriaColorCache = new Map<string, string>();
  private categoriaIconCache = new Map<string, string>();

  ngOnInit(): void {
    this.setupSearchDebounce();
    this.loadCatalogs();
    this.loadProducts();
    this.cargarMinimos();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private setupSearchDebounce(): void {
    this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      takeUntil(this.destroy$)
    ).subscribe(() => {
      this.applyFilters();
    });
  }

  onSearchInput(): void {
    this.searchSubject.next(this.searchTerm);
  }

  private loadCatalogs(): void {
    this.loadingCatalogs.set(true);

    Promise.all([
      this.categoriaSvc.getAll().toPromise(),
      this.unidadSvc.getAll().toPromise()
    ]).then(([categorias, unidades]) => {
      if (categorias) {
        this.categoriasDB.set(categorias);
        this.buildCategoryCache(categorias);
      }
      if (unidades) this.unidadesDB.set(unidades);
    }).catch(error => {
      console.error('Error loading catalogs:', error);
      Swal.fire({
        icon: 'warning',
        title: 'Error al cargar catálogos',
        text: 'No se pudieron cargar las categorías o unidades de medida'
      });
    }).finally(() => {
      this.loadingCatalogs.set(false);
    });
  }

  private buildCategoryCache(categorias: Categoria[]): void {
    categorias.forEach(cat => {
      if (cat.nombre) {
        this.categoriaColorCache.set(cat.nombre, cat.color || '#6b7280');
        this.categoriaIconCache.set(cat.nombre, cat.icono || 'fa-box');
      }
    });
  }

  loadProducts(): void {
    this.loading.set(true);
    this.productSvc.getAll()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data: Product[]) => {
          this.products.set(data);
          this.calculateStats(data);
          this.applyFilters();
        },
        error: (error) => {
          console.error('Error loading products:', error);
          Swal.fire({
            icon: 'error',
            title: 'Error al cargar productos',
            text: 'No se pudieron cargar los productos. Verifica la conexión.'
          });
        }
      });
  }

  private calculateStats(products: Product[]): void {
    const categoriasSet = new Set<string>();
    let valorTotal = 0;
    let productosBajos = 0;

    products.forEach(p => {
      valorTotal += (p.precio || 0) * (p.unidad || 0);

      if ((p.unidad || 0) <= 0 || (p.unidad || 0) < (this.minimos()[p.idProducto ?? -1] ?? 5)) {
        productosBajos++;
      }

      if (p.categoria?.nombre) {
        categoriasSet.add(p.categoria.nombre);
      }
    });

    this.stats.set({
      totalProductos: products.length,
      productosBajos,
      conExistencias: products.filter(p => (p.unidad || 0) > 0).length,
      sinExistencias: products.filter(p => (p.unidad || 0) <= 0).length,
      categorias: categoriasSet.size,
      valorTotal
    });
  }

  applyFilters(): void {
    let filtered = [...this.products()];

    if (this.selectedCategory !== 'Todas') {
      filtered = filtered.filter(p => p.categoria?.nombre === this.selectedCategory);
    }

    if (this.selectedUnidad !== 'Todas') {
      filtered = filtered.filter(p => p.unidadMedida?.nombre === this.selectedUnidad);
    }

    const searchTermLower = this.searchTerm.toLowerCase().trim();
    if (searchTermLower) {
      filtered = filtered.filter(p =>
        p.articulo?.toLowerCase().includes(searchTermLower) ||
        p.descripcion?.toLowerCase().includes(searchTermLower) ||
        p.codigoBarras?.toLowerCase().includes(searchTermLower) ||
        p.categoria?.nombre?.toLowerCase().includes(searchTermLower) ||
        p.marca?.toLowerCase().includes(searchTermLower) ||
        p.modelo?.toLowerCase().includes(searchTermLower) ||
        p.tipoProducto?.toLowerCase().includes(searchTermLower)
      );
    }

    this.filteredProducts.set(filtered);
    this.pagina.set(1);
  }

  getCategoriaNombre(product: Product): string {
    return product.categoria?.nombre || '—';
  }

  getCategoriaColor(product: Product): string {
    if (!product.categoria?.nombre) return '#6b7280';
    return this.categoriaColorCache.get(product.categoria.nombre) || product.categoria.color || '#6b7280';
  }

  getCategoriaIcono(product: Product): string {
    if (!product.categoria?.nombre) return 'fa-box';
    return this.categoriaIconCache.get(product.categoria.nombre) || product.categoria.icono || 'fa-box';
  }

  getUnidadNombre(product: Product): string {
    return product.unidadMedida?.abreviatura || product.unidadMedida?.nombre || '—';
  }

  minimos = signal<Record<number, number>>({});

  private cargarMinimos(): void {
    this.existingSvc.getAll().subscribe({
      next: (rows: any[]) => {
        const m: Record<number, number> = {};
        (rows ?? []).forEach(r => {
          const id = r?.product?.idProducto;
          if (id != null) m[id] = Number(r.stockMinimo ?? 5);
        });
        this.minimos.set(m);
      },
      error: () => {}
    });
  }

  minimoDe(p: Product): number {
    return this.minimos()[p.idProducto ?? -1] ?? 5;
  }

  nivel(p: Product): 'critico' | 'medio' | 'ok' {
    const s = p.unidad ?? 0, min = this.minimoDe(p);
    if (s <= 0 || s < min) return 'critico';
    if (s <= min * 1.5) return 'medio';
    return 'ok';
  }

  getStockClass(p: Product): string {
    const n = this.nivel(p);
    return n === 'critico' ? 'stock-cero' : n === 'medio' ? 'stock-bajo' : 'stock-ok';
  }

  ppProducto = signal<Product | null>(null);
  ppLista = signal<ProductoProveedor[]>([]);
  ppProveedores = signal<any[]>([]);
  ppProveedorId: number | null = null;
  ppPrecio: number | null = null;
  ppGuardando = signal(false);

  abrirProveedores(p: Product): void {
    this.ppProducto.set(p);
    this.ppProveedorId = null;
    this.ppPrecio = null;
    this.cargarPP();
    this.proveedorSvc.getAll().subscribe({ next: d => this.ppProveedores.set(d ?? []), error: () => {} });
  }

  private cargarPP(): void {
    const id = this.ppProducto()?.idProducto;
    if (id == null) return;
    this.ppSvc.listar(id).subscribe({ next: d => this.ppLista.set(d ?? []), error: () => this.ppLista.set([]) });
  }

  cerrarProveedores(): void { this.ppProducto.set(null); }

  editarPP(r: ProductoProveedor): void {
    this.ppProveedorId = r.proveedor.idProveedor;
    this.ppPrecio = r.precioCompra;
  }

  guardarPP(): void {
    const id = this.ppProducto()?.idProducto;
    if (id == null || this.ppProveedorId == null || this.ppPrecio == null || this.ppPrecio < 0) {
      Swal.fire('Datos incompletos', 'Elige un proveedor e indica el precio de compra.', 'warning');
      return;
    }
    this.ppGuardando.set(true);
    this.ppSvc.guardar(id, Number(this.ppProveedorId), Number(this.ppPrecio))
      .pipe(finalize(() => this.ppGuardando.set(false)))
      .subscribe({
        next: () => { this.ppProveedorId = null; this.ppPrecio = null; this.cargarPP(); },
        error: e => Swal.fire('No se pudo guardar', (typeof e?.error === 'string' ? e.error : e?.error?.message) || 'Inténtalo de nuevo.', 'error')
      });
  }

  async quitarPP(r: ProductoProveedor): Promise<void> {
    const ok = await Swal.fire({ title: '¿Quitar proveedor?', text: r.proveedor.empresa, icon: 'warning', showCancelButton: true, confirmButtonText: 'Quitar', cancelButtonText: 'Cancelar' });
    if (!ok.isConfirmed) return;
    this.ppSvc.eliminar(r.id).subscribe({ next: () => this.cargarPP(), error: () => Swal.fire('Error', 'No se pudo quitar.', 'error') });
  }

  whatsappPP(r: ProductoProveedor): void {
    const tel = (r.proveedor.telefono ?? '').replace(/\D/g, '');
    if (!tel) { Swal.fire('Sin teléfono', 'Este proveedor no tiene teléfono registrado.', 'info'); return; }
    const num = tel.length <= 8 ? '591' + tel : tel;
    const msg = `Hola ${r.proveedor.contacto || r.proveedor.empresa}, consulto por el producto "${r.producto.articulo}". ¿Tiene disponibilidad y precio actual?`;
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, '_blank');
  }

  precioMin(): number | null {
    const l = this.ppLista();
    return l.length ? Math.min(...l.map(x => Number(x.precioCompra))) : null;
  }

  histProducto = signal<Product | null>(null);
  histLista = signal<HistorialPrecio[]>([]);
  histCargando = signal(false);

  abrirHistorial(p: Product): void {
    this.histProducto.set(p);
    this.histLista.set([]);
    this.histCargando.set(true);
    this.ppSvc.historial(p.idProducto)
      .pipe(finalize(() => this.histCargando.set(false)))
      .subscribe({ next: d => this.histLista.set(d ?? []), error: () => this.histLista.set([]) });
  }

  cerrarHistorial(): void { this.histProducto.set(null); }

  formatCurrency(value: number): string {
    return new Intl.NumberFormat('es-BO', {
      style: 'currency',
      currency: 'BOB',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value || 0);
  }

  formatNumber(value: number): string {
    return new Intl.NumberFormat('es-BO').format(value || 0);
  }

  openNew(): void {
    this.selectedProduct = null;
    this.isEditMode = false;
    this.showForm.set(true);
  }

  openEdit(product: Product): void {
    console.log('Abriendo edición para producto:', product);
    this.selectedProduct = JSON.parse(JSON.stringify(product));
    this.isEditMode = true;
    this.showForm.set(true);
  }

  closeForm(): void {
    this.showForm.set(false);
    this.selectedProduct = null;
  }

  onProductSaved(): void {
    this.closeForm();
    this.loadProducts();
  }

  async deleteProduct(product: Product): Promise<void> {
    const result = await Swal.fire({
      title: '¿Eliminar producto?',
      html: `¿Seguro que deseas eliminar <b>${product.articulo}</b>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'Eliminar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true
    });

    if (result.isConfirmed && product.idProducto) {
      this.loading.set(true);
      this.productSvc.delete(product.idProducto)
        .pipe(finalize(() => this.loading.set(false)))
        .subscribe({
          next: () => {
            Swal.fire({
              icon: 'success',
              title: 'Eliminado',
              text: 'El producto ha sido eliminado correctamente',
              timer: 1500,
              showConfirmButton: false
            });
            this.loadProducts();
          },
          error: (error) => {
            console.error('Error deleting product:', error);
            Swal.fire({
              icon: 'error',
              title: 'Error al eliminar',
              text: error?.error?.message || 'No se pudo eliminar el producto'
            });
          }
        });
    }
  }

  changeStock(product: Product, delta: number): void {
    if (!product.idProducto) return;

    const currentStock = product.unidad || 0;
    const newStock = Math.max(0, currentStock + delta);

    if (currentStock === newStock && delta < 0) return; // No puede ser negativo

    const updatedProduct = {
      ...product,
      unidad: newStock,
      categoria: product.categoria?.idCategoria,
      unidadMedida: product.unidadMedida?.idUnidad
    };

    this.productSvc.update(product.idProducto, updatedProduct)
      .subscribe({
        next: () => {
          const updatedProducts = this.products().map(p =>
            p.idProducto === product.idProducto ? { ...p, unidad: newStock } : p
          );
          this.products.set(updatedProducts);
          this.calculateStats(updatedProducts);
          this.applyFilters();
        },
        error: (error) => {
          console.error('Error updating stock:', error);
          Swal.fire({
            icon: 'error',
            title: 'Error al actualizar stock',
            text: error?.error?.message || 'No se pudo actualizar el stock',
            toast: true,
            position: 'top-end',
            showConfirmButton: false,
            timer: 3000
          });
        }
      });
  }

  exportToCSV(): void {
    const products = this.filteredProducts();
    if (products.length === 0) {
      Swal.fire('Sin datos', 'No hay productos para exportar', 'warning');
      return;
    }

    const headers = ['ID', 'Artículo', 'Descripción', 'Categoría', 'Unidad', 'Marca', 'Modelo', 'Tipo', 'Costo compra', 'Precio', 'Stock', 'Código Barras'];
    const csvData = products.map(p => [
      p.idProducto,
      p.articulo,
      p.descripcion || '',
      p.categoria?.nombre || '',
      this.getUnidadNombre(p),
      p.marca || '',
      p.modelo || '',
      p.tipoProducto || '',
      p.costoCompra ?? '',
      p.precio,
      p.unidad,
      p.codigoBarras || ''
    ]);

    const csvContent = [headers, ...csvData]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `productos_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    Swal.fire({
      icon: 'success',
      title: 'Exportado',
      text: `${products.length} productos exportados correctamente`,
      timer: 1500,
      showConfirmButton: false
    });
  }
}

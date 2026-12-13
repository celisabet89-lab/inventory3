import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import Swal from 'sweetalert2';
import { ReportsService } from '../services/report.service';
import {
  DatosReporte, FiltrosReporte, REPORTES, TipoReporte, construirReporte, infoDe,
  hoyISO, primerDiaMesISO, opcionesContraparte, opcionesFormaPago
} from '../services/report.builders';
import { exportarExcel, exportarPdf } from '../../../shared/exportar/exportar.util';

@Component({
  selector: 'app-report-generator',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './report-generator.component.html',
  styleUrls: ['../../../shared/onu-pantalla.css', './report-generator.component.css']
})
export class ReportGeneratorComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private reportes = inject(ReportsService);

  readonly lista = REPORTES;

  readonly iconos: Record<TipoReporte, string> = {
    COBRANZAS: 'fa-hand-holding-dollar', VENTAS: 'fa-cart-shopping', INGRESOS: 'fa-sack-dollar', COBROS: 'fa-receipt',
    PAGOS: 'fa-money-bill-transfer', USUARIOS: 'fa-users', CLIENTES: 'fa-user-tie',
    PRODUCTOS: 'fa-boxes-stacked', PROVEEDORES: 'fa-truck', ONUS: 'fa-wifi',
    MATERIALES: 'fa-toolbox', CLIENTES_ONU: 'fa-user-group', ONUS_MANTENIMIENTO: 'fa-screwdriver-wrench',
    STOCK: 'fa-warehouse', ALERTAS: 'fa-bell'
  };

  tipo: TipoReporte = (this.route.snapshot.data['reporte'] as TipoReporte) ?? 'COBRANZAS';

  constructor() {
    this.fechasPorDefecto();
  }

  private fechasPorDefecto(): void {
    const i = this.info;
    this.filtros.desde = i.esListado || i.soloHasta ? '' : primerDiaMesISO();
    this.filtros.hasta = i.esListado ? '' : hoyISO();
  }
  formato: 'PDF' | 'EXCEL' = 'PDF';

  filtros: FiltrosReporte = {
    desde: '',
    hasta: '',
    contraparte: '',
    formaPago: '',
    palabra: ''
  };

  datos: DatosReporte = { movs: [], cobros: [], pagos: [] };
  contrapartes: string[] = [];
  formasPago: string[] = [];
  cargando = false;

  get info() {
    return infoDe(this.tipo);
  }

  get resumenFiltros(): string {
    const i = this.info;
    const partes: string[] = [];
    const rango = (this.filtros.desde || this.filtros.hasta)
      ? `${this.filtros.desde || 'inicio'} a ${this.filtros.hasta || 'hoy'}` : 'todas las fechas';
    if (i.esListado) partes.push(i.conFecha ? `Registro: ${rango}` : 'Listado completo');
    else if (i.soloHasta) partes.push(`Deudas hasta ${this.filtros.hasta || 'hoy'}`);
    else partes.push(rango);
    partes.push(`${i.etiquetaContraparte}: ${this.filtros.contraparte || 'Todos'}`);
    if (!i.esListado) partes.push(`Pago: ${this.filtros.formaPago || 'Todas'}`);
    const palabra = (this.filtros.palabra ?? '').trim();
    if (i.usaPalabra && palabra) partes.push(`Texto: "${palabra}"`);
    return partes.join('  ·  ');
  }

  ngOnInit(): void {
    this.cargarDatos();
  }

  elegir(tipo: TipoReporte): void {
    this.tipo = tipo;
    this.filtros.contraparte = '';
    this.filtros.formaPago = '';
    this.filtros.palabra = '';
    this.fechasPorDefecto();
    this.actualizarOpciones();
  }

  private cargarDatos(despues?: () => void): void {
    this.cargando = true;
    this.reportes.cargar().subscribe({
      next: datos => {
        this.datos = datos;
        this.actualizarOpciones();
        this.cargando = false;
        despues?.();
      },
      error: () => {
        this.cargando = false;
        Swal.fire('Error', 'No se pudieron cargar los datos.', 'error');
      }
    });
  }

  private actualizarOpciones(): void {
    this.contrapartes = opcionesContraparte(this.tipo, this.datos);
    this.formasPago = opcionesFormaPago(this.datos);
  }

  generarComo(formato: 'PDF' | 'EXCEL'): void {
    if (this.cargando) return;
    this.formato = formato;
    this.generar();
  }

  limpiarFiltros(): void {
    this.filtros.contraparte = '';
    this.filtros.formaPago = '';
    this.filtros.palabra = '';
    this.fechasPorDefecto();
  }

  generar(): void {
    if (this.filtros.desde && this.filtros.hasta && this.filtros.desde > this.filtros.hasta && !this.info.soloHasta) {
      Swal.fire('Período inválido', 'La fecha inicial no puede ser posterior a la final.', 'warning');
      return;
    }
    // Se vuelven a pedir los datos para que el reporte salga actualizado.
    this.cargarDatos(() => this.emitir());
  }

  private emitir(): void {
    const tabla = construirReporte(this.tipo, this.datos, this.filtros);

    if (!tabla.filas.length) {
      Swal.fire('Sin datos', 'No hay registros para los filtros seleccionados.', 'info');
      return;
    }

    if (this.formato === 'EXCEL') {
      const nombre = `${tabla.titulo.replace(/\s+/g, '_')}_${this.filtros.hasta || hoyISO()}`;
      exportarExcel(tabla, nombre);
    } else if (!exportarPdf(tabla)) {
      Swal.fire('Ventana bloqueada', 'Permite las ventanas emergentes para ver el PDF.', 'warning');
    }
  }
}

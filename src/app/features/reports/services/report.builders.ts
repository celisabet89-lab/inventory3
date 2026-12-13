import { TablaExportable, Celda } from '../../../shared/exportar/exportar.util';
import { construirDocumentos, Documento, esRegistroActivo } from '../../../shared/documento/documento.mode';
import { Cobro } from '../../cobro/service/cobro.service';
import { Pago } from '../../pago/service/pago.service';

export type TipoReporte =
  | 'COBRANZAS' | 'VENTAS' | 'INGRESOS' | 'COBROS' | 'PAGOS'
  | 'USUARIOS' | 'CLIENTES' | 'PRODUCTOS' | 'PROVEEDORES' | 'ONUS'
  | 'MATERIALES' | 'CLIENTES_ONU' | 'ONUS_MANTENIMIENTO' | 'STOCK' | 'ALERTAS';

export interface DatosReporte {
  movs: any[];
  cobros: Cobro[];
  pagos: Pago[];
  usuarios?: any[];
  clientes?: any[];
  productos?: any[];
  proveedores?: any[];
  onus?: any[];
  existencias?: any[];
  materiales?: any[];
  clientesOnu?: any[];
  alertas?: any[];
}

export interface FiltrosReporte {
  desde: string;
  hasta: string;
  contraparte: string;
  formaPago: string;
  palabra: string;
}
export interface InfoReporte {
  tipo: TipoReporte;
  titulo: string;
  etiquetaContraparte: string;
  tituloDatos?: string;
  esListado?: boolean;
  etiquetaPalabra?: string;
  soloHasta?: boolean;
  usaPalabra?: boolean;
  conFecha?: boolean;
}

export const REPORTES: InfoReporte[] = [
  { tipo: 'COBRANZAS', titulo: 'Reporte Cobranzas Pendientes', etiquetaContraparte: 'Cliente', soloHasta: true },
  { tipo: 'VENTAS', titulo: 'Reporte de Ventas', etiquetaContraparte: 'Cliente' },
  { tipo: 'INGRESOS', titulo: 'Reporte de Ingresos', etiquetaContraparte: 'Cliente' },
  { tipo: 'COBROS', titulo: 'Reporte de Cobros', etiquetaContraparte: 'Cliente' },
  { tipo: 'PAGOS', titulo: 'Reporte de Pagos', etiquetaContraparte: 'Proveedor' },
  { tipo: 'USUARIOS', titulo: 'Reporte de Usuarios', etiquetaContraparte: 'Rol', tituloDatos: 'Datos Usuario', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar (nombre, correo, CI):' },
  { tipo: 'CLIENTES', conFecha: true, titulo: 'Reporte de Clientes', etiquetaContraparte: 'Estado', tituloDatos: 'Datos Cliente', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar (nombre, CI, zona):' },
  { tipo: 'PRODUCTOS', conFecha: true, titulo: 'Reporte de Productos', etiquetaContraparte: 'Categoría', tituloDatos: 'Datos Producto', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar producto:' },
  { tipo: 'PROVEEDORES', conFecha: true, titulo: 'Reporte de Proveedores', etiquetaContraparte: 'Estado', tituloDatos: 'Datos Proveedor', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar (empresa, contacto, NIT):' },
  { tipo: 'ONUS', conFecha: true, titulo: 'Reporte de ONUs', etiquetaContraparte: 'Estado', tituloDatos: 'Datos ONU', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar (serial, MAC, cliente):' },
  { tipo: 'ONUS_MANTENIMIENTO', conFecha: true, titulo: 'Reporte de ONUs en Mantenimiento', etiquetaContraparte: 'Estado', tituloDatos: 'Datos ONU', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar (serial, MAC, diagnóstico):' },
  { tipo: 'CLIENTES_ONU', conFecha: true, titulo: 'Reporte de Clientes ONU', etiquetaContraparte: 'Tipo de cliente', tituloDatos: 'Datos Cliente ONU', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar (nombre, CI, contrato):' },
  { tipo: 'MATERIALES', conFecha: true, titulo: 'Reporte de Materiales de Técnicos', etiquetaContraparte: 'Técnico', tituloDatos: 'Datos Materiales', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar (material, destino, estado):' },
  { tipo: 'STOCK', conFecha: true, titulo: 'Reporte de Stock', etiquetaContraparte: 'Estado de stock', tituloDatos: 'Datos Stock', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar producto o categoría:' },
  { tipo: 'ALERTAS', conFecha: true, titulo: 'Reporte de Alertas de Stock', etiquetaContraparte: 'Estado', tituloDatos: 'Datos Alerta', esListado: true, usaPalabra: true, etiquetaPalabra: 'Buscar producto:' }
];

export function infoDe(tipo: TipoReporte): InfoReporte {
  return REPORTES.find(r => r.tipo === tipo) ?? REPORTES[0];
}
const dosDigitos = (n: number) => String(n).padStart(2, '0');

function isoLocal(d: Date): string {
  return `${d.getFullYear()}-${dosDigitos(d.getMonth() + 1)}-${dosDigitos(d.getDate())}`;
}

export function hoyISO(): string {
  return isoLocal(new Date());
}

export function primerDiaMesISO(): string {
  const h = new Date();
  return isoLocal(new Date(h.getFullYear(), h.getMonth(), 1));
}

export function etiquetaPeriodo(f: FiltrosReporte, soloHasta = false): string {
  if (soloHasta) return `HASTA ${dia(f.hasta) || 'HOY'}`;
  if (f.desde && f.hasta) return f.desde === f.hasta ? dia(f.desde) : `${dia(f.desde)} - ${dia(f.hasta)}`;
  if (f.desde) return `DESDE ${dia(f.desde)}`;
  if (f.hasta) return `HASTA ${dia(f.hasta)}`;
  return 'TODO EL PERIODO';
}

function enPeriodo(fecha: string | undefined, f: FiltrosReporte, soloHasta = false): boolean {
  if (!fecha) return true;
  const d = String(fecha).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return true;
  if (f.hasta && d > f.hasta) return false;
  return soloHasta || !f.desde || d >= f.desde;
}

function enRango(fecha: string | undefined | null, f: FiltrosReporte): boolean {
  if (!f.desde && !f.hasta) return true;
  const d = String(fecha ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return (!f.hasta || d <= f.hasta) && (!f.desde || d >= f.desde);
}

export function dia(fecha?: string): string {
  if (!fecha) return '';
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha));
  if (soloFecha) return `${soloFecha[3]}/${soloFecha[2]}/${soloFecha[1]}`;
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return String(fecha);
  return new Intl.DateTimeFormat('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

const redondear = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const suma = (valores: number[]) => redondear(valores.reduce((s, v) => s + v, 0));
const moneda = (n: number) =>
  new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'BOB', minimumFractionDigits: 2 }).format(n || 0);

const esSalida = (m: any) => String(m.tipo ?? m.tipoMovimiento ?? '').toUpperCase() === 'SALIDA';
const esActivo = (m: any) => !m.estadoMovimiento || String(m.estadoMovimiento).toUpperCase() === 'ACTIVO';
const contrapartesDe = (m: any) => m.responsable ?? m.clienteNombre ?? m.proveedorNombre ?? 'Sin registrar';

const estadoTexto = (e: string) => (e === 'PAGADO' ? 'Pagado' : e === 'PARCIAL' ? 'Parcial' : 'Pendiente');

export function ventasDe(d: DatosReporte): Documento[] {
  return construirDocumentos(d.movs, 'SALIDA', d.cobros.map(c => ({ codigo: c.codigoVenta, monto: c.monto, estado: c.estado })));
}

export function comprasDe(d: DatosReporte): Documento[] {
  return construirDocumentos(d.movs, 'ENTRADA', d.pagos.map(p => ({ codigo: p.codigoCompra, monto: p.monto, estado: p.estado })));
}
export function opcionesContraparte(tipo: TipoReporte, d: DatosReporte): string[] {
  if (infoDe(tipo).esListado) {
    const valores = listado(tipo, d).map(r => String(r.filtro)).filter(Boolean);
    return Array.from(new Set(valores)).sort((a, b) => a.localeCompare(b, 'es'));
  }
  const docs = infoDe(tipo).etiquetaContraparte === 'Proveedor' ? comprasDe(d) : ventasDe(d);
  return Array.from(new Set(docs.map(x => x.contraparte))).sort((a, b) => a.localeCompare(b, 'es'));
}

export function opcionesFormaPago(d: DatosReporte): string[] {
  const todas = [
    ...d.cobros.map(c => c.formaPago),
    ...d.pagos.map(p => p.formaPago),
    ...d.movs.map(m => m.formaPago)
  ].filter(Boolean);
  return Array.from(new Set(todas)).sort((a, b) => a.localeCompare(b, 'es'));
}
export function construirReporte(tipo: TipoReporte, d: DatosReporte, f: FiltrosReporte): TablaExportable {
  switch (tipo) {
    case 'VENTAS': return reporteVentas(d, f);
    case 'INGRESOS': return reporteIngresos(d, f);
    case 'COBROS': return reporteRegistros(d, f, 'COBROS');
    case 'PAGOS': return reporteRegistros(d, f, 'PAGOS');
    case 'USUARIOS': case 'CLIENTES': case 'PRODUCTOS': case 'PROVEEDORES': case 'ONUS':
    case 'ONUS_MANTENIMIENTO': case 'CLIENTES_ONU': case 'MATERIALES': case 'STOCK': case 'ALERTAS':
      return reporteListado(tipo, d, f);
    default: return reporteCobranzas(d, f);
  }
}

function pasaFiltros(contraparte: string, forma: string, f: FiltrosReporte): boolean {
  if (f.contraparte && contraparte !== f.contraparte) return false;
  if (f.formaPago && forma !== f.formaPago) return false;
  return true;
}

function reporteCobranzas(d: DatosReporte, f: FiltrosReporte): TablaExportable {
  const hoy = Date.now();
  const filas = ventasDe(d)
    .filter(v => v.saldo > 0.01 && enPeriodo(v.fecha, f, true) && pasaFiltros(v.contraparte, v.formaPago, f))
    .sort((a, b) => a.contraparte.localeCompare(b.contraparte, 'es') || String(a.fecha).localeCompare(String(b.fecha)));

  const dias = (v: Documento) => {
    const t = new Date(v.fecha ?? '').getTime();
    return Number.isNaN(t) ? 0 : Math.max(0, Math.floor((hoy - t) / 86400000));
  };

  const clientes = new Set(filas.map(v => v.contraparte)).size;
  const vencido = suma(filas.filter(v => dias(v) > 30).map(v => v.saldo));

  return {
    titulo: 'Reporte Cobranzas Pendientes',
    subtitulo: [etiquetaPeriodo(f, true)],
    resumen: [
      { etiqueta: 'Clientes con deuda', valor: String(clientes) },
      { etiqueta: 'Saldo mayor a 30 días', valor: moneda(vencido) }
    ],
    columnas: ['Cliente', 'Venta', 'Fecha', 'Días', 'Total', 'Cobrado', 'Saldo', 'Estado'],
    columnasNumericas: [3, 4, 5, 6],
    columnasEnteras: [3],
    filas: filas.map(v => [v.contraparte, v.codigo, dia(v.fecha), dias(v), redondear(v.total), redondear(v.pagado), redondear(v.saldo), estadoTexto(v.estadoPago)]),
    totales: ['TOTAL', '', '', '', suma(filas.map(v => v.total)), suma(filas.map(v => v.pagado)), suma(filas.map(v => v.saldo)), '']
  };
}

function reporteVentas(d: DatosReporte, f: FiltrosReporte): TablaExportable {
  const filas = ventasDe(d)
    .filter(v => enPeriodo(v.fecha, f) && pasaFiltros(v.contraparte, v.formaPago, f))
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

  const anuladas = new Set(
    d.movs
      .filter(m => esSalida(m) && !esActivo(m) && m.codigo && enPeriodo(m.fecha, f) && (!f.contraparte || contrapartesDe(m) === f.contraparte))
      .map(m => String(m.codigo))
  ).size;

  return {
    titulo: 'Reporte de Ventas',
    subtitulo: [etiquetaPeriodo(f)],
    resumen: [
      { etiqueta: 'Ventas', valor: String(filas.length) },
      { etiqueta: 'Ventas anuladas (no incluidas)', valor: String(anuladas) }
    ],
    columnas: ['Cliente', 'Fecha', 'Venta', 'Productos', 'Total', 'Cobrado', 'Saldo', 'Estado'],
    columnasNumericas: [4, 5, 6],
    filas: filas.map(v => [
      v.contraparte, dia(v.fecha), v.codigo,
      v.productos.map(p => `${p.cantidad} x ${p.articulo}`).join(', '),
      redondear(v.total), redondear(v.pagado), redondear(v.saldo), estadoTexto(v.estadoPago)
    ]),
    totales: ['TOTAL', '', '', '', suma(filas.map(v => v.total)), suma(filas.map(v => v.pagado)), suma(filas.map(v => v.saldo)), '']
  };
}

function reporteIngresos(d: DatosReporte, f: FiltrosReporte): TablaExportable {
  const ventas = ventasDe(d);
  const nombreVenta = new Map(ventas.map(v => [v.codigo, v.contraparte]));
  const conCobros = new Set(d.cobros.filter(esRegistroActivo).map(c => String(c.codigoVenta).trim()));

  const ingresos: { fecha?: string; cliente: string; codigo: string; forma: string; tipo: string; monto: number }[] = [];

  d.cobros.filter(esRegistroActivo).forEach(c =>
    ingresos.push({
      fecha: c.fecha,
      cliente: c.clienteNombre ?? nombreVenta.get(String(c.codigoVenta).trim()) ?? 'Sin registrar',
      codigo: c.codigoVenta,
      forma: c.formaPago,
      tipo: 'Cobro',
      monto: Number(c.monto) || 0
    })
  );
  ventas
    .filter(v => v.pagado > 0 && !conCobros.has(v.codigo))
    .forEach(v =>
      ingresos.push({ fecha: v.fecha, cliente: v.contraparte, codigo: v.codigo, forma: v.formaPago, tipo: 'Contado', monto: v.pagado })
    );

  const filas = ingresos
    .filter(i => enPeriodo(i.fecha, f) && pasaFiltros(i.cliente, i.forma, f))
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

  const porForma = new Map<string, number>();
  filas.forEach(i => porForma.set(i.forma, (porForma.get(i.forma) ?? 0) + i.monto));

  return {
    titulo: 'Reporte de Ingresos',
    subtitulo: [etiquetaPeriodo(f)],
    resumen: Array.from(porForma.entries()).map(([forma, total]) => ({ etiqueta: forma, valor: moneda(total) })),
    columnas: ['Fecha', 'Cliente', 'Venta', 'Forma de pago', 'Tipo', 'Monto'],
    columnasNumericas: [5],
    filas: filas.map(i => [dia(i.fecha), i.cliente, i.codigo, i.forma, i.tipo, redondear(i.monto)]),
    totales: ['TOTAL', '', '', '', '', suma(filas.map(i => i.monto))]
  };
}

function reporteRegistros(d: DatosReporte, f: FiltrosReporte, modo: 'COBROS' | 'PAGOS'): TablaExportable {
  const esCobro = modo === 'COBROS';
  const nombres = new Map((esCobro ? ventasDe(d) : comprasDe(d)).map(x => [x.codigo, x.contraparte]));

  const registros = (esCobro ? d.cobros : d.pagos).map((r: any) => {
    const codigo = String(esCobro ? r.codigoVenta : r.codigoCompra).trim();
    return {
      fecha: r.fecha as string | undefined,
      nombre: (esCobro ? r.clienteNombre : r.proveedorNombre) ?? nombres.get(codigo) ?? 'Sin registrar',
      codigo,
      forma: r.formaPago as string,
      activo: esRegistroActivo(r),
      obs: (r.observaciones as string) ?? '',
      monto: Number(r.monto) || 0
    };
  });

  const filas = registros
    .filter(r => enPeriodo(r.fecha, f) && pasaFiltros(r.nombre, r.forma, f))
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));

  const activos = filas.filter(r => r.activo);

  return {
    titulo: esCobro ? 'Reporte de Cobros' : 'Reporte de Pagos',
    subtitulo: [etiquetaPeriodo(f)],
    resumen: [
      { etiqueta: esCobro ? 'Cobros vigentes' : 'Pagos vigentes', valor: String(activos.length) },
      { etiqueta: 'Anulados (no suman)', valor: String(filas.length - activos.length) }
    ],
    columnas: ['Fecha', esCobro ? 'Cliente' : 'Proveedor', esCobro ? 'Venta' : 'Compra', 'Forma de pago', 'Estado', 'Observaciones', 'Monto'],
    columnasNumericas: [6],
    filas: filas.map(r => [dia(r.fecha), r.nombre, r.codigo, r.forma, r.activo ? 'Vigente' : 'Anulado', r.obs, redondear(r.monto)]),
    totales: ['TOTAL VIGENTE', '', '', '', '', '', suma(activos.map(r => r.monto))]
  };
}
interface FilaListado {
  filtro: string;
  texto: string;
  fecha?: string;
  celdas: Celda[];
}

const txt = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const nombreCompleto = (a?: string, b?: string) => [a, b].filter(Boolean).join(' ').trim();

function listado(tipo: TipoReporte, d: DatosReporte): FilaListado[] {
  const fila = (filtro: unknown, celdas: Celda[], fecha?: string | null): FilaListado => ({
    filtro: txt(filtro),
    fecha: fecha ? String(fecha) : undefined,
    texto: celdas
      .filter(c => !String(c ?? '').startsWith('__IMAGEN_PRODUCTO__:'))
      .map(txt)
      .join(' ')
      .toLowerCase(),
    celdas
  });

  switch (tipo) {
    case 'USUARIOS':
      return (d.usuarios ?? []).map(u =>
        fila(u.rol?.cargo, [
          nombreCompleto(u.profile?.name, u.profile?.lastName) || 'Sin perfil',
          txt(u.email), txt(u.profile?.ci), txt(u.profile?.telefono), txt(u.profile?.cargo), txt(u.rol?.cargo)
        ])
      );

    case 'CLIENTES':
      return (d.clientes ?? []).map(c =>
        fila(c.estado ?? 'ACTIVO', [
          nombreCompleto(c.nombre, c.apellido), txt(c.ci), txt(c.telefono), txt(c.zona),
          txt(c.lugarVenta?.nombre), txt(c.direccion), txt(c.estado ?? 'ACTIVO'), dia(c.fechaRegistro)
        ], c.fechaRegistro)
      );

    case 'PRODUCTOS': {
      const stock = new Map<number, any>((d.existencias ?? []).map(e => [Number(e.product?.idProducto), e]));
      return (d.productos ?? []).map(p => {
        const e = stock.get(Number(p.idProducto));
        const categoria = typeof p.categoria === 'string' ? p.categoria : p.categoria?.nombre;
        const imagen = p.foto ? `__IMAGEN_PRODUCTO__:${p.foto}` : '';
        return fila(categoria || 'Sin categoría', [
          imagen,
          txt(p.articulo),
          txt(categoria || 'Sin categoría'),
          txt(p.unidadMedida?.abreviatura ?? p.unidadMedida?.nombre),
          redondear(Number(p.precio) || 0),
          e ? Number(e.stockACtual) || 0 : '',
          e ? Number(e.stockMinimo) || 0 : '',
          dia(p.fechaRegistro)
        ], p.fechaRegistro);
      });
    }

    case 'PROVEEDORES':
      return (d.proveedores ?? []).map(p =>
        fila(p.estado ?? 'ACTIVO', [
          txt(p.empresa), txt(p.contacto), txt(p.email), txt(p.ciNit), txt(p.pais),
          txt(p.direccion), txt(p.estado ?? 'ACTIVO'), dia(p.fechaRegistro)
        ], p.fechaRegistro)
      );

    case 'CLIENTES_ONU':
      return (d.clientesOnu ?? []).map(c =>
        fila(c.tipoCliente?.nombre ?? 'Sin tipo', [
          txt(c.numeroContrato), txt(c.nombre), txt(c.ci), txt(c.celular), txt(c.tipoCliente?.nombre ?? 'Sin tipo'),
          txt(c.direccion), txt(c.ubicacion), dia(c.fechaNacimiento ?? undefined), dia(c.fechaRegistro)
        ], c.fechaRegistro)
      );

    case 'MATERIALES':
      return (d.materiales ?? []).map(m =>
        fila(m.tecnicoNombre ?? 'Sin técnico', [
          dia(m.fecha), txt(m.tecnicoNombre), txt(m.producto?.articulo), txt(m.destino),
          Number(m.cantidad) || 0, Number(m.cantidadUsada) || 0, Number(m.cantidadDevuelta) || 0,
          Number(m.pendiente ?? ((m.cantidad || 0) - (m.cantidadUsada || 0) - (m.cantidadDevuelta || 0))) || 0,
          txt(m.estado), txt(m.asignadoPor)
        ], m.fecha)
      );

    case 'STOCK':
      return (d.existencias ?? []).map(e => {
        const actual = Number(e.stockACtual) || 0;
        const minimo = Number(e.stockMinimo) || 0;
        const estado = actual <= 0 ? 'Agotado' : actual <= minimo ? 'Crítico' : actual <= minimo * 1.5 ? 'Bajo' : 'Normal';
        const categoria = typeof e.product?.categoria === 'string' ? e.product.categoria : e.product?.categoria?.nombre;
        return fila(estado, [
          txt(e.product?.articulo), txt(categoria || 'Sin categoría'), actual, minimo,
          redondear(Number(e.product?.precio) || 0), redondear(actual * (Number(e.product?.precio) || 0)), estado,
          dia(e.product?.fechaRegistro)
        ], e.product?.fechaRegistro);
      });

    case 'ALERTAS':
      return (d.alertas ?? []).map(a =>
        fila(a.estado, [
          dia(a.fecha), txt(a.product?.articulo), Number(a.stockActual) || 0, Number(a.stockMinimo) || 0,
          txt(a.estado), txt(a.resultado ?? a.descripcion)
        ], a.fecha)
      );

    case 'ONUS_MANTENIMIENTO':
      return (d.onus ?? [])
        .filter(o => ['Mantenimiento', 'En Reparación', 'Recogido', 'Observado', 'Defectuoso'].includes(o.estado))
        .map(o => fila(o.estado, [
          txt(o.marca), txt(o.modelo), txt(o.serial), txt(o.mac), txt(o.almacen), txt(o.estado), txt(o.observaciones)
        ], o.fechaRegistro));

    default: {
      const clientes = d.clientesOnu ?? [];
      const porContrato = new Map(clientes.filter(c => c.numeroContrato != null).map(c => [String(c.numeroContrato), c]));
      const porNombre = new Map(clientes.map(c => [txt(c.nombre).trim().toLowerCase(), c]));
      return (d.onus ?? []).map(o => {
        const esCliente = txt(o.tipoPortador).toLowerCase() === 'cliente';
        const c = esCliente
          ? porContrato.get(txt(o.contrato)) ?? porNombre.get(txt(o.portador).trim().toLowerCase())
          : undefined;
        const nombre = c?.nombre ?? (esCliente ? txt(o.portador) : '');
        const asignado = !esCliente ? [txt(o.tipoPortador), txt(o.portador)].filter(Boolean).join(': ') : '';
        return fila(o.estado, [
          txt(o.marca), txt(o.modelo), txt(o.serial), txt(o.mac),
          txt(c?.numeroContrato ?? o.contrato), nombre || 'Sin asignar', txt(c?.ci), txt(c?.celular),
          asignado, txt(o.almacen), txt(o.estado)
        ], o.fechaRegistro);
      });
    }
  }
}

const COLUMNAS_LISTADO: Record<string, { columnas: string[]; numericas?: number[]; enteras?: number[] }> = {
  USUARIOS: { columnas: ['Nombre', 'Correo', 'CI', 'Teléfono', 'Cargo', 'Rol'] },
  CLIENTES: { columnas: ['Cliente', 'CI', 'Teléfono', 'Zona', 'Lugar de venta', 'Dirección', 'Estado', 'Registro'] },
  PRODUCTOS: {
    columnas: ['Imagen', 'Producto', 'Categoría', 'U. medida', 'Precio', 'Stock', 'Stock mín.', 'Registro'],
    numericas: [4, 5, 6],
    enteras: [5, 6]
  },
  PROVEEDORES: { columnas: ['Empresa', 'Contacto', 'Correo', 'CI/NIT', 'País', 'Dirección', 'Estado', 'Registro'] },
  ONUS: { columnas: ['Marca', 'Modelo', 'Serial', 'MAC', 'Contrato', 'Cliente ONU', 'CI', 'Celular', 'Asignado a', 'Almacén', 'Estado'] },
  ONUS_MANTENIMIENTO: { columnas: ['Marca', 'Modelo', 'Serial', 'MAC', 'Almacén', 'Estado', 'Observaciones'] },
  CLIENTES_ONU: { columnas: ['Contrato', 'Cliente', 'CI', 'Celular', 'Tipo', 'Dirección', 'Ubicación', 'F. nacimiento', 'Registro'] },
  MATERIALES: {
    columnas: ['Fecha', 'Técnico', 'Material', 'Destino', 'Entregado', 'Usado', 'Devuelto', 'Pendiente', 'Estado', 'Entregó'],
    numericas: [4, 5, 6, 7], enteras: [4, 5, 6, 7]
  },
  STOCK: {
    columnas: ['Producto', 'Categoría', 'Stock', 'Mínimo', 'Precio', 'Valor', 'Estado', 'Registro'],
    numericas: [2, 3, 4, 5], enteras: [2, 3]
  },
  ALERTAS: { columnas: ['Fecha', 'Producto', 'Stock actual', 'Stock mínimo', 'Estado', 'Detalle'], numericas: [2, 3], enteras: [2, 3] }
};

function reporteListado(tipo: TipoReporte, d: DatosReporte, f: FiltrosReporte): TablaExportable {
  const info = infoDe(tipo);
  const config = COLUMNAS_LISTADO[tipo];
  const palabra = (f.palabra ?? '').trim().toLowerCase();
  const buscar = palabra;

  const filas = listado(tipo, d)
    .filter(r => !f.contraparte || r.filtro === f.contraparte)
    .filter(r => !info.conFecha || enRango(r.fecha, f))
    .filter(r => !buscar || r.texto.includes(buscar));

  const resumen = [{ etiqueta: 'Total registros', valor: String(filas.length) }];
  if (tipo === 'MATERIALES') {
    resumen.push({ etiqueta: 'Unidades pendientes', valor: String(filas.reduce((t, r) => t + (Number(r.celdas[7]) || 0), 0)) });
  }
  if (tipo === 'STOCK') {
    resumen.push({ etiqueta: 'Valor del stock', valor: moneda(filas.reduce((t, r) => t + (Number(r.celdas[5]) || 0), 0)) });
  }
  if (tipo === 'PRODUCTOS') {
    const valor = filas.reduce((s, r) => s + (Number(r.celdas[4]) || 0) * (Number(r.celdas[5]) || 0), 0);
    resumen.push({ etiqueta: 'Valor del inventario', valor: moneda(valor) });
  }

  return {
    titulo: info.titulo,
    subtitulo: [
      f.contraparte ? `${info.etiquetaContraparte}: ${f.contraparte}` : 'LISTADO COMPLETO',
      ...(info.conFecha && (f.desde || f.hasta) ? [`REGISTRO: ${etiquetaPeriodo(f)}`] : [])
    ],
    resumen,
    columnas: config.columnas,
    columnasNumericas: config.numericas,
    columnasEnteras: config.enteras,
    filas: filas.map(r => r.celdas)
  };
}

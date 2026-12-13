import {Product} from './product.model';

export interface Onu {
  client: any;
  id?: number;
  marca: string;
  modelo: string;
  serial: string;
  mac: string;
  observaciones?: string;
  estado: 'Disponible' | 'Asignada' | 'Mantenimiento' | 'En Reparación' | 'Instalado' | 'Observado' | 'Recogido' |'Defectuoso';
  contrato?: number;
  codigoQR?: string;
  tipoPortador: string
  portador: string;
  almacen?: string;
  product?: Product;
}

export interface OnuRequest {
  marca: string;
  modelo: string;
  serial: string;
  mac: string;
  observaciones?: string;
  estado: 'Disponible' | 'Asignada' | 'En Reparación';
  contrato?: number;
  codigoQR?: string;
  clienteId?: number;
  productId?: number;
}

export interface ChecklistInstalacion {
  onuEncendida: boolean;
  potenciaOptica: boolean;
  fibraLimpia: boolean;
  internetProbado: boolean;
  wifiConfigurado: boolean;
  clienteConforme: boolean;
}

export const ITEMS_CHECKLIST: { clave: keyof ChecklistInstalacion; texto: string }[] = [
  { clave: 'onuEncendida', texto: 'ONU encendida y con luces correctas' },
  { clave: 'potenciaOptica', texto: 'Potencia óptica dentro de rango' },
  { clave: 'fibraLimpia', texto: 'Conector de fibra limpio y bien ajustado' },
  { clave: 'internetProbado', texto: 'Prueba de internet realizada' },
  { clave: 'wifiConfigurado', texto: 'Wi-Fi configurado' },
  { clave: 'clienteConforme', texto: 'Cliente conforme con la instalación' }
];

export interface Proveedor {
  idProveedor?: number;
  empresa: string;
  pais: string;
  contacto: string;
  email: string;
  telefono?: string;
  ciNit?: string;
  direccion: string;
  estado: 'ACTIVO' | 'INACTIVO';
  observaciones?: string;
  fechaRegistro?: Date;
  profileId?: number;
  lugarVenta?: { idLugarVenta: number; nombre: string } | null;
}

export interface ProveedorRequest {
  empresa: string;
  pais: string;
  contacto: string;
  email: string;
  telefono?: string;
  ciNit?: string;
  direccion: string;
  estado?: 'ACTIVO' | 'INACTIVO';
  observaciones?: string;
  profileId?: number;
  idLugarVenta?: number | null;
}

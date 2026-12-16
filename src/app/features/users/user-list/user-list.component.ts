import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { UserService } from '../services/user.service';
import { UserFormComponent } from '../user-form/user-form.component';
import { PageSizeComponent, PagerComponent } from '../../../shared/components/paginacion/paginacion.component';
import { PaginarPipe } from '../../../shared/pipes/paginar.pipe';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-user-list',
  standalone: true,
  imports: [CommonModule, FormsModule, UserFormComponent, PageSizeComponent, PagerComponent, PaginarPipe],
  templateUrl: './user-list.component.html',
  styleUrls: ['./user-list.component.css']
})
export class UserListComponent implements OnInit {
  private userService = inject(UserService);

  users = signal<any[]>([]);
  filteredUsers = signal<any[]>([]);
  loading = signal(false);
  showForm = signal(false);
  duplicadosOcultos = signal(0);
  selectedUser: number | null = null;
  isEditMode = false;

  pagina = signal(1);
  tamano = signal(10);

  searchTerm = '';
  filtroRol = 'TODOS';
  rolesDisponibles = signal<string[]>([]);

  stats = signal({ total: 0, admins: 0, tecnicos: 0, encargados: 0 });

  ngOnInit(): void {
    this.loadUsers();
  }

  getCargo(user: any): string {
    return (user.rol?.cargo ?? user.profile?.cargo ?? '').trim();
  }

  private normalizar(valor: unknown): string {
    return String(valor ?? '')
      .trim()
      .toLocaleLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
  }

  private normalizarCi(valor: unknown): string {
    return String(valor ?? '').trim().replace(/\D/g, '');
  }

  private eliminarDuplicados(lista: any[]): any[] {
    const unicos: any[] = [];
    const correos = new Set<string>();
    const ciRegistrados = new Set<string>();
    const fichasSinIdentificador = new Set<string>();

    for (const usuario of lista) {
      const correo = this.normalizar(usuario?.email);
      const ci = this.normalizarCi(usuario?.profile?.ci ?? usuario?.ci);
      const correoDuplicado = !!correo && correos.has(correo);
      const ciDuplicado = !!ci && ciRegistrados.has(ci);
      const nombre = this.normalizar(`${usuario?.profile?.name ?? ''} ${usuario?.profile?.lastName ?? ''}`);
      const telefono = String(usuario?.profile?.telefono ?? usuario?.telefono ?? '').replace(/\D/g, '');
      const ficha = nombre && telefono ? `${nombre}|${telefono}` : '';
      const fichaDuplicada = !correo && !ci && !!ficha && fichasSinIdentificador.has(ficha);

      if (correoDuplicado || ciDuplicado || fichaDuplicada) continue;

      unicos.push(usuario);
      if (correo) correos.add(correo);
      if (ci) ciRegistrados.add(ci);
      if (!correo && !ci && ficha) fichasSinIdentificador.add(ficha);
    }

    return unicos;
  }

  loadUsers(): void {
    this.loading.set(true);
    this.userService.getAll().subscribe({
      next: (data: any[]) => {
        const recibidos = data ?? [];
        const usuarios = this.eliminarDuplicados(recibidos);
        this.duplicadosOcultos.set(recibidos.length - usuarios.length);
        this.users.set(usuarios);

        const roles = [...new Set(usuarios.map(user => this.getCargo(user)).filter(cargo => cargo !== ''))];
        this.rolesDisponibles.set(roles);

        this.calcStats(usuarios);
        this.applyFilters();
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  calcStats(users: any[]): void {
    const cargo = (user: any) => this.getCargo(user).toLowerCase();
    this.stats.set({
      total: users.length,
      admins: users.filter(user => cargo(user).includes('admin')).length,
      tecnicos: users.filter(user => cargo(user).includes('tecnico')).length,
      encargados: users.filter(user => cargo(user).includes('encargado')).length
    });
  }

  applyFilters(): void {
    let list = [...this.users()];
    const termino = this.normalizar(this.searchTerm);

    if (termino) {
      list = list.filter(user =>
        this.normalizar(user.email).includes(termino) ||
        this.normalizar(user.profile?.name).includes(termino) ||
        this.normalizar(user.profile?.lastName).includes(termino) ||
        this.normalizar(this.getCargo(user)).includes(termino)
      );
    }

    if (this.filtroRol !== 'TODOS') {
      list = list.filter(user => this.getCargo(user) === this.filtroRol);
    }

    this.filteredUsers.set(list);
    this.pagina.set(1);
  }

  openNew(): void {
    this.isEditMode = false;
    this.selectedUser = null;
    this.showForm.set(true);
  }

  openEdit(user: any): void {
    this.isEditMode = true;
    this.selectedUser = user.idUser;
    this.showForm.set(true);
  }

  closeForm(): void {
    this.showForm.set(false);
    this.selectedUser = null;
  }

  onSaved(): void {
    this.closeForm();
    this.loadUsers();
  }

  deleteUser(user: any): void {
    const nombre = this.getNombre(user);
    Swal.fire({
      title: '¿Eliminar usuario?',
      html: `¿Estás seguro de eliminar a <strong>${nombre}</strong>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#6b7280',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar'
    }).then(resultado => {
      if (resultado.isConfirmed && user.idUser) {
        this.userService.delete(user.idUser).subscribe({
          next: () => {
            Swal.fire({ icon: 'success', title: 'Eliminado', timer: 1400, showConfirmButton: false });
            this.loadUsers();
          },
          error: () => Swal.fire({ icon: 'error', title: 'Error al eliminar' })
        });
      }
    });
  }

  getNombre(user: any): string {
    if (user?.profile?.name) return `${user.profile.name} ${user.profile.lastName ?? ''}`.trim();
    return user?.email ?? '—';
  }

  getIniciales(user: any): string {
    const nombre = this.getNombre(user);
    return nombre !== '—' ? nombre.charAt(0).toUpperCase() : 'U';
  }

  getRolBadgeClass(cargo: string): string {
    const normalizado = this.normalizar(cargo);
    if (normalizado.includes('admin')) return 'badge-admin';
    if (normalizado.includes('tecnico')) return 'badge-tec';
    if (normalizado.includes('encargado')) return 'badge-enc';
    return 'badge-user';
  }
}

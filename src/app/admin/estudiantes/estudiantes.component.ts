import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { take } from 'rxjs/operators';
import { EstudiantesService } from '../services/estudiantes.service';
import { Estudiante } from '../../shared/models/estudiante.model';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ConfirmService } from '../../shared/components/confirm/confirm.service';
import { ToastService } from '../../shared/components/toast/toast.service';
import { FotoService } from '../../shared/services/foto.service';
import { CatalogosService, getCursosPorCarrera } from '../../shared/services/catalogos.service';
import { exportToPdf } from '../../shared/utils/pdf-export';

const AVATAR_COLORS = [
  'bg-primary-fixed',
  'bg-tertiary-fixed',
  'bg-outline-variant',
  'bg-primary-fixed-dim',
  'bg-secondary-container/20',
];

const ROWS_PER_PAGE = 7;

@Component({
  selector: 'app-estudiantes',
  standalone: true,
  imports: [FormsModule, ModalComponent, PaginationComponent],
  templateUrl: './estudiantes.component.html',
})
export class EstudiantesComponent {
  private readonly service = inject(EstudiantesService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly fotoService = inject(FotoService);
  private readonly catalogos = inject(CatalogosService);

  protected readonly loading = signal(true);

  constructor() {
    this.service.getAll().pipe(take(1)).subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });
  }

  // Search & filters
  filterNombre = '';
  filterCarrera = '';
  filterEstado = '';
  appliedNombre = signal('');
  appliedCarrera = signal('');
  appliedEstado = signal('');

  // Form
  formNombre = '';
  formCiclo = this.cicloActual();
  formTelefono = '';
  formTelefonoApoderado = '';
  formSalon = '';
  formAula = '';
  formCarrera = '';
  formCursos: string[] = [];
  formEstado: 'Activo' | 'Pendiente' = 'Activo';
  editandoCodigo: string | null = null;
  showModal = signal(false);
  formSubmitted = false;
  /** Vista previa del código que se generará al registrar */
  formCodigoPreview: string | null = null;
  formUsernamePreview: string | null = null;
  formFoto = signal<File | null>(null);
  formFotoPreview = signal<string | null>(null);
  formFotoUrl = '';
  readonly saving = signal(false);

  // Pagination
  currentPage = signal(1);

  get todasCarreras(): string[] { return Object.values(this.catalogos.carrerasPorGrupo()).flat(); }
  readonly carrerasDisponibles = signal<string[]>([]);
  get grupos(): string[] { return this.catalogos.grupos(); }
  readonly ciclos = this.generarCiclos();

  private generarCiclos(): string[] {
    const ciclos: string[] = [];
    for (let year = 2026; year <= 2030; year++) {
      for (let sem = 1; sem <= 2; sem++) {
        ciclos.push(`${year}-${sem}`);
      }
    }
    return ciclos;
  }

  private cicloActual(): string {
    const now = new Date();
    const sem = now.getMonth() >= 6 ? 2 : 1;
    return `${now.getFullYear()}-${sem}`;
  }

  private cicloTipo(ciclo: string): 'I' | 'II' {
    return ciclo.endsWith('-2') ? 'II' : 'I';
  }

  readonly filtered = computed(() => {
    let list = this.service.estudiantes();
    const fn = this.appliedNombre().toLowerCase().trim();
    if (fn) list = list.filter((e) => e.nombre.toLowerCase().includes(fn));
    const carr = this.appliedCarrera();
    if (carr) list = list.filter((e) => e.carrera === carr);
    const est = this.appliedEstado();
    if (est) list = list.filter((e) => e.estado === est);
    return list;
  });

  readonly paginated = computed(() => {
    const page = this.currentPage();
    const start = (page - 1) * ROWS_PER_PAGE;
    return this.filtered().slice(start, start + ROWS_PER_PAGE);
  });

  readonly totalItems = computed(() => this.filtered().length);

  getAvatarColor(index: number): string {
    return AVATAR_COLORS[index % AVATAR_COLORS.length];
  }

  getInitials(name: string): string {
    return name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  }

  onPageChange(page: number): void {
    this.currentPage.set(page);
  }

  // --- Filters ---

  applyFilters(): void {
    this.appliedNombre.set(this.filterNombre);
    this.appliedCarrera.set(this.filterCarrera);
    this.appliedEstado.set(this.filterEstado);
    this.currentPage.set(1);
  }

  clearFilters(): void {
    this.filterNombre = '';
    this.filterCarrera = '';
    this.filterEstado = '';
    this.appliedNombre.set('');
    this.appliedCarrera.set('');
    this.appliedEstado.set('');
    this.currentPage.set(1);
  }

  exportarPdf(): void {
    const rows = this.filtered().map((e) => [
      e.codigo ?? '',
      e.nombre ?? '',
      e.email ?? '',
      e.salon ?? '',
      e.aula ?? '',
      e.carrera ?? '',
      (e.cursos ?? []).join(' | '),
      e.estado ?? '',
      e.telefono ?? '',
      e.telefonoApoderado ?? '',
    ]);
    exportToPdf('estudiantes.pdf', 'Listado de Estudiantes', ['Código', 'Nombre', 'Email', 'Salón', 'Aula', 'Carrera', 'Cursos', 'Estado', 'Teléfono', 'Tel. apoderado'], rows);
  }

  // --- Modal ---
  openCreateModal(): void {
    this.editandoCodigo = null;
    this.formNombre = '';
    this.formCiclo = this.cicloActual();
    this.formTelefono = '';
    this.formTelefonoApoderado = '';
    this.formSalon = '';
    this.formAula = '';
    this.formCarrera = '';
    this.formCursos = [];
    this.formEstado = 'Activo';
    this.formFoto.set(null);
    this.formFotoPreview.set(null);
    this.formFotoUrl = '';
    this.formSubmitted = false;
    this.carrerasDisponibles.set([]);
    this.actualizarPreview();
    this.showModal.set(true);
  }

  /** Refresca la vista previa del código según el ciclo seleccionado */
  actualizarPreview(): void {
    const year = parseInt(this.formCiclo.split('-')[0], 10);
    const preview = this.service.previewNextCodigo(this.cicloTipo(this.formCiclo), year);
    this.formCodigoPreview = preview.codigo;
    this.formUsernamePreview = preview.docId;
  }

  onGrupoChange(grupo: string): void {
    const cat = this.catalogos.catalogos();
    this.formSalon = grupo;
    this.formAula = cat.aulaPorGrupo[grupo] ?? '';
    this.carrerasDisponibles.set([...(cat.carrerasPorGrupo[grupo] ?? [])]);
    this.formCarrera = '';
    this.formCursos = [];
  }

  onCarreraChange(carrera: string): void {
    this.formCarrera = carrera;
    this.formCursos = getCursosPorCarrera(carrera);
  }

  openEditModal(est: Estudiante): void {
    const cat = this.catalogos.catalogos();
    this.editandoCodigo = est.codigo;
    this.formNombre = est.nombre;
    this.formSalon = est.salon;
    this.formAula = est.aula ?? cat.aulaPorGrupo[est.salon] ?? '';
    const disponibles = [...(cat.carrerasPorGrupo[est.salon] ?? [])];
    if (est.carrera && !disponibles.includes(est.carrera)) disponibles.push(est.carrera);
    this.carrerasDisponibles.set(disponibles);
    this.formCarrera = est.carrera;
    this.formCursos = est.cursos?.length ? [...est.cursos] : getCursosPorCarrera(est.carrera);
    this.formEstado = est.estado;
    this.formTelefono = est.telefono ?? '';
    this.formTelefonoApoderado = est.telefonoApoderado ?? '';
    this.formFoto.set(null);
    this.formFotoPreview.set(null);
    this.formFotoUrl = est.foto ?? '';
    this.formSubmitted = false;
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
    this.editandoCodigo = null;
    this.formCiclo = this.cicloActual();
    this.formCodigoPreview = null;
    this.formUsernamePreview = null;
    this.formFoto.set(null);
    this.formFotoPreview.set(null);
    this.formFotoUrl = '';
    this.formSalon = '';
    this.formAula = '';
    this.formCarrera = '';
    this.formCursos = [];
    this.carrerasDisponibles.set([]);
    this.formSubmitted = false;
  }

  formFotoError = signal('');

  onFotoChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.formFotoError.set('');
    try {
      this.fotoService.validar(file);
      this.formFoto.set(file);
      const reader = new FileReader();
      reader.onload = () => this.formFotoPreview.set(reader.result as string);
      reader.readAsDataURL(file);
    } catch (err: any) {
      this.formFotoError.set(err.message);
      this.formFoto.set(null);
      this.formFotoPreview.set(null);
      input.value = '';
    }
  }

  clearFoto(): void {
    this.formFoto.set(null);
    this.formFotoPreview.set(null);
    this.formFotoUrl = '';
  }

  telefonoInvalido(tel: string): boolean {
    return (tel || '').trim().length !== 9;
  }

  async onSubmit(): Promise<void> {
    this.formSubmitted = true;
    const nombre = this.formNombre.trim();
    const telEst = (this.formTelefono || '').trim();
    const telApo = (this.formTelefonoApoderado || '').trim();

    if (!nombre || !this.formSalon || !this.formAula || !this.formCarrera || this.formCursos.length === 0) return;
    if (!this.grupos.includes(this.formSalon) || !this.carrerasDisponibles().includes(this.formCarrera)) return;
    const cursosEsperados = getCursosPorCarrera(this.formCarrera);
    const cursosValidos = this.formCursos.length === cursosEsperados.length
      && this.formCursos.every((c) => cursosEsperados.includes(c));
    if (!cursosValidos) {
      this.formCursos = [...cursosEsperados];
      this.toast.show('Los cursos del estudiante no coinciden con su carrera/grupo. Se corrigieron automáticamente; revisa y guarda de nuevo.', 'error');
      return;
    }
    if (this.telefonoInvalido(telEst) || this.telefonoInvalido(telApo)) return;

    const confirmText = this.editandoCodigo ? 'Guardar cambios' : 'Registrar estudiante';

    const confirmed = await new Promise<boolean>((resolve) => {
      this.confirm
        .confirm({
          title: confirmText,
          desc: this.editandoCodigo
            ? 'Se actualizarán los datos de este estudiante.'
            : `Se registrará a "${nombre}" en la carrera de ${this.formCarrera}.`,
          icon: 'save',
          iconBg: 'bg-primary-container/20',
          iconColor: 'text-primary',
          confirmText: this.editandoCodigo ? 'Guardar' : 'Registrar',
          confirmClass: 'bg-primary text-on-primary hover:bg-primary/90',
        })
        .subscribe((ok) => resolve(ok));
    });
    if (!confirmed) return;

    this.saving.set(true);
    try {
      // Subir foto si hay una nueva
      let fotoUrl = this.formFotoUrl;
      const fotoFile = this.formFoto();
      if (fotoFile) {
        try {
          const docId = this.editandoCodigo?.replace('#', '') ?? this.formUsernamePreview!;
          fotoUrl = await this.fotoService.subir(fotoFile, 'estudiantes', `${docId}.${fotoFile.name.split('.').pop()}`);
          if (this.formFotoUrl) {
            await this.fotoService.eliminar(this.formFotoUrl).catch(() => {});
          }
        } catch (e: any) {
          if (typeof e?.message === 'string' && e.message === 'SUPABASE_NOT_CONFIGURED') {
            this.toast.show('Foto no guardada: Supabase no está configurado.', 'error');
            fotoUrl = this.editandoCodigo ? this.formFotoUrl : '';
          } else {
            throw e;
          }
        }
      }

      if (this.editandoCodigo) {
        await this.service.actualizar(this.editandoCodigo, {
          nombre,
          telefono: telEst,
          telefonoApoderado: telApo,
          salon: this.formSalon,
          aula: this.formAula,
          carrera: this.formCarrera,
          cursos: [...this.formCursos],
          estado: this.formEstado,
          foto: fotoUrl,
        });
        this.toast.show('Estudiante actualizado correctamente', 'success');
        this.closeModal();
      } else {
        const year = parseInt(this.formCiclo.split('-')[0], 10);
        const codigo = await this.service.crear({
          nombre,
          telefono: telEst,
          telefonoApoderado: telApo,
          salon: this.formSalon,
          aula: this.formAula,
          carrera: this.formCarrera,
          cursos: [...this.formCursos],
          estado: this.formEstado,
          foto: fotoUrl,
        }, this.cicloTipo(this.formCiclo), year);
        const user = codigo.replace('#', '');
        this.toast.show(
          `✅ Estudiante registrado — Código: ${codigo} | Usuario y clave: ${user}`,
          'success'
        );
        this.closeModal();
      }
    } catch (err: any) {
      console.error('Error al guardar:', err);
      const msg = typeof err?.message === 'string' && err.message.includes('Supabase no está configurado')
        ? 'No se puede subir la foto: Supabase no está configurado.'
        : 'Error al guardar. Intente de nuevo.';
      this.toast.show(msg, 'error');
    } finally {
      this.saving.set(false);
    }
  }

  // --- Delete ---
  confirmDelete(codigo: string): void {
    const est = this.service.getByCodigo(codigo);
    this.confirm
      .confirm({
        title: 'Eliminar estudiante',
        desc: `¿Estás seguro de eliminar a "${est?.nombre || 'este estudiante'}"? Esta acción no se puede deshacer.`,
        icon: 'delete',
        iconBg: 'bg-error-container',
        iconColor: 'text-error',
        confirmText: 'Eliminar',
        confirmClass: 'bg-error text-on-error hover:bg-error/90',
      })
      .subscribe(async (ok) => {
        if (!ok) return;
        try {
          if (est?.foto) {
            await this.fotoService.eliminar(est.foto).catch(() => {});
          }
          await this.service.eliminar(codigo);
          this.toast.show('Estudiante eliminado correctamente', 'success');
        } catch (err) {
          console.error('Error al eliminar:', err);
          this.toast.show('Error al eliminar. Intente de nuevo.', 'error');
        }
      });
  }
}

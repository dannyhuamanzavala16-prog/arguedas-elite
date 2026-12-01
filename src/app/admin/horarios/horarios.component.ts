import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { take } from 'rxjs/operators';
import { HorariosService } from '../services/horarios.service';
import { DocentesService } from '../services/docentes.service';
import { Horario } from '../../shared/models/horario.model';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { ConfirmService } from '../../shared/components/confirm/confirm.service';
import { ToastService } from '../../shared/components/toast/toast.service';
import { CatalogosService } from '../../shared/services/catalogos.service';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'] as const;
type Bloque = { inicio: string; fin: string; curso: string; grupo: string; aula: string };

@Component({
  selector: 'app-admin-horarios',
  standalone: true,
  imports: [FormsModule, ModalComponent],
  templateUrl: './horarios.component.html',
})
export class AdminHorariosComponent {
  private readonly service = inject(HorariosService);
  private readonly docentesService = inject(DocentesService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  readonly catalogos = inject(CatalogosService);

  readonly horarios = this.service.horarios;
  readonly docentes = this.docentesService.docentes;
  readonly dias = DIAS;
  get grupos(): string[] { return this.catalogos.grupos(); }
  get cursosTodos(): string[] { return this.catalogos.cursosTodos(); }
  get aulas(): string[] { return [...new Set(Object.values(this.catalogos.aulaPorGrupo()))]; }

  protected readonly loading = signal(true);

  constructor() {
    this.service.getAll().pipe(take(1)).subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });
  }

  showModal = false;
  editandoId: string | null = null;
  saving = false;
  formSubmitted = false;
  private readonly savingSnapshot = signal<Horario[] | null>(null);
  showDetalle = false;
  detalleGrupo: { docenteCodigo: string; docenteNombre: string; items: Horario[] } | null = null;
  editandoItemId: string | null = null;
  editDia = '';
  editHoraInicio = '';
  editHoraFin = '';
  editCurso = '';
  editGrupo = '';
  editAula = '';

  agregandoNuevo = false;
  nuevoDia: Horario['diaSemana'] = 'Lunes';
  nuevoHoraInicio = '08:00';
  nuevoHoraFin = '10:00';
  nuevoCurso = '';
  nuevoGrupo = '';
  nuevoAula = '';

  readonly horariosAgrupados = computed(() => {
    const list = this.savingSnapshot() ?? this.horarios();
    const map = new Map<string, { docenteCodigo: string; docenteNombre: string; items: Horario[] }>();
    for (const h of list) {
      const key = h.docenteCodigo;
      if (!map.has(key)) {
        map.set(key, { docenteCodigo: h.docenteCodigo, docenteNombre: h.docenteNombre, items: [] });
      }
      map.get(key)!.items.push(h);
    }
    return Array.from(map.values());
  });

  formDocenteCodigo = '';
  filtroDocente = '';

  formDiasActivos: Record<string, boolean> = this.initDiasActivos();
  formDiasBloques: Record<string, Bloque[]> = this.initDiasBloques();

  private initDiasActivos(): Record<string, boolean> {
    const cfg: Record<string, boolean> = {};
    for (const d of DIAS) cfg[d] = false;
    return cfg;
  }

  private nuevoBloque(): Bloque {
    return { inicio: '08:00', fin: '10:00', curso: '', grupo: '', aula: '' };
  }

  private initDiasBloques(): Record<string, Bloque[]> {
    const cfg: Record<string, Bloque[]> = {};
    for (const d of DIAS) cfg[d] = [this.nuevoBloque()];
    return cfg;
  }

  readonly docentesOptions = computed(() =>
    this.docentes().map((d) => ({ codigo: d.codigo, nombre: d.nombre }))
  );

  readonly docentesFiltrados = computed(() => {
    const q = this.filtroDocente.toLowerCase().trim();
    const list = this.docentesOptions();
    if (!q) return list;
    return list.filter((d) => d.nombre.toLowerCase().includes(q) || d.codigo.toLowerCase().includes(q));
  });

  cursosDeDocente(codigo: string): string[] {
    const cursos = this.docentes().find((d) => d.codigo === codigo)?.cursos ?? [];
    return [...new Set(cursos.map((c: any) => typeof c === 'string' ? c : c.curso).filter(Boolean))];
  }

  gruposParaCursoDocente(docenteCodigo: string, curso: string): string[] {
    if (!curso) return this.grupos;
    const docente = this.docentes().find((d) => d.codigo === docenteCodigo);
    const asignaciones = (docente?.cursos ?? []) as any[];
    const grupos = asignaciones
      .filter((c) => (typeof c === 'string' ? c === curso : c.curso === curso))
      .map((c) => (typeof c === 'string' ? '' : c.grupo))
      .filter((g): g is string => !!g);
    if (grupos.length > 0) return [...new Set(grupos)];
    return this.gruposParaCurso(curso);
  }

  gruposParaCurso(curso: string): string[] {
    if (!curso) return this.grupos;
    const cat = this.catalogos.catalogos();
    return Object.entries(cat.cursosPorGrupo)
      .filter(([, cursos]) => cursos.includes(curso))
      .map(([grupo]) => grupo);
  }

  private validarCoherenciaHorario(docenteCodigo: string, curso: string, grupo: string, aula: string): string | null {
    const cat = this.catalogos.catalogos();
    const cursosGrupo = cat.cursosPorGrupo[grupo] ?? [];
    if (!cursosGrupo.includes(curso)) {
      return `El curso "${curso}" no pertenece a ${grupo}.`;
    }

    const docente = this.docentes().find((d) => d.codigo === docenteCodigo);
    const asignaciones = (docente?.cursos ?? []) as any[];
    const dictaCurso = asignaciones.some((c) => (typeof c === 'string' ? c === curso : c.curso === curso));
    if (!dictaCurso) {
      return `El docente seleccionado no dicta "${curso}".`;
    }
    const dictaEnGrupo = asignaciones.some((c) =>
      typeof c === 'string' ? c === curso : c.curso === curso && (c.grupo === grupo || !c.grupo),
    );
    if (!dictaEnGrupo) {
      return `El docente no tiene asignado "${curso}" en ${grupo}.`;
    }

    const aulaEsperada = cat.aulaPorGrupo[grupo];
    if (aulaEsperada && aula !== aulaEsperada) {
      return `El aula de ${grupo} debe ser ${aulaEsperada}.`;
    }

    return null;
  }

  get cursosDelDocente(): string[] {
    return this.cursosDeDocente(this.formDocenteCodigo);
  }

  onDocenteChange(codigo: string): void {
    this.formDocenteCodigo = codigo;
    if (!codigo) {
      this.formDiasActivos = this.initDiasActivos();
      this.formDiasBloques = this.initDiasBloques();
      return;
    }
    const cursos = this.cursosDelDocente;
    for (const dia of this.dias) {
      this.formDiasBloques[dia] = (this.formDiasBloques[dia] ?? []).map((b) => ({
        ...b,
        curso: cursos.includes(b.curso) ? b.curso : '',
      }));
    }
  }

  openCreate(): void {
    this.editandoId = null;
    this.formDocenteCodigo = '';
    this.filtroDocente = '';
    this.formDiasActivos = this.initDiasActivos();
    this.formDiasBloques = this.initDiasBloques();
    this.formSubmitted = false;
    this.showModal = true;
  }

  openEdit(_h: Horario): void {
    this.toast.show('Edición de múltiples bloques aún no soportada. Elimina y crea de nuevo.', 'error');
  }

  addBloque(dia: string): void {
    if (this.formDiasBloques[dia].length >= 3) return;
    this.formDiasBloques[dia] = [...this.formDiasBloques[dia], this.nuevoBloque()];
  }



  removeBloque(dia: string, idx: number): void {
    if (this.formDiasBloques[dia].length <= 1) return;
    this.formDiasBloques[dia] = this.formDiasBloques[dia].filter((_, i) => i !== idx);
  }

  onBloqueCursoChange(bloque: Bloque, curso: string): void {
    bloque.curso = curso;
    const grupos = this.gruposParaCursoDocente(this.formDocenteCodigo, curso);
    const grupoValido = bloque.grupo && grupos.includes(bloque.grupo) ? bloque.grupo : '';
    const grupo = grupos.length === 1 ? grupos[0] : grupoValido;
    bloque.grupo = grupo;
    bloque.aula = grupo ? (this.catalogos.aulaPorGrupo()[grupo] ?? '') : '';
  }

  closeModal(): void {
    this.showModal = false;
    this.editandoId = null;
    this.formSubmitted = false;
  }

  verDetalleGrupo(g: { docenteCodigo: string; docenteNombre: string; items: Horario[] }): void {
    this.detalleGrupo = g;
    this.showDetalle = true;
  }

  cerrarDetalle(): void {
    this.showDetalle = false;
    this.detalleGrupo = null;
    this.editandoItemId = null;
    this.agregandoNuevo = false;
  }

  iniciarEdicionItem(item: Horario): void {
    this.agregandoNuevo = false;
    this.editandoItemId = item.id ?? null;
    this.editDia = item.diaSemana;
    this.editHoraInicio = item.horaInicio;
    this.editHoraFin = item.horaFin;
    this.editCurso = item.curso;
    this.editGrupo = item.grupo;
    this.editAula = item.aula ?? '';
  }

  cancelarEdicionItem(): void {
    this.editandoItemId = null;
  }

  iniciarNuevoHorario(): void {
    if (!this.detalleGrupo) return;
    this.editandoItemId = null;
    this.agregandoNuevo = true;
    this.nuevoDia = 'Lunes';
    this.nuevoHoraInicio = '08:00';
    this.nuevoHoraFin = '10:00';
    this.nuevoCurso = '';
    this.nuevoGrupo = '';
    this.nuevoAula = '';
  }

  cancelarNuevoHorario(): void {
    this.agregandoNuevo = false;
  }

  onNuevoCursoChange(curso: string): void {
    this.nuevoCurso = curso;
    const grupos = this.gruposParaCursoDocente(this.detalleGrupo?.docenteCodigo ?? '', curso);
    const grupoValido = this.nuevoGrupo && grupos.includes(this.nuevoGrupo) ? this.nuevoGrupo : '';
    const grupo = grupos.length === 1 ? grupos[0] : grupoValido;
    this.nuevoGrupo = grupo;
    this.nuevoAula = grupo ? (this.catalogos.aulaPorGrupo()[grupo] ?? '') : '';
  }

  async guardarNuevoHorario(): Promise<void> {
    if (!this.detalleGrupo) return;
    if (!this.nuevoDia || !this.nuevoHoraInicio || !this.nuevoHoraFin || !this.nuevoCurso.trim() || !this.nuevoGrupo.trim() || !this.nuevoAula.trim()) {
      this.toast.show('Completa todos los campos del nuevo horario.', 'error');
      return;
    }
    const grupo = this.nuevoGrupo.trim();
    const aula = this.nuevoAula.trim();
    const error = this.validarCoherenciaHorario(this.detalleGrupo.docenteCodigo, this.nuevoCurso.trim(), grupo, aula);
    if (error) {
      this.toast.show(error, 'error');
      return;
    }
    try {
      const data: Omit<Horario, 'id'> = {
        docenteCodigo: this.detalleGrupo.docenteCodigo,
        docenteNombre: this.detalleGrupo.docenteNombre,
        curso: this.nuevoCurso.trim(),
        grupo,
        aula,
        diaSemana: this.nuevoDia,
        horaInicio: this.nuevoHoraInicio,
        horaFin: this.nuevoHoraFin,
      };
      const id = await this.service.crear(data);
      this.toast.show('Horario agregado.', 'success');
      this.agregandoNuevo = false;
      const nuevo: Horario = { id, ...data };
      this.detalleGrupo = { ...this.detalleGrupo, items: [...this.detalleGrupo.items, nuevo] };
    } catch (e) {
      this.toast.show('Error al agregar horario.', 'error');
    }
  }

  onEditCursoChange(curso: string): void {
    this.editCurso = curso;
    const grupos = this.gruposParaCursoDocente(this.detalleGrupo?.docenteCodigo ?? '', curso);
    const grupoValido = this.editGrupo && grupos.includes(this.editGrupo) ? this.editGrupo : '';
    const grupo = grupos.length === 1 ? grupos[0] : grupoValido;
    this.editGrupo = grupo;
    this.editAula = grupo ? (this.catalogos.aulaPorGrupo()[grupo] ?? '') : '';
  }

  async guardarEdicionItem(item: Horario): Promise<void> {
    if (!this.editandoItemId || !item.id) return;
    if (!this.editDia || !this.editHoraInicio || !this.editHoraFin || !this.editCurso.trim() || !this.editGrupo.trim() || !this.editAula.trim()) {
      this.toast.show('Completa todos los campos del horario.', 'error');
      return;
    }
    const grupo = this.editGrupo.trim();
    const aula = this.editAula.trim();
    const error = this.validarCoherenciaHorario(this.detalleGrupo!.docenteCodigo, this.editCurso.trim(), grupo, aula);
    if (error) {
      this.toast.show(error, 'error');
      return;
    }
    try {
      const cambios: Partial<Horario> = {
        diaSemana: this.editDia as Horario['diaSemana'],
        horaInicio: this.editHoraInicio,
        horaFin: this.editHoraFin,
        curso: this.editCurso.trim(),
        grupo,
        aula,
      };
      await this.service.actualizar(item.id, cambios);
      this.toast.show('Horario actualizado.', 'success');
      this.editandoItemId = null;
      if (this.detalleGrupo) {
        const actualizado: Horario = { ...item, ...cambios };
        this.detalleGrupo = {
          ...this.detalleGrupo,
          items: this.detalleGrupo.items.map((i) => (i.id === item.id ? actualizado : i)),
        };
      }
    } catch (e) {
      this.toast.show('Error al actualizar.', 'error');
    }
  }

  confirmarEliminarGrupo(g: { docenteCodigo: string; docenteNombre: string; items: Horario[] }): void {
    this.confirm
      .confirm({
        title: 'Eliminar horarios',
        desc: `¿Eliminar todos los horarios de ${g.docenteNombre}?`,
        icon: 'delete',
        iconBg: 'bg-error-container',
        iconColor: 'text-error',
        confirmText: 'Eliminar',
        confirmClass: 'bg-error text-on-error hover:bg-error/90',
      })
      .subscribe(async (ok) => {
        if (!ok) return;
        try {
          for (const item of g.items) {
            if (item.id) await this.service.eliminar(item.id);
          }
          this.toast.show('Horarios eliminados.', 'success');
        } catch (e) {
          this.toast.show('Error al eliminar.', 'error');
        }
      });
  }

  private bloqueIncompleto(b: Bloque): boolean {
    return !b.inicio || !b.fin || !b.curso.trim() || !b.grupo.trim() || !b.aula.trim();
  }

  tieneDiaActivo(): boolean {
    return this.dias.some((d) => this.formDiasActivos[d]);
  }

  async onSubmit(): Promise<void> {
    this.formSubmitted = true;

    if (!this.formDocenteCodigo) return;

    const bloquesAGuardar: Array<{ dia: (typeof DIAS)[number]; bloque: Bloque }> = [];
    for (const dia of this.dias) {
      if (!this.formDiasActivos[dia]) continue;
      for (const b of this.formDiasBloques[dia] ?? []) {
        if (this.bloqueIncompleto(b)) return;
        bloquesAGuardar.push({ dia, bloque: b });
      }
    }

    if (bloquesAGuardar.length === 0) return;

    for (const { bloque } of bloquesAGuardar) {
      const error = this.validarCoherenciaHorario(
        this.formDocenteCodigo,
        bloque.curso.trim(),
        bloque.grupo.trim(),
        bloque.aula.trim(),
      );
      if (error) {
        this.toast.show(error, 'error');
        return;
      }
    }

    this.savingSnapshot.set([...this.horarios()]);
    this.saving = true;
    const docente = this.docentes().find((d) => d.codigo === this.formDocenteCodigo);
    const docenteNombre = docente?.nombre ?? '';
    try {
      for (const { dia, bloque } of bloquesAGuardar) {
        await this.service.crear({
          docenteCodigo: this.formDocenteCodigo,
          docenteNombre,
          curso: bloque.curso.trim(),
          grupo: bloque.grupo.trim(),
          aula: bloque.aula.trim() || undefined,
          diaSemana: dia,
          horaInicio: bloque.inicio,
          horaFin: bloque.fin,
        } as any);
      }
      this.toast.show(`Horario(s) creado(s): ${bloquesAGuardar.length}.`, 'success');
      this.closeModal();
    } catch (e) {
      console.error(e);
      this.toast.show('Error al guardar horario.', 'error');
    } finally {
      this.saving = false;
      this.savingSnapshot.set(null);
    }
  }

  confirmDelete(h: Horario): void {
    this.confirm
      .confirm({
        title: 'Eliminar horario',
        desc: `¿Eliminar horario de ${h.docenteNombre} (${h.curso}, ${h.grupo})?`,
        icon: 'delete',
        iconBg: 'bg-error-container',
        iconColor: 'text-error',
        confirmText: 'Eliminar',
        confirmClass: 'bg-error text-on-error hover:bg-error/90',
      })
      .subscribe(async (ok) => {
        if (!ok || !h.id) return;
        try {
          await this.service.eliminar(h.id);
          this.toast.show('Horario eliminado.', 'success');
        } catch (e) {
          this.toast.show('Error al eliminar.', 'error');
        }
      });
  }
}

import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HorariosService } from '../services/horarios.service';
import { DocentesService } from '../services/docentes.service';
import { Horario } from '../../shared/models/horario.model';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { ConfirmService } from '../../shared/components/confirm/confirm.service';
import { ToastService } from '../../shared/components/toast/toast.service';
import { ASISTENCIA_GRUPOS, CURSOS_TODOS } from '../../shared/services/mock-data.service';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'] as const;
type Bloque = { inicio: string; fin: string };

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

  readonly horarios = this.service.horarios;
  readonly docentes = this.docentesService.docentes;
  readonly dias = DIAS;
  readonly grupos = [...ASISTENCIA_GRUPOS];
  readonly cursosTodos = CURSOS_TODOS;
  readonly aulas = ['101', '102', '103'];

  showModal = false;
  editandoId: string | null = null;
  saving = false;
  showDetalle = false;
  detalleGrupo: { docenteCodigo: string; docenteNombre: string; curso: string; grupo: string; aula?: string; items: Horario[] } | null = null;
  editandoItemId: string | null = null;
  editDia = '';
  editHoraInicio = '';
  editHoraFin = '';

  readonly horariosAgrupados = computed(() => {
    const list = this.horarios();
    const map = new Map<string, { docenteCodigo: string; docenteNombre: string; curso: string; grupo: string; aula?: string; items: Horario[] }>();
    for (const h of list) {
      const key = `${h.docenteCodigo}|${h.curso}|${h.grupo}|${h.aula || ''}`;
      if (!map.has(key)) {
        map.set(key, { docenteCodigo: h.docenteCodigo, docenteNombre: h.docenteNombre, curso: h.curso, grupo: h.grupo, aula: h.aula, items: [] });
      }
      map.get(key)!.items.push(h);
    }
    return Array.from(map.values());
  });

  formDocenteCodigo = '';
  formCurso = '';
  formGrupo = '';
  formAula = '';
  filtroDocente = '';

  formDiasActivos: Record<string, boolean> = this.initDiasActivos();
  formDiasBloques: Record<string, Bloque[]> = this.initDiasBloques();

  private initDiasActivos(): Record<string, boolean> {
    const cfg: Record<string, boolean> = {};
    for (const d of DIAS) cfg[d] = false;
    return cfg;
  }

  private initDiasBloques(): Record<string, Bloque[]> {
    const cfg: Record<string, Bloque[]> = {};
    for (const d of DIAS) cfg[d] = [{ inicio: '08:00', fin: '10:00' }];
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

  openCreate(): void {
    this.editandoId = null;
    this.formDocenteCodigo = '';
    this.filtroDocente = '';
    this.formCurso = '';
    this.formGrupo = '';
    this.formAula = '';
    this.formDiasActivos = this.initDiasActivos();
    this.formDiasBloques = this.initDiasBloques();
    this.showModal = true;
  }

  openEdit(_h: Horario): void {
    this.toast.show('Edición de múltiples bloques aún no soportada. Elimina y crea de nuevo.', 'error');
  }

  addBloque(dia: string): void {
    if (this.formDiasBloques[dia].length >= 3) return;
    this.formDiasBloques[dia] = [...this.formDiasBloques[dia], { inicio: '08:00', fin: '10:00' }];
  }



  removeBloque(dia: string, idx: number): void {
    if (this.formDiasBloques[dia].length <= 1) return;
    this.formDiasBloques[dia] = this.formDiasBloques[dia].filter((_, i) => i !== idx);
  }

  closeModal(): void {
    this.showModal = false;
    this.editandoId = null;
  }

  verDetalleGrupo(g: { docenteCodigo: string; docenteNombre: string; curso: string; grupo: string; aula?: string; items: Horario[] }): void {
    this.detalleGrupo = g;
    this.showDetalle = true;
  }

  cerrarDetalle(): void {
    this.showDetalle = false;
    this.detalleGrupo = null;
    this.editandoItemId = null;
  }

  iniciarEdicionItem(item: Horario): void {
    this.editandoItemId = item.id ?? null;
    this.editDia = item.diaSemana;
    this.editHoraInicio = item.horaInicio;
    this.editHoraFin = item.horaFin;
  }

  cancelarEdicionItem(): void {
    this.editandoItemId = null;
  }

  async guardarEdicionItem(item: Horario): Promise<void> {
    if (!this.editandoItemId || !item.id) return;
    try {
      await this.service.actualizar(item.id, {
        diaSemana: this.editDia as Horario['diaSemana'],
        horaInicio: this.editHoraInicio,
        horaFin: this.editHoraFin,
      });
      this.toast.show('Horario actualizado.', 'success');
      this.editandoItemId = null;
      if (this.detalleGrupo) {
        this.detalleGrupo = {
          ...this.detalleGrupo,
          items: this.detalleGrupo.items.map((i) =>
            i.id === item.id ? { ...i, diaSemana: this.editDia as Horario['diaSemana'], horaInicio: this.editHoraInicio, horaFin: this.editHoraFin } : i
          ),
        };
      }
    } catch (e) {
      this.toast.show('Error al actualizar.', 'error');
    }
  }

  confirmarEliminarGrupo(g: { docenteCodigo: string; docenteNombre: string; curso: string; grupo: string; aula?: string; items: Horario[] }): void {
    this.confirm
      .confirm({
        title: 'Eliminar grupo de horarios',
        desc: `¿Eliminar todos los horarios de ${g.docenteNombre} (${g.curso}, ${g.grupo})?`,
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

  async onSubmit(): Promise<void> {
    if (!this.formDocenteCodigo || !this.formCurso.trim() || !this.formGrupo.trim()) {
      this.toast.show('Completa docente, curso y grupo.', 'error');
      return;
    }
    this.saving = true;
    const docente = this.docentes().find((d) => d.codigo === this.formDocenteCodigo);
    const docenteNombre = docente?.nombre ?? '';
    try {
      let count = 0;
      for (const dia of this.dias) {
        if (!this.formDiasActivos[dia]) continue;
        const bloques = (this.formDiasBloques[dia] ?? []).filter((b) => b.inicio && b.fin);
        for (const b of bloques) {
          await this.service.crear({
            docenteCodigo: this.formDocenteCodigo,
            docenteNombre,
            curso: this.formCurso.trim(),
            grupo: this.formGrupo.trim(),
            aula: this.formAula.trim() || undefined,
            diaSemana: dia,
            horaInicio: b.inicio,
            horaFin: b.fin,
          } as any);
          count++;
        }
      }
      if (count === 0) { this.toast.show('Activa al menos un día con horario.', 'error'); this.saving = false; return; }
      this.toast.show(`Horario(s) creado(s): ${count}.`, 'success');
      this.closeModal();
    } catch (e) {
      console.error(e);
      this.toast.show('Error al guardar horario.', 'error');
    } finally {
      this.saving = false;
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

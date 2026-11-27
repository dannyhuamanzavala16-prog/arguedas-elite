import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HorariosService } from '../services/horarios.service';
import { DocentesService } from '../services/docentes.service';
import { Horario } from '../../shared/models/horario.model';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { ConfirmService } from '../../shared/components/confirm/confirm.service';
import { ToastService } from '../../shared/components/toast/toast.service';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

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

  showModal = signal(false);
  editandoId: string | null = null;

  formDocenteCodigo = '';
  formCurso = '';
  formGrupo = '';
  formDiaSemana: (typeof DIAS)[number] = 'Lunes';
  formHoraInicio = '08:00';
  formHoraFin = '10:00';

  readonly docentesOptions = computed(() =>
    this.docentes().map((d) => ({ codigo: d.codigo, nombre: d.nombre }))
  );

  openCreate(): void {
    this.editandoId = null;
    this.formDocenteCodigo = '';
    this.formCurso = '';
    this.formGrupo = '';
    this.formDiaSemana = 'Lunes';
    this.formHoraInicio = '08:00';
    this.formHoraFin = '10:00';
    this.showModal.set(true);
  }

  openEdit(h: Horario): void {
    this.editandoId = h.id ?? null;
    this.formDocenteCodigo = h.docenteCodigo;
    this.formCurso = h.curso;
    this.formGrupo = h.grupo;
    this.formDiaSemana = h.diaSemana;
    this.formHoraInicio = h.horaInicio;
    this.formHoraFin = h.horaFin;
    this.showModal.set(true);
  }

  closeModal(): void {
    this.showModal.set(false);
    this.editandoId = null;
  }

  async onSubmit(): Promise<void> {
    if (!this.formDocenteCodigo || !this.formCurso.trim() || !this.formGrupo.trim()) {
      this.toast.show('Completa docente, curso y grupo.', 'error');
      return;
    }
    const doc = this.docentes().find((d) => d.codigo === this.formDocenteCodigo);
    const docenteNombre = doc?.nombre ?? '';
    const payload: Omit<Horario, 'id'> = {
      docenteCodigo: this.formDocenteCodigo,
      docenteNombre,
      curso: this.formCurso.trim(),
      grupo: this.formGrupo.trim(),
      diaSemana: this.formDiaSemana,
      horaInicio: this.formHoraInicio,
      horaFin: this.formHoraFin,
    };
    try {
      if (this.editandoId) {
        await this.service.actualizar(this.editandoId, payload);
        this.toast.show('Horario actualizado.', 'success');
      } else {
        await this.service.crear(payload);
        this.toast.show('Horario creado.', 'success');
      }
      this.closeModal();
    } catch (e) {
      console.error(e);
      this.toast.show('Error al guardar horario.', 'error');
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

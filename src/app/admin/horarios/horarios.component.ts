import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HorariosService } from '../services/horarios.service';
import { DocentesService } from '../services/docentes.service';
import { Horario } from '../../shared/models/horario.model';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { ConfirmService } from '../../shared/components/confirm/confirm.service';
import { ToastService } from '../../shared/components/toast/toast.service';
import { ASISTENCIA_GRUPOS } from '../../shared/services/mock-data.service';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'] as const;

type DiaConfig = { checked: boolean; inicio: string; fin: string };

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

  showModal = signal(false);
  editandoId: string | null = null;

  formDocenteCodigo = '';
  formCurso = '';
  formGrupo = '';
  formAula = '';
  formDiasConfig: Record<string, DiaConfig> = this.initDiasConfig();

  private initDiasConfig(): Record<string, DiaConfig> {
    const cfg: Record<string, DiaConfig> = {};
    for (const d of DIAS) cfg[d] = { checked: false, inicio: '08:00', fin: '10:00' };
    return cfg;
  }

  filtroDocente = '';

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
    this.formDiasConfig = this.initDiasConfig();
    this.formDiasConfig['Lunes'].checked = true;
    this.showModal.set(true);
  }

  openEdit(h: Horario): void {
    this.editandoId = h.id ?? null;
    this.formDocenteCodigo = h.docenteCodigo;
    this.filtroDocente = '';
    this.formCurso = h.curso;
    this.formGrupo = h.grupo;
    this.formAula = h.aula ?? '';
    this.formDiasConfig = this.initDiasConfig();
    this.formDiasConfig[h.diaSemana] = { checked: true, inicio: h.horaInicio, fin: h.horaFin };
    this.showModal.set(true);
  }

  toggleDia(dia: string): void {
    this.formDiasConfig[dia].checked = !this.formDiasConfig[dia].checked;
    // trigger reactivity
    this.formDiasConfig = { ...this.formDiasConfig };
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
    const seleccionados = this.dias.filter((d) => this.formDiasConfig[d].checked);
    if (seleccionados.length === 0) {
      this.toast.show('Selecciona al menos un día.', 'error');
      return;
    }
    const doc = this.docentes().find((d) => d.codigo === this.formDocenteCodigo);
    const docenteNombre = doc?.nombre ?? '';
    try {
      if (this.editandoId) {
        const dia = seleccionados[0];
        const cfg = this.formDiasConfig[dia];
        const payload: Omit<Horario, 'id'> = {
          docenteCodigo: this.formDocenteCodigo,
          docenteNombre,
          curso: this.formCurso.trim(),
          grupo: this.formGrupo.trim(),
          aula: this.formAula.trim() || undefined,
          diaSemana: dia,
          horaInicio: cfg.inicio,
          horaFin: cfg.fin,
        };
        await this.service.actualizar(this.editandoId, payload);
        this.toast.show('Horario actualizado.', 'success');
      } else {
        for (const dia of seleccionados) {
          const cfg = this.formDiasConfig[dia];
          const payload: Omit<Horario, 'id'> = {
            docenteCodigo: this.formDocenteCodigo,
            docenteNombre,
            curso: this.formCurso.trim(),
            grupo: this.formGrupo.trim(),
            diaSemana: dia,
            horaInicio: cfg.inicio,
            horaFin: cfg.fin,
          };
          await this.service.crear(payload);
        }
        this.toast.show(`Horario(s) creado(s): ${seleccionados.length} día(s).`, 'success');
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

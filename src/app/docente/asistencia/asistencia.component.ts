import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AsistenciaService } from '../services/asistencia.service';
import { ToastService } from '../../shared/components/toast/toast.service';
import { HorariosService } from '../../admin/services/horarios.service';
import { AuthService } from '../../auth/services/auth.service';

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

function getTodayString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatFechaLarga(fecha: string): string {
  const d = new Date(fecha + 'T12:00:00');
  return d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
}

@Component({
  selector: 'app-asistencia',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="p-md md:p-lg max-w-container-max mx-auto w-full flex-1">
      @if (!sesionActiva()) {
        <!-- Selección de sesión -->
        <div class="space-y-lg">
          <div>
            <h1 class="font-headline-lg text-headline-md md:text-headline-lg text-primary tracking-tight font-bold">
              Asistencia
            </h1>
            <p class="font-body-sm text-body-sm text-on-surface-variant mt-1 capitalize">{{ fechaHoyLarga }}</p>
          </div>

          <section class="space-y-md">
            <h2 class="font-label-md text-label-md text-primary uppercase tracking-wider font-bold">
              Clases de esta semana
            </h2>

            @if (clasesSemana().length === 0) {
              <div class="bg-surface-container-lowest rounded-xl shadow-md border border-outline-variant/10 p-lg text-on-surface-variant">
                <p class="font-label-md text-label-md font-bold mb-xs">No tienes clases programadas esta semana</p>
                <p class="font-body-sm text-body-sm">Cuando el administrador te asigne horarios, aparecerán aquí.</p>
              </div>
            } @else {
              <div class="grid grid-cols-1 md:grid-cols-2 gap-md">
                @for (c of clasesSemana(); track c.fecha + c.horario.id) {
                  <div
                    class="bg-surface-container-lowest rounded-xl shadow-md border p-md flex flex-col gap-sm transition-all"
                    [class.border-primary/30]="c.esHoy"
                    [class.border-outline-variant/10]="!c.esHoy"
                    [class.opacity-80]="!c.esHoy"
                  >
                    <div class="flex items-start justify-between gap-sm">
                      <div class="min-w-0">
                        <p class="font-headline-sm text-headline-sm text-primary font-bold truncate">{{ c.horario.curso }}</p>
                        <p class="font-body-sm text-body-sm text-on-surface-variant capitalize">
                          {{ c.diaLabel }} · {{ c.horario.horaInicio }} - {{ c.horario.horaFin }}
                        </p>
                        <p class="font-body-sm text-body-sm text-on-surface-variant">
                          Grupo {{ c.horario.grupo }}@if (c.horario.aula) { · Aula {{ c.horario.aula }} }
                        </p>
                      </div>
                      @if (c.esHoy) {
                        <span class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-green-100 text-green-800 font-label-sm text-label-sm">
                          Hoy
                        </span>
                      } @else {
                        <span class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm">
                          {{ c.diaCorto }}
                        </span>
                      }
                    </div>

                    <button
                      type="button"
                      class="mt-sm w-full sm:w-auto self-start px-md py-sm font-label-md text-label-md rounded-lg transition-all shadow-sm flex items-center justify-center gap-xs"
                      [class.bg-primary]="c.esHoy"
                      [class.text-on-primary]="c.esHoy"
                      [class.hover:bg-primary/90]="c.esHoy"
                      [class.bg-surface-container]="!c.esHoy"
                      [class.text-on-surface-variant]="!c.esHoy"
                      [class.border]="!c.esHoy"
                      [class.border-outline-variant/30]="!c.esHoy"
                      [class.cursor-not-allowed]="!c.esHoy"
                      [class.opacity-70]="!c.esHoy"
                      [disabled]="!c.esHoy"
                      (click)="iniciarSesion(c.horario.id!, c.fecha)"
                    >
                      <span class="material-symbols-outlined text-[18px]">how_to_reg</span>
                      {{ c.esHoy ? 'Llamar asistencia' : 'Disponible el ' + c.diaCorto }}
                    </button>
                  </div>
                }
              </div>
            }
          </section>
        </div>
      } @else {
        <!-- Registro de asistencia -->
        <!-- Header -->
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-md mb-lg">
          <div>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-primary font-label-sm text-label-sm hover:underline mb-xs"
              (click)="volverASeleccion()"
            >
              <span class="material-symbols-outlined text-[18px]">arrow_back</span>
              Volver
            </button>
            <h1 class="font-headline-lg text-headline-md md:text-headline-lg text-primary tracking-tight font-bold">
              Registro de Asistencia
            </h1>
            <p class="font-body-sm text-body-sm text-on-surface-variant mt-1 capitalize">
              {{ tituloFecha() }}@if (horarioSeleccionado(); as h) { · {{ h.curso }} · Grupo {{ h.grupo }} }
            </p>
          </div>
          <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-sm w-full md:w-auto">
            <span
              class="flex items-center justify-center gap-1 font-label-sm text-label-sm px-2 sm:justify-start"
              [class.text-tertiary]="service.syncStatus() === 'guardado'"
              [class.text-amber-700]="service.syncStatus() === 'pendiente'"
              [class.text-on-surface-variant]="service.syncStatus() === 'sin cambios' || service.syncStatus() === 'guardando'"
              [class.text-error]="service.syncStatus() === 'error'"
            >
              <span class="material-symbols-outlined text-[16px]">
                {{
                  service.syncStatus() === 'guardado'
                    ? 'cloud_done'
                    : service.syncStatus() === 'pendiente'
                      ? 'edit_note'
                      : service.syncStatus() === 'guardando'
                        ? 'cloud_sync'
                        : service.syncStatus() === 'error'
                          ? 'cloud_off'
                          : 'cloud'
                }}
              </span>
              {{
                service.syncStatus() === 'guardado'
                  ? 'Guardado'
                  : service.syncStatus() === 'pendiente'
                    ? 'Cambios sin guardar'
                    : service.syncStatus() === 'guardando'
                      ? 'Guardando…'
                      : service.syncStatus() === 'error'
                        ? 'Error al guardar'
                        : 'Sin cambios'
              }}
            </span>
            <button
              class="w-full md:w-auto px-md py-sm bg-primary text-on-primary font-label-md text-label-md rounded-lg hover:bg-primary/90 transition-all shadow-md flex items-center justify-center gap-xs disabled:opacity-60 disabled:cursor-not-allowed active:scale-95"
              (click)="guardar()"
              [disabled]="isSaving() || service.syncStatus() === 'sin cambios' || !horarioSeleccionadoId()"
            >
              @if (!isSaving()) {
                <span class="material-symbols-outlined text-[18px]">save</span>
              } @else {
                <span class="material-symbols-outlined text-[18px] animate-spin">sync</span>
              }
              {{ isSaving() ? 'Guardando...' : 'Guardar' }}
            </button>
          </div>
        </div>

        <!-- Config -->
        <div class="bg-surface-container-lowest rounded-xl shadow-md border border-outline-variant/10 p-md mb-md space-y-md">
          <h2 class="font-label-md text-label-md text-primary uppercase tracking-wider font-bold">Configuración de Clase</h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-md">
            <div>
              <label class="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-xs">Fecha</label>
              <input
                type="date"
                [ngModel]="service.fecha()"
                (ngModelChange)="onFechaChange($event)"
                class="w-full px-md py-sm rounded-lg border border-outline text-body-sm focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none bg-surface-bright"
              />
              <p class="text-body-sm text-on-surface-variant mt-1">{{ diaSemanaFecha() }}</p>
            </div>
            <div>
              <label class="block font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-xs">Horario del día</label>
              @if (horariosDelDia().length === 0) {
                <p class="text-body-sm text-on-surface-variant bg-surface-container rounded-lg px-md py-sm">No tienes horarios asignados para {{ diaSemanaFecha() }}.</p>
              } @else {
                <div class="relative">
                  <select
                    [ngModel]="horarioSeleccionadoId()"
                    (ngModelChange)="onHorarioChange($event)"
                    class="w-full px-md py-sm rounded-lg border border-outline text-body-sm focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none appearance-none bg-surface-bright"
                  >
                    <option value="">Seleccionar...</option>
                    @for (h of horariosDelDia(); track h.id) {
                      <option [value]="h.id">{{ h.curso }} — {{ h.grupo }} ({{ h.horaInicio }}-{{ h.horaFin }})</option>
                    }
                  </select>
                  <span class="material-symbols-outlined absolute right-sm top-1/2 -translate-y-1/2 pointer-events-none text-on-surface-variant">expand_more</span>
                </div>
              }
            </div>
          </div>
          @if (horarioSeleccionado(); as h) {
            <p class="font-body-sm text-body-sm text-on-surface-variant">Curso: <strong>{{ h.curso }}</strong> · Grupo: <strong>{{ h.grupo }}</strong> ({{ h.horaInicio }} - {{ h.horaFin }})</p>
          }
          @if (horarioSeleccionado() && !service.registrada() && !service.loading()) {
            <p class="font-body-sm text-body-sm text-on-surface-variant bg-surface-container rounded-lg px-md py-sm">
              Esta fecha aún no tiene asistencia registrada. Marca a cada estudiante y guarda.
            </p>
          }
        </div>

        <!-- Table -->
        <div class="bg-surface-container-lowest rounded-xl shadow-md border border-outline-variant/10 overflow-hidden">
          <div class="p-md border-b border-outline-variant/10 flex flex-col sm:flex-row gap-md justify-between bg-surface-bright">
            <div class="relative w-full">
              <span class="material-symbols-outlined absolute left-sm top-1/2 -translate-y-1/2 text-on-surface-variant">search</span>
              <input
                type="text"
                [ngModel]="searchQuery()"
                (ngModelChange)="searchQuery.set($event)"
                class="w-full pl-xl pr-md py-sm rounded-lg border border-outline text-body-sm focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                placeholder="Buscar estudiante por nombre o ID..."
              />
            </div>
            <div class="font-label-sm text-label-sm text-on-surface-variant self-center whitespace-nowrap">
              {{ stats().presentes }}/{{ stats().total }} presentes
            </div>
          </div>

          <!-- Desktop -->
          <div class="hidden md:block overflow-x-auto">
            @if (service.loading()) {
              <table class="w-full text-left border-collapse animate-pulse">
                <thead>
                  <tr class="bg-surface-container border-b border-outline-variant/20">
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Estudiante</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">ID Académico</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider text-center">Asistencia</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Notas</th>
                  </tr>
                </thead>
                <tbody>
                  @for (i of [1, 2, 3, 4, 5]; track i) {
                    <tr class="border-b border-outline-variant/10">
                      <td class="px-md py-sm"><div class="flex items-center gap-md"><div class="w-10 h-10 rounded-full bg-on-surface/10"></div><div class="h-4 bg-on-surface/10 rounded w-40"></div></div></td>
                      <td class="px-md py-sm"><div class="h-3.5 bg-on-surface/10 rounded w-24"></div></td>
                      <td class="px-md py-sm"><div class="h-9 bg-on-surface/10 rounded-lg w-48 mx-auto"></div></td>
                      <td class="px-md py-sm"><div class="h-4 bg-on-surface/10 rounded w-full"></div></td>
                    </tr>
                  }
                </tbody>
              </table>
            } @else {
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-surface-container border-b border-outline-variant/20">
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Estudiante</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">ID Académico</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider text-center">Asistencia</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Notas</th>
                  </tr>
                </thead>
                <tbody>
                  @for (est of filtered(); track est.id) {
                    <tr class="border-b border-outline-variant/10 hover:bg-surface-container-low transition-colors">
                      <td class="px-md py-sm">
                        <div class="flex items-center gap-md">
                          <div class="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-label-md text-label-md font-bold">
                            {{ getInitials(est.nombre) }}
                          </div>
                          <span class="font-label-md text-label-md text-on-surface">{{ est.nombre }}</span>
                        </div>
                      </td>
                      <td class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant font-mono">{{ est.id }}</td>
                      <td class="px-md py-sm">
                        <div class="flex justify-center gap-2">
                          <button type="button" (click)="service.marcarEstudiante(est.id, true)"
                            class="px-3 py-1.5 rounded-lg text-label-sm font-label-sm border transition-all"
                            [class.bg-green-100]="est.presente === true"
                            [class.border-green-600]="est.presente === true"
                            [class.text-green-800]="est.presente === true"
                            [class.border-outline-variant]="est.presente !== true"
                            [class.text-on-surface-variant]="est.presente !== true"
                          >Presente</button>
                          <button type="button" (click)="service.marcarEstudiante(est.id, false)"
                            class="px-3 py-1.5 rounded-lg text-label-sm font-label-sm border transition-all"
                            [class.bg-red-100]="est.presente === false"
                            [class.border-red-600]="est.presente === false"
                            [class.text-red-800]="est.presente === false"
                            [class.border-outline-variant]="est.presente !== false"
                            [class.text-on-surface-variant]="est.presente !== false"
                          >Ausente</button>
                        </div>
                      </td>
                      <td class="px-md py-sm">
                        <input type="text" placeholder="Nota (opcional)..."
                          [ngModel]="est.nota"
                          (ngModelChange)="service.actualizarNota(est.id, $event)"
                          class="bg-transparent border-b border-transparent focus:border-primary outline-none text-body-sm py-1 w-full italic opacity-80 focus:opacity-100 transition-all"
                        />
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="4" class="text-center py-xl text-on-surface-variant font-body-md text-body-md">
                        No se encontraron estudiantes
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </div>

          <!-- Mobile -->
          <div class="md:hidden divide-y divide-outline-variant/10">
            @if (service.loading()) {
              <div class="p-md text-center text-on-surface-variant font-body-sm">Cargando…</div>
            } @else {
              @for (est of filtered(); track est.id) {
                <div class="p-md space-y-sm">
                  <div class="flex items-center gap-md">
                    <div class="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold">{{ getInitials(est.nombre) }}</div>
                    <div class="min-w-0">
                      <p class="font-label-md text-label-md font-bold truncate">{{ est.nombre }}</p>
                      <p class="font-body-sm text-body-sm text-on-surface-variant font-mono">{{ est.id }}</p>
                    </div>
                  </div>
                  <div class="flex gap-2">
                    <button type="button" (click)="service.marcarEstudiante(est.id, true)"
                      class="flex-1 py-2 rounded-lg text-label-sm border"
                      [class.bg-green-100]="est.presente === true"
                      [class.border-green-600]="est.presente === true"
                      [class.text-green-800]="est.presente === true"
                      [class.border-outline-variant]="est.presente !== true"
                    >Presente</button>
                    <button type="button" (click)="service.marcarEstudiante(est.id, false)"
                      class="flex-1 py-2 rounded-lg text-label-sm border"
                      [class.bg-red-100]="est.presente === false"
                      [class.border-red-600]="est.presente === false"
                      [class.text-red-800]="est.presente === false"
                      [class.border-outline-variant]="est.presente !== false"
                    >Ausente</button>
                  </div>
                  <input type="text" placeholder="Nota (opcional)..."
                    [ngModel]="est.nota"
                    (ngModelChange)="service.actualizarNota(est.id, $event)"
                    class="w-full bg-surface-container border border-outline-variant/35 rounded-lg py-2 px-3 text-body-sm outline-none"
                  />
                </div>
              } @empty {
                <div class="p-xl text-center text-on-surface-variant">No se encontraron estudiantes</div>
              }
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [``],
})
export class AsistenciaComponent {
  protected readonly service = inject(AsistenciaService);
  private readonly toast = inject(ToastService);
  private readonly horariosService = inject(HorariosService);
  private readonly auth = inject(AuthService);

  readonly searchQuery = signal('');
  readonly isSaving = signal(false);
  readonly sesionActiva = signal(false);

  readonly hoy = getTodayString();
  readonly fechaHoyLarga = formatFechaLarga(this.hoy);

  readonly docenteCodigo = computed(() => this.auth.getUsuario()?.username ?? '');

  readonly horariosDocente = computed(() => {
    const cod = this.docenteCodigo().replace(/^#/, '');
    if (!cod) return [];
    return this.horariosService.horarios().filter((h) => h.docenteCodigo.replace(/^#/, '') === cod);
  });

  readonly clasesSemana = computed(() => {
    const horarios = this.horariosDocente();
    const hoy = this.hoy;
    const inicioSemana = this.getInicioSemana(new Date());
    const resultado: Array<{
      fecha: string;
      diaLabel: string;
      diaCorto: string;
      esHoy: boolean;
      horario: (typeof horarios)[number];
    }> = [];

    for (let i = 0; i < 7; i++) {
      const d = new Date(inicioSemana);
      d.setDate(inicioSemana.getDate() + i);
      const fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const dia = DIAS_SEMANA[d.getDay()];
      const diaLabel = d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
      const diaCorto = d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' });
      const delDia = horarios
        .filter((h) => h.diaSemana === dia)
        .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));

      for (const h of delDia) {
        resultado.push({ fecha, diaLabel, diaCorto, esHoy: fecha === hoy, horario: h });
      }
    }

    return resultado;
  });

  readonly diaSemanaFecha = computed(() => {
    const f = this.service.fecha();
    const d = new Date(f + 'T12:00:00');
    return DIAS_SEMANA[d.getDay()];
  });

  readonly horariosDelDia = computed(() => {
    const dia = this.diaSemanaFecha();
    return this.horariosDocente().filter((h) => h.diaSemana === dia);
  });

  readonly horarioSeleccionadoId = signal<string>('');

  readonly horarioSeleccionado = computed(() => {
    const id = this.horarioSeleccionadoId();
    return this.horariosDelDia().find((h) => h.id === id) ?? null;
  });

  readonly tituloFecha = computed(() => formatFechaLarga(this.service.fecha()));
  readonly stats = computed(() => this.service.getStats());

  readonly filtered = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const list = this.service.estudiantes();
    if (!q) return list;
    return list.filter((e) => {
      const nombre = (e.nombre || '').toLowerCase();
      const id = (e.id || '').toLowerCase();
      return nombre.includes(q) || id.includes(q);
    });
  });

  formatFechaLarga = formatFechaLarga;

  getInitials(name: string): string {
    if (!name) return '';
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }

  private getInicioSemana(date: Date): Date {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = d.getDay(); // 0=Domingo
    const diff = day === 0 ? -6 : 1 - day; // lunes como inicio
    d.setDate(d.getDate() + diff);
    return d;
  }

  async iniciarSesion(horarioId: string, fecha: string = this.hoy): Promise<void> {
    if (fecha !== this.hoy) return;
    await this.service.actualizarFecha(fecha);
    this.horarioSeleccionadoId.set(horarioId);
    const h = this.horariosDocente().find((x) => x.id === horarioId);
    if (h) {
      await this.service.actualizarCurso(h.curso);
      await this.service.actualizarGrupo(h.grupo);
    }
    this.sesionActiva.set(true);
  }

  volverASeleccion(): void {
    this.sesionActiva.set(false);
    this.horarioSeleccionadoId.set('');
  }

  onFechaChange(value: string): void {
    void this.service.actualizarFecha(value);
    this.horarioSeleccionadoId.set('');
  }

  async onHorarioChange(horarioId: string): Promise<void> {
    this.horarioSeleccionadoId.set(horarioId);
    const h = this.horariosDelDia().find((x) => x.id === horarioId);
    if (h) {
      await this.service.actualizarCurso(h.curso);
      await this.service.actualizarGrupo(h.grupo);
    }
  }

  async guardar(): Promise<void> {
    this.isSaving.set(true);
    try {
      const ok = await this.service.guardar();
      if (ok) {
        const s = this.stats();
        this.toast.show(`Asistencia guardada: ${s.presentes}/${s.total} presentes.`, 'success');
      } else {
        this.toast.show('No se pudo guardar la asistencia. Revisá tu conexión.', 'error');
      }
    } finally {
      this.isSaving.set(false);
    }
  }
}

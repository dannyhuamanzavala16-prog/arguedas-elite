import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NEVER, of, switchMap } from 'rxjs';
import { AsistenciaService } from '../services/asistencia.service';
import { ToastService } from '../../shared/components/toast/toast.service';
import { HorariosService } from '../../admin/services/horarios.service';
import { DocentesService } from '../../admin/services/docentes.service';
import { AuthService } from '../../auth/services/auth.service';
import { Horario } from '../../shared/models/horario.model';

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

interface CicloRango {
  ciclo: string;
  inicio: Date;
  fin: Date;
  label: string;
}

function getCicloRango(ciclo: string): CicloRango | null {
  const m = ciclo.match(/^(\d{4})-(1|2)$/);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const sem = m[2] === '1' ? 1 : 2;
  const inicio = sem === 1 ? new Date(year, 0, 1) : new Date(year, 5, 1);
  const fin = sem === 1 ? new Date(year, 2, 0) : new Date(year, 7, 31); // fin de Feb / fin de Ago
  const fmt = (d: Date) => d.toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' });
  const label = `${ciclo} (desde ${fmt(inicio)} hasta ${fmt(fin)})`;
  return { ciclo, inicio, fin, label };
}

function getCicloActualPorFecha(date: Date): string {
  const year = Math.min(2030, Math.max(2026, date.getFullYear()));
  const month = date.getMonth() + 1;
  const sem: 1 | 2 = month <= 5 ? 1 : 2;
  return `${year}-${sem}`;
}

interface ClaseBase {
  fecha: string;
  diaLabel: string;
  diaCorto: string;
  esHoy: boolean;
  esPasada: boolean;
  horario: Horario;
}

interface ClaseSemana extends ClaseBase {
  registrada: boolean;
  habilitada: boolean;
}

interface SemanaBase {
  inicio: string;
  fin: string;
  label: string;
  clases: ClaseBase[];
}

interface SemanaAsistencia extends SemanaBase {
  esActual: boolean;
  esPasada: boolean;
  expandible: boolean;
  registradas: number;
  clases: ClaseSemana[];
}

interface MesGrupo {
  key: string; // YYYY-MM
  label: string;
  semanas: SemanaAsistencia[];
  registradas: number;
  totalClases: number;
}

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

function formatFecha(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatRangoSemana(inicio: Date, fin: Date): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long' };
  return `Semana del ${inicio.toLocaleDateString('es-PE', opts)} al ${fin.toLocaleDateString('es-PE', opts)}`;
}

function getDocId(fecha: string, curso: string, grupo: string): string {
  const clean = (str: string) =>
    str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  return `${fecha}_${clean(curso)}_${clean(grupo)}`;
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
              {{ cicloRango()?.label ?? docenteCiclo() }}
            </h2>

            @if (meses() === undefined) {
              <div class="space-y-sm animate-pulse">
                @for (i of [1, 2, 3]; track i) {
                  <div class="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/10 p-md">
                    <div class="flex items-center justify-between gap-sm">
                      <div class="space-y-2 flex-1">
                        <div class="h-4 bg-on-surface/10 rounded w-56"></div>
                        <div class="h-3 bg-on-surface/10 rounded w-36"></div>
                      </div>
                      <div class="h-6 bg-on-surface/10 rounded-full w-16"></div>
                    </div>
                  </div>
                }
              </div>
            } @else if (meses()!.length === 0) {
              <div class="bg-surface-container-lowest rounded-xl shadow-md border border-outline-variant/10 p-lg text-on-surface-variant">
                <p class="font-label-md text-label-md font-bold mb-xs">No tienes clases programadas en este periodo</p>
                <p class="font-body-sm text-body-sm">Cuando el administrador te asigne horarios, aparecerán aquí.</p>
              </div>
            } @else {
              <div class="space-y-md">
                @for (m of meses()!; track m.key) {
                  <div class="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/10 overflow-hidden"
                       [class.border-primary/30]="mesExpandido() === m.key">
                    <button
                      type="button"
                      class="w-full p-md flex items-center justify-between gap-sm text-left hover:bg-surface-container-low transition-colors"
                      (click)="toggleMes(m.key)"
                    >
                      <div class="min-w-0">
                        <p class="font-label-md text-label-md text-primary font-bold">{{ m.label }}</p>
                        <p class="font-body-sm text-body-sm text-on-surface-variant">
                          {{ m.semanas.length }} semana(s) · {{ m.totalClases }} clase(s) · {{ m.registradas }} registradas
                        </p>
                      </div>
                      <span class="material-symbols-outlined text-[20px] text-on-surface-variant">
                        {{ mesExpandido() === m.key ? 'expand_less' : 'expand_more' }}
                      </span>
                    </button>

                    @if (mesExpandido() === m.key) {
                      <div class="px-md pb-md space-y-sm">
                        @for (s of m.semanas; track s.inicio) {
                          <div class="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/10 overflow-hidden"
                               [class.border-primary/30]="semanaExpandida() === s.inicio">
                            <button
                              type="button"
                              class="w-full p-md flex items-center justify-between gap-sm text-left transition-colors"
                              [class.hover:bg-surface-container-low]="s.expandible"
                              [class.cursor-not-allowed]="!s.expandible"
                              [class.opacity-60]="!s.expandible"
                              [disabled]="!s.expandible"
                              (click)="toggleSemana(s.inicio)"
                            >
                              <div class="min-w-0">
                                <p class="font-label-md text-label-md text-primary font-bold">{{ s.label }}</p>
                                <p class="font-body-sm text-body-sm text-on-surface-variant">
                                  {{ s.clases.length }} clase(s) · {{ s.registradas }} registradas
                                </p>
                              </div>
                              <div class="flex items-center gap-sm shrink-0">
                                @if (s.esActual) {
                                  <span class="shrink-0 inline-flex items-center px-2 py-1 rounded-full bg-primary/10 text-primary font-label-sm text-label-sm">Actual</span>
                                } @else if (s.esPasada) {
                                  <span class="shrink-0 inline-flex items-center px-2 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm">Pasada</span>
                                } @else {
                                  <span class="shrink-0 inline-flex items-center px-2 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm">Próxima</span>
                                }
                                <span class="material-symbols-outlined text-[20px] text-on-surface-variant">
                                  {{ semanaExpandida() === s.inicio ? 'expand_less' : 'expand_more' }}
                                </span>
                              </div>
                            </button>

                            @if (s.expandible && semanaExpandida() === s.inicio) {
                              <div class="px-md pb-md">
                                @if (s.clases.length === 0) {
                                  <p class="font-body-sm text-body-sm text-on-surface-variant bg-surface-container rounded-lg px-md py-sm">
                                    No tienes clases programadas en esta semana.
                                  </p>
                                } @else {
                                  <div class="space-y-2">
                                    @for (c of s.clases; track c.fecha + c.horario.id) {
                                      <div
                                        class="bg-surface-container-lowest rounded-lg shadow-sm border px-md py-sm flex flex-col md:flex-row md:items-center md:justify-between gap-sm transition-all"
                                        [class.border-primary/30]="c.habilitada"
                                        [class.border-outline-variant/10]="!c.habilitada"
                                        [class.opacity-80]="!c.habilitada"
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
                                          @if (c.registrada) {
                                            <span class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-green-100 text-green-800 font-label-sm text-label-sm">Registrada</span>
                                          } @else if (c.esHoy) {
                                            <span class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-green-100 text-green-800 font-label-sm text-label-sm">Hoy</span>
                                          } @else if (c.esPasada) {
                                            <span class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-100 text-amber-800 font-label-sm text-label-sm">Pendiente</span>
                                          } @else {
                                            <span class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm">{{ c.diaCorto }}</span>
                                          }
                                        </div>

                                        <div class="flex flex-wrap gap-2 shrink-0">
                                          @if (c.registrada) {
                                            <button type="button" class="px-md py-sm bg-surface-container-low text-primary border border-primary/30 font-label-md text-label-md rounded-lg hover:bg-primary/5 transition-all flex items-center justify-center gap-xs" (click)="verSesion(c.horario.id!, c.fecha)">
                                              <span class="material-symbols-outlined text-[18px]">visibility</span> Ver
                                            </button>
                                          }
                                          @if (c.habilitada && !c.registrada) {
                                            <button type="button" class="px-md py-sm bg-primary text-on-primary font-label-md text-label-md rounded-lg hover:bg-primary/90 transition-all shadow-sm flex items-center justify-center gap-xs" (click)="iniciarSesion(c.horario.id!, c.fecha)">
                                              <span class="material-symbols-outlined text-[18px]">how_to_reg</span>
                                              {{ c.esHoy ? 'Llamar asistencia' : 'Registrar asistencia' }}
                                            </button>
                                          }
                                          @if (c.registrada && c.esHoy && dentroDeHoraClase(c.horario)) {
                                            <button type="button" class="px-md py-sm bg-primary text-on-primary font-label-md text-label-md rounded-lg hover:bg-primary/90 transition-all shadow-sm flex items-center justify-center gap-xs" (click)="iniciarSesion(c.horario.id!, c.fecha)">
                                              <span class="material-symbols-outlined text-[18px]">edit</span> Editar
                                            </button>
                                          }
                                          @if (!c.habilitada && !c.registrada) {
                                            <button type="button" disabled class="px-md py-sm bg-surface-container text-on-surface-variant font-label-md text-label-md rounded-lg border border-outline-variant/30 cursor-not-allowed opacity-70 flex items-center justify-center gap-xs">
                                              <span class="material-symbols-outlined text-[18px]">how_to_reg</span> Disponible el {{ c.diaCorto }}
                                            </button>
                                          }
                                        </div>
                                      </div>
                                    }
                                  </div>
                                }
                              </div>
                            }
                          </div>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </section>
        </div>
      } @else {
        <!-- Registro de asistencia -->
        <!-- Header -->
        <div class="flex flex-col md:flex-row md:items-start justify-between gap-md mb-lg">
          <div>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-primary font-label-sm text-label-sm hover:underline mb-xs"
              (click)="volverASeleccion()"
            >
              <span class="material-symbols-outlined text-[18px]">arrow_back</span>
              Volver
            </button>
            @if (horarioSeleccionado(); as h) {
              <h1 class="font-headline-lg text-headline-md md:text-headline-lg text-primary tracking-tight font-bold">
                {{ h.curso }}
              </h1>
              <p class="font-body-sm text-body-sm text-on-surface-variant mt-1 capitalize">
                {{ tituloFecha() }} · {{ h.horaInicio }} - {{ h.horaFin }}
              </p>
              <p class="font-body-sm text-body-sm text-on-surface-variant">
                Grupo {{ h.grupo }}@if (h.aula) { · Aula {{ h.aula }} }
              </p>
            } @else {
              <h1 class="font-headline-lg text-headline-md md:text-headline-lg text-primary tracking-tight font-bold">
                Registro de Asistencia
              </h1>
            }
          </div>
          <div class="w-full md:w-auto">
            @if (soloLectura()) {
              <span class="inline-flex items-center gap-1 px-md py-sm rounded-lg bg-surface-container text-on-surface-variant font-label-md text-label-md border border-outline-variant/30">
                <span class="material-symbols-outlined text-[18px]">visibility</span>
                Solo lectura
              </span>
            } @else {
              <button
                class="w-full md:w-auto px-md py-sm bg-primary text-on-primary font-label-md text-label-md rounded-lg hover:bg-primary/90 transition-all shadow-md flex items-center justify-center gap-xs disabled:opacity-60 disabled:cursor-not-allowed active:scale-95"
                (click)="guardar()"
                [disabled]="isSaving() || !horarioSeleccionadoId() || botonGuardarDeshabilitado()"
              >
                @if (!isSaving()) {
                  <span class="material-symbols-outlined text-[18px]">{{ textoBotonGuardar() === 'Editar' ? 'edit' : 'save' }}</span>
                } @else {
                  <span class="material-symbols-outlined text-[18px] animate-spin">sync</span>
                }
                {{ isSaving() ? 'Guardando...' : textoBotonGuardar() }}
              </button>
            }
          </div>
        </div>

        <!-- Table -->
        <div class="bg-surface-container-lowest rounded-xl shadow-md border border-outline-variant/10 overflow-hidden">

          <!-- Desktop -->
          <div class="hidden md:block overflow-x-auto">
            @if (service.loading()) {
              <table class="w-full text-left border-collapse animate-pulse">
                <thead>
                  <tr class="bg-surface-container border-b border-outline-variant/20">
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider w-16">#</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Estudiante</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">ID Académico</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider text-center">Asistencia</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Notas</th>
                  </tr>
                </thead>
                <tbody>
                  @for (i of [1, 2, 3, 4, 5]; track i) {
                    <tr class="border-b border-outline-variant/10">
                      <td class="px-md py-sm"><div class="h-4 bg-on-surface/10 rounded w-6"></div></td>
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
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider w-16">#</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Estudiante</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">ID Académico</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider text-center">Asistencia</th>
                    <th class="px-md py-sm font-label-sm text-label-sm uppercase text-on-surface-variant tracking-wider">Notas</th>
                  </tr>
                </thead>
                <tbody>
                  @for (est of service.estudiantes(); track est.id; let i = $index) {
                    <tr class="border-b border-outline-variant/10 hover:bg-surface-container-low transition-colors">
                      <td class="px-md py-sm font-label-md text-label-md text-on-surface-variant">{{ i + 1 }}</td>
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
                          <button type="button" (click)="service.marcarEstudiante(est.id, true)" [disabled]="soloLectura()"
                            class="px-3 py-1.5 rounded-lg text-label-sm font-label-sm border transition-all disabled:cursor-default disabled:opacity-100"
                            [class.bg-green-100]="est.presente === true"
                            [class.border-green-600]="est.presente === true"
                            [class.text-green-800]="est.presente === true"
                            [class.border-outline-variant]="est.presente !== true"
                            [class.text-on-surface-variant]="est.presente !== true"
                          >Presente</button>
                          <button type="button" (click)="service.marcarEstudiante(est.id, false)" [disabled]="soloLectura()"
                            class="px-3 py-1.5 rounded-lg text-label-sm font-label-sm border transition-all disabled:cursor-default disabled:opacity-100"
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
                          [readonly]="soloLectura()"
                          class="bg-transparent border-b border-transparent focus:border-primary outline-none text-body-sm py-1 w-full italic opacity-80 focus:opacity-100 transition-all read-only:cursor-default"
                        />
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
              @for (est of service.estudiantes(); track est.id; let i = $index) {
                <div class="p-md space-y-sm">
                  <div class="flex items-center gap-md">
                    <span class="w-7 h-7 rounded-full bg-surface-container text-on-surface-variant flex items-center justify-center font-label-sm text-label-sm font-bold shrink-0">{{ i + 1 }}</span>
                    <div class="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">{{ getInitials(est.nombre) }}</div>
                    <div class="min-w-0">
                      <p class="font-label-md text-label-md font-bold truncate">{{ est.nombre }}</p>
                      <p class="font-body-sm text-body-sm text-on-surface-variant font-mono">{{ est.id }}</p>
                    </div>
                  </div>
                  <div class="flex gap-2">
                    <button type="button" (click)="service.marcarEstudiante(est.id, true)" [disabled]="soloLectura()"
                      class="flex-1 py-2 rounded-lg text-label-sm border disabled:cursor-default disabled:opacity-100"
                      [class.bg-green-100]="est.presente === true"
                      [class.border-green-600]="est.presente === true"
                      [class.text-green-800]="est.presente === true"
                      [class.border-outline-variant]="est.presente !== true"
                    >Presente</button>
                    <button type="button" (click)="service.marcarEstudiante(est.id, false)" [disabled]="soloLectura()"
                      class="flex-1 py-2 rounded-lg text-label-sm border disabled:cursor-default disabled:opacity-100"
                      [class.bg-red-100]="est.presente === false"
                      [class.border-red-600]="est.presente === false"
                      [class.text-red-800]="est.presente === false"
                      [class.border-outline-variant]="est.presente !== false"
                    >Ausente</button>
                  </div>
                  <input type="text" placeholder="Nota (opcional)..."
                    [ngModel]="est.nota"
                    (ngModelChange)="service.actualizarNota(est.id, $event)"
                    [readonly]="soloLectura()"
                    class="w-full bg-surface-container border border-outline-variant/35 rounded-lg py-2 px-3 text-body-sm outline-none read-only:cursor-default"
                  />
                </div>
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
  private readonly docentesService = inject(DocentesService);
  private readonly auth = inject(AuthService);
  private readonly firestore = inject(Firestore);

  readonly isSaving = signal(false);
  readonly sesionActiva = signal(false);
  readonly soloLectura = signal(false);
  private readonly refreshSemana = signal(0);

  readonly hoy = getTodayString();
  readonly fechaHoyLarga = formatFechaLarga(this.hoy);
  readonly docenteCodigo = computed(() => this.auth.getUsuario()?.username ?? '');

  readonly docenteCiclo = computed(() => {
    const cod = this.docenteCodigo().replace(/^#/, '');
    const doc = this.docentesService.docentes().find((d) => d.codigo.replace(/^#/, '') === cod);
    return doc?.ciclo || getCicloActualPorFecha(new Date());
  });

  readonly cicloRango = computed(() => getCicloRango(this.docenteCiclo()));

  readonly semanaExpandida = signal('');
  private semanaInit = false;

  private readonly _initSemana = effect(() => {
    const semanas = this.clasesSemanaBase();
    if (!semanas.length || this.semanaInit) return;
    const hoy = this.hoy;
    const actual = semanas.find((s) => hoy >= s.inicio && hoy <= s.fin);
    this.semanaExpandida.set(actual?.inicio ?? semanas[0]?.inicio ?? '');
    this.semanaInit = true;
  });

  readonly horariosDocente = computed(() => {
    const cod = this.docenteCodigo().replace(/^#/, '');
    if (!cod) return [];
    return this.horariosService.horarios().filter((h) => h.docenteCodigo.replace(/^#/, '') === cod);
  });

  private readonly clasesSemanaBase = computed<SemanaBase[]>(() => {
    this.refreshSemana();
    const horarios = this.horariosDocente();
    const rango = this.cicloRango();
    const hoy = this.hoy;
    if (!rango) return [];

    const inicioGeneral = this.getInicioSemana(new Date(rango.inicio));
    const finCiclo = new Date(rango.fin);
    finCiclo.setHours(23, 59, 59, 999);

    const semanas: SemanaBase[] = [];
    let cursor = new Date(inicioGeneral);
    let guard = 0;
    while (cursor <= finCiclo && guard < 30) {
      guard++;
      const inicio = new Date(cursor);
      const fin = new Date(inicio);
      fin.setDate(inicio.getDate() + 6);
      const clases: ClaseBase[] = [];

      for (let i = 0; i < 7; i++) {
        const d = new Date(inicio);
        d.setDate(inicio.getDate() + i);
        if (d < rango.inicio || d > finCiclo) continue;
        const fecha = formatFecha(d);
        const dia = DIAS_SEMANA[d.getDay()];
        const diaLabel = d.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
        const diaCorto = d.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' });
        const delDia = horarios
          .filter((h) => h.diaSemana === dia)
          .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));

        for (const h of delDia) {
          clases.push({
            fecha,
            diaLabel,
            diaCorto,
            esHoy: fecha === hoy,
            esPasada: fecha < hoy,
            horario: h,
          });
        }
      }

      semanas.push({
        inicio: formatFecha(inicio),
        fin: formatFecha(fin),
        label: formatRangoSemana(inicio, fin),
        clases,
      });

      cursor.setDate(cursor.getDate() + 7);
    }

    return semanas;
  });

  /** El gate depende del perfil de auth, no de una lectura única de Firestore:
   *  getAll().take(1) podía completarse antes de que los signals atados al uid
   *  tuvieran datos y dejaba el estado vacío colgado hasta recargar. */
  private readonly semanasInput = computed(() => ({
    base: this.clasesSemanaBase(),
    authListo: this.auth.isLoaded(),
  }));

  readonly semanas = toSignal<SemanaAsistencia[] | undefined>(
    toObservable(this.semanasInput).pipe(
      switchMap(({ base: semanasBase, authListo }) => {
        if (semanasBase.every((s) => s.clases.length === 0)) {
          return authListo ? of([] as SemanaAsistencia[]) : NEVER;
        }
        const hoy = this.hoy;
        return Promise.all(
          semanasBase.map(async (s): Promise<SemanaAsistencia> => {
            const clases = await Promise.all(
              s.clases.map(async (c): Promise<ClaseSemana> => {
                if (!c.esHoy && !c.esPasada) {
                  return { ...c, registrada: false, habilitada: false };
                }
                try {
                  const ref = doc(this.firestore, 'asistencias', getDocId(c.fecha, c.horario.curso, c.horario.grupo));
                  const snap = await getDoc(ref);
                  const registrada = snap.exists();
                  return { ...c, registrada, habilitada: c.esHoy || !registrada };
                } catch {
                  return { ...c, registrada: false, habilitada: c.esHoy };
                }
              })
            );
            const esActual = hoy >= s.inicio && hoy <= s.fin;
            const esPasada = s.fin < hoy;
            return {
              ...s,
              esActual,
              esPasada,
              expandible: esActual || esPasada,
              registradas: clases.filter((c) => c.registrada).length,
              clases,
            };
          })
        );
      })
    ),
    { initialValue: undefined }
  );

  readonly meses = computed<MesGrupo[] | undefined>(() => {
    const semanas = this.semanas();
    if (semanas === undefined) return undefined;
    const map = new Map<string, MesGrupo>();
    for (const s of semanas) {
      const key = s.inicio.slice(0, 7); // YYYY-MM
      if (!map.has(key)) {
        const d = new Date(s.inicio + 'T12:00:00');
        const label = d.toLocaleDateString('es-PE', { month: 'long', year: 'numeric' });
        map.set(key, { key, label: label.charAt(0).toUpperCase() + label.slice(1), semanas: [], registradas: 0, totalClases: 0 });
      }
      const g = map.get(key)!;
      g.semanas.push(s);
      g.registradas += s.registradas;
      g.totalClases += s.clases.length;
    }
    return Array.from(map.values());
  });

  readonly mesExpandido = signal('');
  private mesInit = false;

  private readonly _initMes = effect(() => {
    const meses = this.meses();
    if (!meses?.length || this.mesInit) return;
    const hoyMes = this.hoy.slice(0, 7);
    const actual = meses.find((m) => m.key === hoyMes);
    this.mesExpandido.set(actual?.key ?? meses[0]?.key ?? '');
    this.mesInit = true;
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

  readonly dentroDeHorario = computed(() => {
    const h = this.horarioSeleccionado();
    if (!h) return false;
    if (this.service.fecha() !== this.hoy) return false;
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const [hiH, hiM] = h.horaInicio.split(':').map(Number);
    const [hfH, hfM] = h.horaFin.split(':').map(Number);
    return nowMin >= hiH * 60 + hiM && nowMin <= hfH * 60 + hfM;
  });

  dentroDeHoraClase(h: { horaInicio: string; horaFin: string }): boolean {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const [hiH, hiM] = h.horaInicio.split(':').map(Number);
    const [hfH, hfM] = h.horaFin.split(':').map(Number);
    return nowMin >= hiH * 60 + hiM && nowMin <= hfH * 60 + hfM;
  }

  readonly textoBotonGuardar = computed(() => {
    if (!this.service.registrada()) return 'Guardar';
    return this.dentroDeHorario() ? 'Editar' : 'Guardar';
  });

  readonly botonGuardarDeshabilitado = computed(() => {
    if (this.service.registrada() && !this.dentroDeHorario()) return true;
    return false;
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
    if (fecha > this.hoy) return;
    this.soloLectura.set(false);
    await this.service.actualizarFecha(fecha);
    this.horarioSeleccionadoId.set(horarioId);
    const h = this.horariosDocente().find((x) => x.id === horarioId);
    if (h) {
      await this.service.actualizarCurso(h.curso);
      await this.service.actualizarGrupo(h.grupo);
    }
    this.sesionActiva.set(true);
  }

  async verSesion(horarioId: string, fecha: string): Promise<void> {
    this.soloLectura.set(true);
    await this.service.actualizarFecha(fecha);
    this.horarioSeleccionadoId.set(horarioId);
    const h = this.horariosDocente().find((x) => x.id === horarioId);
    if (h) {
      await this.service.actualizarCurso(h.curso);
      await this.service.actualizarGrupo(h.grupo);
    }
    this.sesionActiva.set(true);
  }

  toggleMes(key: string): void {
    this.mesExpandido.update((actual) => (actual === key ? '' : key));
  }

  toggleSemana(inicio: string): void {
    this.semanaExpandida.update((actual) => (actual === inicio ? '' : inicio));
  }

  volverASeleccion(): void {
    this.sesionActiva.set(false);
    this.horarioSeleccionadoId.set('');
    this.refreshSemana.update((v) => v + 1);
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
        const s = this.service.getStats();
        this.toast.show(`Asistencia guardada: ${s.presentes}/${s.total} presentes.`, 'success');
      } else {
        this.toast.show('No se pudo guardar la asistencia. Revisá tu conexión.', 'error');
      }
    } finally {
      this.isSaving.set(false);
    }
  }
}

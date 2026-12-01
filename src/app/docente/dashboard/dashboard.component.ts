import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Firestore, doc, docData } from '@angular/fire/firestore';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap, map, take } from 'rxjs';
import { AuthService } from '../../auth/services/auth.service';
import { MaterialesDocenteService } from '../services/materiales.service';
import { HorariosService } from '../../admin/services/horarios.service';
import { Horario } from '../../shared/models/horario.model';

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

function getTodayString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDocId(fecha: string, curso: string, grupo: string): string {
  const clean = (str: string) =>
    str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  return `${fecha}_${clean(curso)}_${clean(grupo)}`;
}

interface AsistenciaHoy {
  registrada: boolean;
  presentes: number;
  total: number;
  porcentaje: number;
}

@Component({
  selector: 'app-docente-dashboard',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="p-md md:p-lg space-y-lg max-w-container-max mx-auto w-full">
      <!-- Greeting -->
      <header>
        <h1 class="font-headline-lg text-headline-md md:text-headline-lg text-primary font-bold tracking-tight">
          Hola, {{ nombre() }}
        </h1>
        <p class="font-body-sm text-body-sm text-on-surface-variant capitalize">{{ fechaHoy }}</p>
      </header>

      <!-- Quick actions -->
      <section class="grid grid-cols-1 sm:grid-cols-2 gap-gutter">
        <a
          routerLink="/docente/asistencia"
          class="group flex items-center gap-md bg-primary text-on-primary p-md rounded-xl shadow-md hover:bg-primary/90 transition-all"
        >
          <div class="w-12 h-12 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[26px]">how_to_reg</span>
          </div>
          <div class="min-w-0">
            <p class="font-label-md text-label-md font-bold">Tomar asistencia</p>
            <p class="font-body-sm text-body-sm text-on-primary/70">
              @if (horariosHoy().length > 0) {
                {{ horariosHoy().length }} clase(s) programada(s) hoy
              } @else {
                Ver registro de asistencia
              }
            </p>
          </div>
          <span class="material-symbols-outlined ml-auto opacity-70 group-hover:translate-x-0.5 transition-transform">arrow_forward</span>
        </a>

        <a
          routerLink="/docente/materiales"
          class="group flex items-center gap-md bg-white p-md rounded-xl custom-shadow border border-outline-variant/20 hover:-translate-y-0.5 transition-all"
        >
          <div class="w-12 h-12 rounded-lg bg-secondary/10 text-secondary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[26px]">book</span>
          </div>
          <div class="min-w-0">
            <p class="font-label-md text-label-md font-bold text-primary">Ver materiales</p>
            <p class="font-body-sm text-body-sm text-on-surface-variant">Archivos de tus cursos</p>
          </div>
          <span class="material-symbols-outlined ml-auto text-on-surface-variant opacity-70 group-hover:translate-x-0.5 transition-transform">arrow_forward</span>
        </a>
      </section>

      <!-- Detail grid -->
      <section class="grid grid-cols-1 lg:grid-cols-2 gap-gutter">
        <!-- Clases de hoy -->
        <div class="bg-white p-md rounded-xl custom-shadow border-l-4 border-tertiary flex flex-col">
          <div class="flex justify-between items-start mb-base">
            <div>
              <p class="text-on-surface-variant font-label-md uppercase tracking-wider">Clases de hoy</p>
              <p class="font-label-sm text-label-sm text-on-surface-variant capitalize">{{ diaHoy }}</p>
            </div>
            <div class="bg-tertiary/10 p-xs rounded-lg text-tertiary">
              <span class="material-symbols-outlined">calendar_today</span>
            </div>
          </div>

          @if (horariosLoading()) {
            <div class="space-y-sm animate-pulse">
              @for (i of [1, 2]; track i) {
                <div class="p-sm rounded-lg bg-surface-container-low space-y-2">
                  <div class="h-4 bg-on-surface/10 rounded w-2/3"></div>
                  <div class="h-3 bg-on-surface/10 rounded w-1/2"></div>
                </div>
              }
            </div>
          } @else if (horariosHoy().length === 0) {
            <div class="flex-1 flex flex-col justify-center gap-sm">
              <span class="inline-flex w-fit items-center gap-1 px-2 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm">
                <span class="material-symbols-outlined text-[16px]">event_busy</span>
                Sin clases programadas
              </span>
              <p class="font-body-sm text-body-sm text-on-surface-variant">
                No tienes horarios asignados para hoy.
              </p>
            </div>
          } @else {
            <ul class="space-y-sm">
              @for (h of horariosHoy(); track h.id) {
                <li class="flex items-start justify-between gap-sm p-sm rounded-lg bg-surface-container-low">
                  <div class="min-w-0">
                    <p class="font-label-md text-label-md text-on-surface truncate">{{ h.curso }}</p>
                    <p class="font-label-sm text-label-sm text-on-surface-variant">
                      Grupo {{ h.grupo }} · {{ h.horaInicio }} - {{ h.horaFin }}
                      @if (h.aula) { · Aula {{ h.aula }} }
                    </p>
                  </div>
                  @if (asistenciaHoy(); as a) {
                    @if (horarioPrincipal()?.id === h.id) {
                      <span
                        class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full font-label-sm text-label-sm"
                        [class.bg-green-100]="a.registrada"
                        [class.text-green-800]="a.registrada"
                        [class.bg-tertiary/10]="!a.registrada"
                        [class.text-tertiary]="!a.registrada"
                      >
                        <span class="material-symbols-outlined text-[14px]">{{ a.registrada ? 'check_circle' : 'pending' }}</span>
                        {{ a.registrada ? a.porcentaje + '%' : 'Pendiente' }}
                      </span>
                    }
                  }
                </li>
              }
            </ul>
            <a routerLink="/docente/asistencia" class="mt-sm text-primary font-label-sm text-label-sm hover:underline">
              Ir a tomar asistencia →
            </a>
          }
        </div>

        <!-- Recent materials -->
        <div class="bg-white p-md rounded-xl custom-shadow border-l-4 border-secondary flex flex-col">
          <div class="flex justify-between items-start mb-base">
            <p class="text-on-surface-variant font-label-md uppercase tracking-wider">Materiales recientes</p>
            <div class="bg-secondary/10 p-xs rounded-lg text-secondary">
              <span class="material-symbols-outlined">book</span>
            </div>
          </div>

          @if (materialesService.loading()) {
            <div class="space-y-sm animate-pulse">
              @for (i of [1, 2, 3]; track i) {
                <div class="flex items-center gap-sm">
                  <div class="w-9 h-9 rounded-lg bg-on-surface/10"></div>
                  <div class="flex-1 space-y-1">
                    <div class="h-3.5 bg-on-surface/10 rounded w-3/4"></div>
                    <div class="h-3 bg-on-surface/10 rounded w-1/3"></div>
                  </div>
                </div>
              }
            </div>
          } @else if (materialesRecientes().length === 0) {
            <p class="font-body-sm text-body-sm text-on-surface-variant">
              Todavía no hay materiales disponibles.
            </p>
          } @else {
            <ul class="divide-y divide-outline-variant/10">
              @for (mat of materialesRecientes(); track mat.id) {
                <li class="flex items-center gap-sm py-2">
                  <div
                    [class]="'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ' + (mat.colorClase || 'bg-primary/10 text-primary')"
                  >
                    <span class="material-symbols-outlined text-[20px]">{{ mat.icono || 'description' }}</span>
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="font-label-md text-label-md truncate">{{ mat.nombre }}</p>
                    <p class="font-label-sm text-label-sm text-on-surface-variant truncate">
                      {{ mat.curso }} · {{ mat.fecha }}
                    </p>
                  </div>
                </li>
              }
            </ul>
            <a routerLink="/docente/materiales" class="mt-auto pt-sm text-primary font-label-sm text-label-sm hover:underline">
              Ver todos →
            </a>
          }
        </div>
      </section>
    </div>
  `,
})
export class DocenteDashboardComponent {
  private readonly firestore = inject(Firestore);
  protected readonly auth = inject(AuthService);
  protected readonly horariosService = inject(HorariosService);
  protected readonly materialesService = inject(MaterialesDocenteService);

  readonly nombre = computed(() => this.auth.getUsuario()?.nombre ?? 'Docente');
  private readonly docenteCodigo = computed(() => this.auth.getUsuario()?.username ?? '');
  protected readonly horariosLoading = signal(true);

  constructor() {
    this.horariosService.getAll().pipe(take(1)).subscribe({
      next: () => this.horariosLoading.set(false),
      error: () => this.horariosLoading.set(false),
    });
  }

  readonly fechaHoy = new Date().toLocaleDateString('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  private readonly hoy = getTodayString();
  readonly diaHoy = DIAS_SEMANA[new Date().getDay()];

  readonly horariosHoy = computed(() => {
    const cod = this.docenteCodigo().replace(/^#/, '');
    if (!cod) return [] as Horario[];
    return this.horariosService
      .horarios()
      .filter((h) => h.docenteCodigo.replace(/^#/, '') === cod && h.diaSemana === this.diaHoy)
      .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  });

  /** Horario principal para mostrar estado de asistencia (el primero del día). */
  readonly horarioPrincipal = computed<Horario | null>(() => this.horariosHoy()[0] ?? null);

  readonly asistenciaHoy = toSignal(
    toObservable(this.horarioPrincipal).pipe(
      switchMap((h) => {
        if (!h) return of(null);
        const ref = doc(this.firestore, 'asistencias', getDocId(this.hoy, h.curso, h.grupo));
        return docData(ref).pipe(
          map((data: any): AsistenciaHoy => {
            if (!data?.estudiantes) return { registrada: false, presentes: 0, total: 0, porcentaje: 0 };
            const list = data.estudiantes as any[];
            const total = list.length;
            const presentes = list.filter((e) => e.presente === true).length;
            const porcentaje = total > 0 ? Math.round((presentes / total) * 100) : 0;
            return { registrada: true, presentes, total, porcentaje };
          })
        );
      })
    ),
    { initialValue: null as AsistenciaHoy | null }
  );

  readonly materialesRecientes = computed(() =>
    [...this.materialesService.materiales()]
      .sort((a, b) => (b.createdAt ?? b.fecha ?? '').localeCompare(a.createdAt ?? a.fecha ?? ''))
      .slice(0, 4)
  );
}

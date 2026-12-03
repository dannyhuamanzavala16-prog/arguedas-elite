import { Component, computed, inject, signal, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { combineLatest, Subscription } from 'rxjs';
import { take } from 'rxjs/operators';
import { DocentesService } from '../services/docentes.service';
import { CursoAsignado, Docente } from '../../shared/models/docente.model';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { PaginationComponent } from '../../shared/components/pagination/pagination.component';
import { ConfirmService } from '../../shared/components/confirm/confirm.service';
import { ToastService } from '../../shared/components/toast/toast.service';
import { FotoService } from '../../shared/services/foto.service';
import { CatalogosService } from '../../shared/services/catalogos.service';
import { exportToPdf } from '../../shared/utils/pdf-export';

const AVATAR_COLORS = ['bg-primary-fixed', 'bg-tertiary-fixed', 'bg-outline-variant', 'bg-primary-fixed-dim', 'bg-secondary-container/20'];
const ROWS_PER_PAGE = 7;

@Component({
  selector: 'app-docentes',
  standalone: true,
  imports: [FormsModule, ModalComponent, PaginationComponent],
  template: `
    <div class="max-w-container-max mx-auto p-md md:p-lg">
      <!-- Header -->
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-md mb-lg">
        <div>
          <h2 class="font-headline-xl text-headline-md md:text-headline-xl text-primary-container mb-2">Panel de Docentes</h2>
          <p class="font-body-md text-body-md text-on-surface-variant">Administra la base de datos de docentes y sus asignaciones.</p>
        </div>
        <div class="flex flex-col sm:flex-row gap-sm w-full md:w-auto">
          <button class="w-full md:w-auto border border-outline/20 text-on-surface px-md py-sm rounded-lg font-label-md text-label-md flex items-center justify-center gap-2 hover:bg-surface-container transition-colors"
                  (click)="exportarPdf()">
            <span class="material-symbols-outlined">picture_as_pdf</span> Exportar PDF
          </button>
          <button class="w-full md:w-auto bg-primary text-on-primary px-md py-sm rounded-lg font-label-md text-label-md flex items-center justify-center gap-2 shadow-lg shadow-primary/20 hover:scale-[1.02] transition-transform"
                  (click)="openCreateModal()">
            <span class="material-symbols-outlined">person_add</span> Registrar Docente
          </button>
        </div>
      </div>

      <!-- Table Card -->
      <div class="bg-surface-container-lowest rounded-xl shadow-sm border border-outline/10 overflow-hidden">
        <!-- Toolbar / Filters -->
        <div class="p-md border-b border-outline/10">
          <h3 class="font-headline-sm text-headline-sm text-on-surface mb-md">Listado de Docentes</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md">
            <div>
              <label class="font-label-sm text-label-sm text-on-surface-variant block mb-1">Buscar por nombre</label>
              <input
                type="text"
                [(ngModel)]="filterNombre"
                (ngModelChange)="applyFilters()"
                placeholder="Escribe un nombre..."
                class="w-full bg-surface-container-lowest border border-outline-variant rounded-lg py-2 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all"
              />
            </div>
            <div>
              <label class="font-label-sm text-label-sm text-on-surface-variant block mb-1">Especialidad</label>
              <select
                [(ngModel)]="filterEspecialidad"
                (ngModelChange)="applyFilters()"
                class="w-full bg-surface-container-lowest border border-outline-variant rounded-lg py-2 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all"
              >
                <option value="">Todas</option>
                @for (e of especialidades(); track e) {
                  <option [value]="e">{{ e }}</option>
                }
              </select>
            </div>
            <div>
              <label class="font-label-sm text-label-sm text-on-surface-variant block mb-1">Estado</label>
              <select
                [(ngModel)]="filterEstado"
                (ngModelChange)="applyFilters()"
                class="w-full bg-surface-container-lowest border border-outline-variant rounded-lg py-2 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all"
              >
                <option value="">Todos</option>
                <option value="Activo">Activo</option>
                <option value="Pendiente">Pendiente</option>
              </select>
            </div>
            <div class="flex items-end">
              <button
                class="w-full border border-outline/20 px-md py-2 rounded-lg font-label-md text-label-md hover:bg-surface-container transition-colors"
                (click)="clearFilters()"
              >
                Limpiar
              </button>
            </div>
          </div>
        </div>

        @if (loading()) {
          <!-- Skeleton Loading -->
          <div class="hidden md:block overflow-x-auto animate-pulse">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-surface-container-low">
                  @for (col of [1,2,3,4,5,6]; track col) {
                    <th class="px-md py-sm"><div class="h-3 bg-on-surface/10 rounded w-16"></div></th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-outline/5">
                @for (row of [1,2,3,4,5]; track row) {
                  <tr>
                    <td class="px-md py-md"><div class="h-4 bg-on-surface/10 rounded w-20"></div></td>
                    <td class="px-md py-md">
                      <div class="flex items-center gap-sm">
                        <div class="w-8 h-8 rounded-full bg-on-surface/10 shrink-0"></div>
                        <div class="h-4 bg-on-surface/10 rounded w-32"></div>
                      </div>
                    </td>
                    <td class="px-md py-md"><div class="h-4 bg-on-surface/10 rounded w-24"></div></td>
                    <td class="px-md py-md"><div class="h-4 bg-on-surface/10 rounded w-28"></div></td>
                    <td class="px-md py-md"><div class="h-5 bg-on-surface/10 rounded-full w-16"></div></td>
                    <td class="px-md py-md"><div class="h-4 bg-on-surface/10 rounded w-12 ml-auto"></div></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="md:hidden animate-pulse space-y-md p-md">
            @for (row of [1,2,3]; track row) {
              <div class="flex items-center gap-sm">
                <div class="w-10 h-10 rounded-full bg-on-surface/10 shrink-0"></div>
                <div class="flex-1 space-y-2">
                  <div class="h-4 bg-on-surface/10 rounded w-2/3"></div>
                  <div class="h-3 bg-on-surface/10 rounded w-1/3"></div>
                </div>
              </div>
            }
          </div>
        } @else {
          <!-- Desktop Table (hidden on mobile) -->
          <div class="hidden md:block overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-surface-container-low">
                  <th class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Código</th>
                  <th class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Docente</th>
                  <th class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Especialidad</th>
                  <th class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Cursos</th>
                  <th class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Teléfono</th>
                  <th class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">Estado</th>
                  <th class="px-md py-sm font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider text-right">Acciones</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-outline/5">
                @for (doc of paginated(); track doc.codigo; let i = $index) {
                  <tr class="hover:bg-surface-container-low transition-colors group">
                    <td class="px-md py-md font-label-md text-label-md text-primary font-bold">{{ formatCodigo(doc.codigo) }}</td>
                  <td class="px-md py-md">
                    <div class="flex items-center gap-sm">
                      @if (doc.foto) {
                        <img [src]="doc.foto" alt="" class="w-8 h-8 rounded-full object-cover shrink-0 border border-outline/10" />
                      } @else {
                        <div class="w-8 h-8 rounded-full {{ getAvatarColor(i) }} flex items-center justify-center font-bold text-xs shrink-0">
                          {{ getInitials(doc.nombre) }}
                        </div>
                      }
                      <div>
                        <p class="font-label-md text-label-md text-on-surface">{{ doc.nombre }}</p>
                      </div>
                    </div>
                  </td>
                  <td class="px-md py-md font-body-md text-body-md">{{ doc.especialidad }}</td>
                    <td class="px-md py-md">
                      <div class="flex flex-wrap gap-1">
                        @for (c of doc.cursos; track c.curso + '-' + c.grupo) {
                          <span class="px-xs py-[2px] bg-secondary-container text-on-secondary-container rounded text-label-sm font-label-sm">{{ c.curso }} ({{ c.grupo }})</span>
                        }
                      </div>
                    </td>
                    <td class="px-md py-md font-body-md text-body-md">{{ doc.telefono || '—' }}</td>
                    <td class="px-md py-md">
                      <span class="px-sm py-1 rounded-full font-label-sm text-label-sm"
                            [class.bg-green-100]="doc.estado === 'Activo'" [class.text-green-700]="doc.estado === 'Activo'"
                            [class.bg-tertiary-fixed]="doc.estado === 'Pendiente'" [class.text-on-tertiary-fixed-variant]="doc.estado === 'Pendiente'">
                        {{ doc.estado }}
                      </span>
                    </td>
                    <td class="px-md py-md text-right">
                      <div class="flex justify-end gap-1">
                        <button class="w-9 h-9 flex items-center justify-center rounded-lg text-primary hover:bg-primary/10 transition-colors" title="Editar" (click)="openEditModal(doc)">
                          <span class="material-symbols-outlined">edit</span>
                        </button>
                        <button class="w-9 h-9 flex items-center justify-center rounded-lg text-error hover:bg-error/10 transition-colors" title="Eliminar" (click)="confirmDelete(doc.codigo)">
                          <span class="material-symbols-outlined">delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="text-center py-xl text-on-surface-variant font-body-md text-body-md">No hay docentes registrados</td></tr>
                }
              </tbody>
            </table>
          </div>

          <!-- Mobile Cards (visible only on mobile) -->
          <div class="md:hidden divide-y divide-outline/5">
            @for (doc of paginated(); track doc.codigo; let i = $index) {
              <div class="p-md space-y-sm">
                <div class="flex items-start justify-between gap-sm">
                  <div class="flex items-center gap-sm min-w-0">
                    @if (doc.foto) {
                      <img [src]="doc.foto" alt="" class="w-10 h-10 rounded-full object-cover shrink-0 border border-outline/10" />
                    } @else {
                      <div class="w-10 h-10 rounded-full {{ getAvatarColor(i) }} flex items-center justify-center font-bold text-xs shrink-0">
                        {{ getInitials(doc.nombre) }}
                      </div>
                    }
                    <div class="min-w-0">
                      <p class="font-label-md text-label-md text-on-surface truncate">{{ doc.nombre }}</p>
                    </div>
                  </div>
                  <div class="flex gap-1 shrink-0">
                    <button class="w-9 h-9 flex items-center justify-center rounded-lg text-primary hover:bg-primary/10 transition-colors" (click)="openEditModal(doc)">
                      <span class="material-symbols-outlined" style="font-size: 20px;">edit</span>
                    </button>
                    <button class="w-9 h-9 flex items-center justify-center rounded-lg text-error hover:bg-error/10 transition-colors" (click)="confirmDelete(doc.codigo)">
                      <span class="material-symbols-outlined" style="font-size: 20px;">delete</span>
                    </button>
                  </div>
                </div>
                <div class="grid grid-cols-3 gap-xs text-body-sm pl-[52px]">
                  <div>
                    <p class="font-label-sm text-label-sm text-on-surface-variant">Código</p>
                    <p class="font-label-md text-label-md text-primary font-bold">{{ formatCodigo(doc.codigo) }}</p>
                  </div>
                  <div>
                    <p class="font-label-sm text-label-sm text-on-surface-variant">Especialidad</p>
                    <p class="font-body-sm text-body-sm text-on-surface truncate">{{ doc.especialidad }}</p>
                  </div>
                  <div class="flex flex-col items-start">
                    <p class="font-label-sm text-label-sm text-on-surface-variant">Estado</p>
                    <span class="px-sm py-0.5 rounded-full font-label-sm text-label-sm mt-0.5"
                          [class.bg-green-100]="doc.estado === 'Activo'" [class.text-green-700]="doc.estado === 'Activo'"
                          [class.bg-tertiary-fixed]="doc.estado === 'Pendiente'" [class.text-on-tertiary-fixed-variant]="doc.estado === 'Pendiente'">
                      {{ doc.estado }}
                    </span>
                  </div>
                </div>
                
                <!-- Teléfono row -->
                <div class="pl-[52px] mt-2">
                  <p class="font-label-sm text-label-sm text-on-surface-variant">Teléfono</p>
                  <p class="font-body-sm text-body-sm text-on-surface">{{ doc.telefono || '—' }}</p>
                </div>

                <!-- Cursos -->
                <div class="pl-[52px] space-y-1">
                  <p class="font-label-sm text-label-sm text-on-surface-variant">Cursos</p>
                  <div class="flex flex-wrap gap-1">
                    @for (c of doc.cursos; track c.curso + '-' + c.grupo) {
                      <span class="px-xs py-[2px] bg-secondary-container text-on-secondary-container rounded text-label-sm font-label-sm">{{ c.curso }} ({{ c.grupo }})</span>
                    } @empty {
                      <span class="text-on-surface-variant italic text-body-sm">—</span>
                    }
                  </div>
                </div>
              </div>
            } @empty {
              <div class="p-xl text-center text-on-surface-variant font-body-md text-body-md">No hay docentes registrados</div>
            }
          </div>
        }

        <div class="p-md bg-surface-container-low flex flex-col sm:flex-row justify-between items-center gap-md">
          <span class="font-body-sm text-body-sm text-on-surface-variant">Mostrando {{ paginated().length }} de {{ totalItems() }} docentes</span>
          <app-pagination [totalItems]="totalItems()" [itemsPerPage]="7" [currentPage]="currentPage()" (pageChange)="onPageChange($event)" />
        </div>
      </div>

      <!-- Modal -->
      <app-modal [isOpen]="showModal()" (close)="closeModal()">
        <div class="p-md border-b border-outline/10 flex justify-between items-center">
          <h3 class="font-headline-sm text-headline-sm text-on-surface">{{ editandoCodigo ? 'Editar Docente' : 'Registrar Docente' }}</h3>
          <button class="w-9 h-9 flex items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors" (click)="closeModal()">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <form class="p-md space-y-md" (ngSubmit)="onSubmit()" novalidate>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-md">
            <div class="space-y-1">
              <label class="font-label-sm text-label-sm text-on-surface-variant block">Nombre completo <span class="text-error">*</span></label>
              <input type="text" [(ngModel)]="formNombre" name="nombre" required placeholder="Ej: Juan Pérez"
                     class="w-full bg-surface-container-low border rounded-lg py-2.5 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all"
                     [class.border-error]="formSubmitted && !formNombre.trim()"
                     [class.border-outline-variant]="!(formSubmitted && !formNombre.trim())" />
              @if (formSubmitted && !formNombre.trim()) {
                <p class="font-label-sm text-label-sm text-error">El nombre es obligatorio.</p>
              }
            </div>
            @if (!editandoCodigo) {
              <div class="space-y-1">
                <label class="font-label-sm text-label-sm text-on-surface-variant block">Ciclo</label>
                <select
                  [(ngModel)]="formCiclo"
                  name="ciclo"
                  (change)="actualizarPreview()"
                  class="w-full bg-surface-container-low border border-outline-variant rounded-lg py-2.5 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all"
                >
                  @for (c of ciclos; track c) {
                    <option [value]="c">{{ c }}</option>
                  }
                </select>
              </div>
            }
          </div>

          @if (formCodigoPreview && !editandoCodigo) {
            <div class="flex items-center gap-3 bg-primary-container/10 border border-primary/20 rounded-lg py-3 px-4">
              <span class="material-symbols-outlined text-primary text-xl">badge</span>
              <div>
                <p class="font-label-md text-label-md text-primary font-bold">{{ formatCodigo(formCodigoPreview) }}</p>
                <p class="font-body-sm text-body-sm text-on-surface-variant">
                  Usuario y contraseña: <span class="font-mono font-bold">{{ formUsernamePreview }}</span>
                </p>
              </div>
            </div>
          }

          <!-- Foto de perfil -->
          <div class="space-y-1">
            <label class="font-label-sm text-label-sm text-on-surface-variant block">Foto de perfil</label>
            <div class="flex items-center gap-4">
              @if (formFotoPreview(); as preview) {
                <div class="w-16 h-16 rounded-full overflow-hidden border-2 border-outline/10 shrink-0">
                  <img [src]="preview" class="w-full h-full object-cover" alt="Preview" />
                </div>
              } @else {
                <div class="w-16 h-16 rounded-full bg-surface-container-low flex items-center justify-center text-on-surface-variant shrink-0 border-2 border-dashed border-outline-variant">
                  <span class="material-symbols-outlined">person</span>
                </div>
              }
              <label for="docenteFotoInput"
                     class="cursor-pointer bg-surface-container-low border border-outline-variant rounded-lg py-2 px-4 font-label-sm text-label-sm text-on-surface-variant hover:bg-surface-container transition-colors">
                {{ formFotoPreview() ? 'Cambiar foto' : 'Seleccionar foto' }}
              </label>
              @if (formFotoPreview()) {
                <button type="button" class="font-label-sm text-label-sm text-error hover:underline" (click)="clearFoto()">
                  Eliminar
                </button>
              }
              <input id="docenteFotoInput" type="file" class="hidden" accept="image/jpeg,image/png,image/gif,image/webp"
                     (change)="onFotoChange($event)" />
              @if (formFotoError()) {
                <p class="font-label-sm text-label-sm text-error flex items-center gap-1 mt-1">
                  <span class="material-symbols-outlined" style="font-size:16px">error</span>
                  {{ formFotoError() }}
                </p>
              }
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-md">
            <div class="space-y-1">
              <label class="font-label-sm text-label-sm text-on-surface-variant block">Especialidad <span class="text-error">*</span></label>
              <input type="text" [(ngModel)]="formEspecialidad" name="especialidad" required placeholder="Ej: Matemáticas"
                     class="w-full bg-surface-container-low border rounded-lg py-2.5 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all"
                     [class.border-error]="formSubmitted && !formEspecialidad.trim()"
                     [class.border-outline-variant]="!(formSubmitted && !formEspecialidad.trim())" />
              @if (formSubmitted && !formEspecialidad.trim()) {
                <p class="font-label-sm text-label-sm text-error">La especialidad es obligatoria.</p>
              }
            </div>
            <div class="space-y-1 sm:col-span-2">
              <label class="font-label-sm text-label-sm text-on-surface-variant block">Cursos <span class="text-error">*</span></label>
              <div
                class="w-full bg-surface-container-low border rounded-lg p-3 space-y-3 max-h-64 overflow-y-auto"
                [class.border-error]="formSubmitted && !tieneCursos()"
                [class.border-outline-variant]="!(formSubmitted && !tieneCursos())"
              >
                @for (grupo of cursosPorGrupo(); track grupo[0]) {
                  <div>
                    <p class="font-label-sm text-label-sm text-primary font-bold mb-2">{{ grupo[0] }}</p>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      @for (curso of grupo[1]; track curso) {
                        <label class="flex items-center gap-2 font-body-sm text-body-sm text-on-surface cursor-pointer">
                          <input
                            type="checkbox"
                            [checked]="isCursoSeleccionado(curso, grupo[0])"
                            (change)="toggleCurso(curso, grupo[0], $any($event.target).checked)"
                            class="accent-primary"
                          />
                          <span>{{ curso }}</span>
                        </label>
                      }
                    </div>
                  </div>
                }
              </div>
              @if (formSubmitted && !tieneCursos()) {
                <p class="font-label-sm text-label-sm text-error">Selecciona al menos un curso.</p>
              }
            </div>
            <div class="space-y-1">
              <label class="font-label-sm text-label-sm text-on-surface-variant block">Teléfono <span class="text-error">*</span></label>
              <input type="text" inputmode="numeric" maxlength="9" [(ngModel)]="formTelefono" name="telefono" placeholder="Ej: 987654321"
                     class="w-full bg-surface-container-low border rounded-lg py-2.5 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all"
                     [class.border-error]="formSubmitted && telefonoInvalido(formTelefono)"
                     [class.border-outline-variant]="!(formSubmitted && telefonoInvalido(formTelefono))"
                     (ngModelChange)="formTelefono = $event.replace(/\D/g, '')" />
              @if (formSubmitted && telefonoInvalido(formTelefono)) {
                <p class="font-label-sm text-label-sm text-error">Debe tener 9 dígitos.</p>
              }
            </div>
            <div class="space-y-1">
              <label class="font-label-sm text-label-sm text-on-surface-variant block">Estado <span class="text-error">*</span></label>
              <select [(ngModel)]="formEstado" name="estado" required
                      class="w-full bg-surface-container-low border border-outline-variant rounded-lg py-2.5 px-3 font-body-md text-body-md focus:border-primary focus:bg-white transition-all">
                <option value="Activo">Activo</option>
                <option value="Pendiente">Pendiente</option>
              </select>
            </div>
          </div>
          <div class="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-sm border-t border-outline/10">
            <button type="button" class="border border-outline/20 px-md py-2.5 rounded-lg font-label-md text-label-md hover:bg-surface-container transition-colors" (click)="closeModal()">Cancelar</button>
            <button type="submit" [disabled]="saving()" class="bg-primary text-on-primary px-md py-2.5 rounded-lg font-label-md text-label-md hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
              @if (saving()) {
                <span class="material-symbols-outlined animate-spin" style="font-size: 18px;">progress_activity</span>
                Guardando...
              } @else {
                <span class="material-symbols-outlined" style="font-size: 18px;">save</span>
                {{ editandoCodigo ? 'Guardar' : 'Registrar' }}
              }
            </button>
          </div>
        </form>
      </app-modal>
    </div>
  `,
})
export class DocentesComponent implements OnDestroy {
  private readonly service = inject(DocentesService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly fotoService = inject(FotoService);
  private readonly catalogos = inject(CatalogosService);

  protected readonly loading = signal(true);
  private readonly initSub: Subscription;

  constructor() {
    this.initSub = combineLatest([
      this.service.getAll(),
    ]).pipe(take(1)).subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });
  }

  ngOnDestroy(): void {
    this.initSub.unsubscribe();
  }

  filterNombre = '';
  filterEspecialidad = '';
  filterEstado = '';
  showFilters = false;
  appliedNombre = signal('');
  appliedEspecialidad = signal('');
  appliedEstado = signal('');

  formNombre = '';
  formCiclo = this.cicloActual();
  readonly ciclos = this.generarCiclos();
  formEspecialidad = '';
  formCursos: CursoAsignado[] = [];
  formEstado: 'Activo' | 'Pendiente' = 'Activo';
  formTelefono = '';
  editandoCodigo: string | null = null;
  showModal = signal(false);
  formSubmitted = false;
  readonly saving = signal(false);
  formCodigoPreview: string | null = null;
  formUsernamePreview: string | null = null;
  formFoto = signal<File | null>(null);
  formFotoPreview = signal<string | null>(null);
  formFotoUrl = ''; // URL existente al editar

  currentPage = signal(1);
  readonly especialidades = computed(() => this.service.getEspecialidades());
  readonly cursosPorGrupo = computed(() => Object.entries(this.catalogos.cursosPorGrupo()));

  isCursoSeleccionado(curso: string, grupo: string): boolean {
    return this.formCursos.some((c) => c.curso === curso && c.grupo === grupo);
  }

  toggleCurso(curso: string, grupo: string, checked: boolean): void {
    if (checked) {
      if (!this.isCursoSeleccionado(curso, grupo)) {
        this.formCursos = [...this.formCursos, { curso, grupo }];
      }
    } else {
      this.formCursos = this.formCursos.filter((c) => !(c.curso === curso && c.grupo === grupo));
    }
  }

  readonly filtered = computed(() => {
    let list = this.service.docentes();
    const fn = this.appliedNombre().toLowerCase().trim();
    if (fn) list = list.filter((d) => d.nombre.toLowerCase().includes(fn));
    const esp = this.appliedEspecialidad();
    if (esp) list = list.filter((d) => d.especialidad === esp);
    const est = this.appliedEstado();
    if (est) list = list.filter((d) => d.estado === est);
    return list;
  });

  readonly paginated = computed(() => {
    const page = this.currentPage();
    const start = (page - 1) * ROWS_PER_PAGE;
    return this.filtered().slice(start, start + ROWS_PER_PAGE);
  });
  readonly totalItems = computed(() => this.filtered().length);

  getAvatarColor(i: number) { return AVATAR_COLORS[i % AVATAR_COLORS.length]; }
  getInitials(name: string) { return name.split(' ').map(p => p[0]).join('').substring(0, 2).toUpperCase(); }
  formatCodigo(codigo: string): string {
    // Normaliza: #DOC-2025-001 → #DOC001, #DOC001 → #DOC001
    const match = codigo.match(/(\d+)$/);
    return match ? `#DOC${match[1].padStart(3, '0')}` : codigo;
  }
  onPageChange(page: number) { this.currentPage.set(page); }
  toggleFilters(): void {
    this.showFilters = !this.showFilters;
    if (!this.showFilters) {
      this.filterNombre = this.appliedNombre();
      this.filterEspecialidad = this.appliedEspecialidad();
      this.filterEstado = this.appliedEstado();
    }
  }
  applyFilters() {
    this.appliedNombre.set(this.filterNombre);
    this.appliedEspecialidad.set(this.filterEspecialidad);
    this.appliedEstado.set(this.filterEstado);
    this.currentPage.set(1);
  }
  clearFilters() {
    this.filterNombre = '';
    this.filterEspecialidad = '';
    this.filterEstado = '';
    this.appliedNombre.set('');
    this.appliedEspecialidad.set('');
    this.appliedEstado.set('');
    this.currentPage.set(1);
  }

  exportarPdf(): void {
    const rows = this.filtered().map((d) => [
      d.codigo ?? '',
      d.nombre ?? '',
      d.email ?? '',
      d.especialidad ?? '',
      (d.cursos ?? []).map((c: any) => c?.curso ?? c).join(' | '),
      d.telefono ?? '',
      d.estado ?? '',
    ]);
    exportToPdf('docentes.pdf', 'Listado de Docentes', ['Código', 'Nombre', 'Email', 'Especialidad', 'Cursos', 'Teléfono', 'Estado'], rows);
  }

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

  actualizarPreview(): void {
    const year = parseInt(this.formCiclo.split('-')[0], 10);
    const preview = this.service.previewNextCodigo(year);
    this.formCodigoPreview = preview.codigo;
    this.formUsernamePreview = preview.docId;
  }

  openCreateModal(): void {
    this.editandoCodigo = null; this.formNombre = ''; this.formEspecialidad = ''; this.formCursos = []; this.formEstado = 'Activo';
    this.formTelefono = '';
    this.formCiclo = this.cicloActual();
    this.actualizarPreview();
    this.formFoto.set(null);
    this.formFotoPreview.set(null);
    this.formFotoUrl = '';
    this.formSubmitted = false;
    this.showModal.set(true);
  }

  openEditModal(doc: Docente): void {
    this.editandoCodigo = doc.codigo;
    this.formNombre = doc.nombre; this.formEspecialidad = doc.especialidad;
    this.formCursos = [...(doc.cursos ?? [])]; this.formEstado = doc.estado;
    this.formTelefono = doc.telefono ?? '';
    this.formFoto.set(null);
    this.formFotoPreview.set(null);
    this.formFotoUrl = doc.foto ?? '';
    this.formSubmitted = false;
    this.showModal.set(true);
  }

  closeModal(): void { this.showModal.set(false); this.editandoCodigo = null; this.formCodigoPreview = null; this.formUsernamePreview = null; this.formNombre = ''; this.formCiclo = this.cicloActual(); this.formEspecialidad = ''; this.formCursos = []; this.formEstado = 'Activo'; this.formTelefono = ''; this.formFoto.set(null); this.formFotoPreview.set(null); this.formFotoUrl = ''; this.formSubmitted = false; }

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

  tieneCursos(): boolean {
    return this.formCursos.length > 0;
  }

  async onSubmit(): Promise<void> {
    this.formSubmitted = true;
    const nombre = this.formNombre.trim();
    const especialidad = this.formEspecialidad.trim();
    const cursos = [...this.formCursos];
    const telefono = (this.formTelefono || '').trim();

    if (!nombre || !especialidad || cursos.length === 0) return;
    if (this.telefonoInvalido(telefono)) return;

    const confirmText = this.editandoCodigo ? 'Guardar cambios' : 'Registrar docente';
    const confirmed = await new Promise<boolean>((resolve) => {
      this.confirm.confirm({
        title: confirmText,
        desc: this.editandoCodigo ? 'Se actualizarán los datos de este docente.' : `Se registrará a "${nombre}" en la especialidad de ${especialidad}.`,
        icon: 'save', iconBg: 'bg-primary-container/20', iconColor: 'text-primary',
        confirmText: this.editandoCodigo ? 'Guardar' : 'Registrar',
        confirmClass: 'bg-primary text-on-primary hover:bg-primary/90',
      }).subscribe((ok) => resolve(ok));
    });
    if (!confirmed) return;

    this.saving.set(true);
    try {
      let fotoUrl = this.formFotoUrl;
      const fotoFile = this.formFoto();
      if (fotoFile) {
        const docId = this.editandoCodigo?.replace('#', '') ?? this.formUsernamePreview!;
        fotoUrl = await this.fotoService.subir(fotoFile, 'docentes', `${docId}.${fotoFile.name.split('.').pop()}`);
        if (this.formFotoUrl) {
          await this.fotoService.eliminar(this.formFotoUrl).catch(() => {});
        }
      }

      if (this.editandoCodigo) {
        await this.service.actualizar(this.editandoCodigo, {
          nombre, especialidad, cursos, estado: this.formEstado,
          telefono,
          foto: fotoUrl,
        });
        this.toast.show('Docente actualizado correctamente', 'success');
        this.closeModal();
      } else {
        const year = parseInt(this.formCiclo.split('-')[0], 10);
        const codigo = await this.service.crear({
          nombre, especialidad, cursos, estado: this.formEstado,
          telefono,
          foto: fotoUrl,
          ciclo: this.formCiclo,
        }, year);
        const user = codigo.replace('#', '');
        this.toast.show(`✅ Docente registrado — Código: ${codigo} | Usuario y clave: ${user}`, 'success');
        this.closeModal();
      }
    } catch (err) {
      console.error('Error al guardar docente:', err);
      this.toast.show('Error al guardar. Intente de nuevo.', 'error');
    } finally {
      this.saving.set(false);
    }
  }

  confirmDelete(codigo: string): void {
    this.confirm.confirm({
      title: 'Eliminar docente',
      desc: '¿Estás seguro de eliminar a este docente? Esta acción no se puede deshacer.',
      icon: 'delete', iconBg: 'bg-error-container', iconColor: 'text-error',
      confirmText: 'Eliminar', confirmClass: 'bg-error text-on-error hover:bg-error/90',
    }).subscribe(async (ok) => {
      if (!ok) return;
      try {
        await this.service.eliminar(codigo);
        this.toast.show('Docente eliminado correctamente', 'success');
      } catch (err) {
        console.error('Error al eliminar docente:', err);
        this.toast.show('Error al eliminar. Intente de nuevo.', 'error');
      }
    });
  }
}

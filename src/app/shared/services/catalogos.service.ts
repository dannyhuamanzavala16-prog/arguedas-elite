import { Injectable, inject, signal, computed } from '@angular/core';
import { Firestore, doc, docData, setDoc } from '@angular/fire/firestore';
import { catchError, of, retry } from 'rxjs';

// ─── Catálogos académicos (fuente única) ───────────────────────────────

export const GRUPOS = ['Grupo A', 'Grupo B', 'Grupo C'] as const;
export type Grupo = (typeof GRUPOS)[number];

export interface CatalogosAcademicos {
  grupos: string[];
  aulaPorGrupo: Record<string, string>;
  carreras: string[];
  carrerasPorGrupo: Record<string, string[]>;
  cursosPorGrupo: Record<string, string[]>;
  grupoPorCarrera: Record<string, string>;
}

export const DEFAULT_CATALOGOS: CatalogosAcademicos = {
  grupos: [...GRUPOS],
  aulaPorGrupo: {
    'Grupo A': '101',
    'Grupo B': '102',
    'Grupo C': '103',
  },
  carreras: [
    'Ingeniería Ambiental',
    'Ingeniería Civil',
    'Ingeniería de Sistemas',
    'Ingeniería Agroindustrial',
    'Matemáticas y Estadística Aplicadas',
    'Contabilidad',
    'Administración de Empresas',
    'Educación Primaria Intercultural Bilingüe',
    'Psicología',
    'Enfermería',
  ],
  carrerasPorGrupo: {
    'Grupo A': [
      'Ingeniería Ambiental',
      'Ingeniería Civil',
      'Ingeniería de Sistemas',
      'Ingeniería Agroindustrial',
      'Matemáticas y Estadística Aplicadas',
    ],
    'Grupo B': ['Psicología', 'Enfermería'],
    'Grupo C': [
      'Contabilidad',
      'Administración de Empresas',
      'Educación Primaria Intercultural Bilingüe',
    ],
  },
  cursosPorGrupo: {
    'Grupo A': [
      'Álgebra',
      'Aritmética',
      'Razonamiento Matemático',
      'Competencia Lingüística',
      'Historia',
      'Física',
      'Química',
      'Geometría',
      'Trigonometría',
    ],
    'Grupo B': [
      'Álgebra',
      'Aritmética',
      'Razonamiento Matemático',
      'Competencia Lingüística',
      'Historia',
      'Biología',
      'Química',
      'Filosofía',
    ],
    'Grupo C': [
      'Álgebra',
      'Aritmética',
      'Razonamiento Matemático',
      'Competencia Lingüística',
      'Historia',
      'Filosofía',
      'Economía',
      'Geografía',
    ],
  },
  grupoPorCarrera: {
    'Ingeniería Ambiental': 'Grupo A',
    'Ingeniería Civil': 'Grupo A',
    'Ingeniería de Sistemas': 'Grupo A',
    'Ingeniería Agroindustrial': 'Grupo A',
    'Matemáticas y Estadística Aplicadas': 'Grupo A',
    Psicología: 'Grupo B',
    Enfermería: 'Grupo B',
    Contabilidad: 'Grupo C',
    'Administración de Empresas': 'Grupo C',
    'Educación Primaria Intercultural Bilingüe': 'Grupo C',
  },
};

function mergeCatalogos(data?: Partial<CatalogosAcademicos> | null): CatalogosAcademicos {
  if (!data) return DEFAULT_CATALOGOS;
  return {
    grupos: Array.isArray(data.grupos) && data.grupos.length ? [...data.grupos] : [...DEFAULT_CATALOGOS.grupos],
    aulaPorGrupo: { ...DEFAULT_CATALOGOS.aulaPorGrupo, ...(data.aulaPorGrupo ?? {}) },
    carreras: Array.isArray(data.carreras) && data.carreras.length ? [...data.carreras] : [...DEFAULT_CATALOGOS.carreras],
    carrerasPorGrupo: { ...DEFAULT_CATALOGOS.carrerasPorGrupo, ...(data.carrerasPorGrupo ?? {}) },
    cursosPorGrupo: { ...DEFAULT_CATALOGOS.cursosPorGrupo, ...(data.cursosPorGrupo ?? {}) },
    grupoPorCarrera: { ...DEFAULT_CATALOGOS.grupoPorCarrera, ...(data.grupoPorCarrera ?? {}) },
  };
}

function buildCursosTodos(cursosPorGrupo: Record<string, string[]>): string[] {
  return [...new Set(Object.values(cursosPorGrupo).flat())];
}

const currentCatalogos = signal<CatalogosAcademicos>(DEFAULT_CATALOGOS);

// ─── Exports compatibles (defaults / lectura actual) ────────────────────
// Mantienen compatibilidad con imports existentes. Para datos reactivos desde
// Firestore, usar CatalogosService.

export const AULA_POR_GRUPO: Record<string, string> = DEFAULT_CATALOGOS.aulaPorGrupo;
export const CARRERAS: string[] = DEFAULT_CATALOGOS.carreras;
export const CARRERAS_POR_GRUPO: Record<string, string[]> = DEFAULT_CATALOGOS.carrerasPorGrupo;
export const CURSOS_POR_GRUPO: Record<string, string[]> = DEFAULT_CATALOGOS.cursosPorGrupo;
export const GRUPO_POR_CARRERA: Record<string, string> = DEFAULT_CATALOGOS.grupoPorCarrera;
export const CURSOS_TODOS: string[] = buildCursosTodos(DEFAULT_CATALOGOS.cursosPorGrupo);
export const ASISTENCIA_GRUPOS: string[] = [...DEFAULT_CATALOGOS.grupos];
export const ASISTENCIA_CURSOS: string[] = [...CURSOS_TODOS];

export function getCursosPorCarrera(carrera: string): string[] {
  const cat = currentCatalogos();
  const grupo = cat.grupoPorCarrera[carrera];
  return grupo ? [...(cat.cursosPorGrupo[grupo] ?? [])] : [];
}

export function getGrupoPorCurso(curso: string, preferredGrupo?: string): string {
  const cat = currentCatalogos();
  if (preferredGrupo && (cat.cursosPorGrupo[preferredGrupo] ?? []).includes(curso)) {
    return preferredGrupo;
  }
  for (const [grupo, cursos] of Object.entries(cat.cursosPorGrupo)) {
    if (cursos.includes(curso)) return grupo;
  }
  return '';
}

// ─── Helpers de archivos/materiales (compartidos) ──────────────────────

export const ICON_MAP: Record<string, string> = {
  PDF: 'picture_as_pdf',
  DOCX: 'description',
  PPTX: 'present_to_all',
  ZIP: 'folder_zip',
  MP4: 'movie',
};

export const COLOR_MAP: Record<string, string> = {
  PDF: 'bg-error-container text-on-error-container',
  DOCX: 'bg-primary-container/10 text-primary',
  PPTX: 'bg-tertiary-container/20 text-tertiary',
  ZIP: 'bg-secondary-container text-secondary',
  MP4: 'bg-on-tertiary-fixed-variant/10 text-tertiary-fixed-dim',
};

export const COLOR_MAP_DOCENTE: Record<string, string> = {
  PDF: 'bg-error/10 text-error',
  DOCX: 'bg-primary/10 text-primary',
  ZIP: 'bg-tertiary/10 text-tertiary',
  MP4: 'bg-secondary-container/20 text-secondary',
};

export function detectarTipoArchivo(nombre: string): string {
  const ext = nombre.split('.').pop()?.toUpperCase() || '';
  return ext || 'PDF';
}

export function parseFileType(nombre: string): 'PDF' | 'DOCX' | 'ZIP' | 'MP4' {
  const ext = nombre.split('.').pop()?.toUpperCase() || '';
  if (ext === 'PDF') return 'PDF';
  if (ext === 'DOCX' || ext === 'DOC') return 'DOCX';
  if (ext === 'ZIP' || ext === 'RAR') return 'ZIP';
  if (ext === 'MP4' || ext === 'MOV' || ext === 'AVI') return 'MP4';
  return 'PDF';
}

export function randomSize(): string {
  return (Math.random() * 49 + 0.5).toFixed(1) + ' MB';
}

@Injectable({ providedIn: 'root' })
export class CatalogosService {
  private readonly firestore = inject(Firestore);
  private readonly catalogoRef = doc(this.firestore, 'catalogos/academico');

  readonly catalogos = currentCatalogos;
  readonly loaded = signal(false);

  readonly grupos = computed(() => this.catalogos().grupos);
  readonly aulaPorGrupo = computed(() => this.catalogos().aulaPorGrupo);
  readonly carreras = computed(() => this.catalogos().carreras);
  readonly carrerasPorGrupo = computed(() => this.catalogos().carrerasPorGrupo);
  readonly cursosPorGrupo = computed(() => this.catalogos().cursosPorGrupo);
  readonly grupoPorCarrera = computed(() => this.catalogos().grupoPorCarrera);
  readonly cursosTodos = computed(() => buildCursosTodos(this.catalogos().cursosPorGrupo));

  constructor() {
    docData(this.catalogoRef)
      .pipe(retry({ delay: 1500 }), catchError(() => of(null)))
      .subscribe((data) => {
        currentCatalogos.set(mergeCatalogos(data as Partial<CatalogosAcademicos> | null));
        this.loaded.set(true);
      });
  }

  getCursosPorCarrera(carrera: string): string[] {
    return getCursosPorCarrera(carrera);
  }

  getGrupoPorCurso(curso: string, preferredGrupo?: string): string {
    return getGrupoPorCurso(curso, preferredGrupo);
  }

  async guardar(cambios: Partial<CatalogosAcademicos>): Promise<void> {
    const merged = mergeCatalogos({ ...this.catalogos(), ...cambios });
    await setDoc(this.catalogoRef, merged, { merge: true });
  }
}

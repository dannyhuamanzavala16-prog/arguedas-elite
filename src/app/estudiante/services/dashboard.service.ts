import { Injectable, inject, computed, signal, OnDestroy } from '@angular/core';
import { Firestore, collection, collectionData, query, where, orderBy } from '@angular/fire/firestore';
import { AuthService } from '../../auth/services/auth.service';
import { toSignal, toObservable } from '@angular/core/rxjs-interop';
import { Observable, of, map, switchMap, filter, distinctUntilChanged, shareReplay, combineLatest, catchError, retry, Subscription } from 'rxjs';
import { take } from 'rxjs/operators';
import { Estudiante } from '../../shared/models/estudiante.model';
import { Material } from '../../shared/models/material.model';

// ─── Interfaces públicas ──────────────────────────────────────────────

export interface AsistenciaMes {
  presente: number;
  total: number;
  porcentaje: number;
  ciclo: string;
}

export interface ActividadReciente {
  icon: string;
  bgColor: string;
  iconColor: string;
  title: string;
  subtitle: string;
}

// ─── Servicio ─────────────────────────────────────────────────────────

@Injectable({ providedIn: 'root' })
export class DashboardEstudianteService implements OnDestroy {
  private readonly firestore = inject(Firestore);
  private readonly auth = inject(AuthService);
  private readonly authState = this.auth.authState;

  /** uid autenticado (null sin sesión): reinicia los listeners de colección. */
  private readonly uid$ = toObservable(this.authState).pipe(
    map((state) => state.user?.uid ?? null),
    distinctUntilChanged(),
    shareReplay(1),
  );

  // ── Loading state (primeras emisiones de colecciones) ──────────
  private readonly _loaded = signal(false);
  readonly loaded = this._loaded.asReadonly();
  private initSub?: Subscription;

  constructor() {
    this.auth.isInitialized.then(() => {
      this.initSub = combineLatest([
        this.materiales$.pipe(take(1)),
        this.asistencias$.pipe(take(1)),
      ]).subscribe({
        next: () => this._loaded.set(true),
        error: () => this._loaded.set(true),
      });
    });
  }

  ngOnDestroy(): void {
    this.initSub?.unsubscribe();
  }

  // ── 1. Email del usuario logueado (reactivo) ──────────────────────
  private readonly email$ = toObservable(this.authState).pipe(
    map(state => state.usuario?.email),
    filter((email): email is string => !!email),
    distinctUntilChanged(),
    shareReplay(1),
  );

  // ── 2. Estudiante en Firestore filtrado por email (tiempo real) ───
  private readonly estudiante$ = this.email$.pipe(
    switchMap(email => {
      const q = query(
        collection(this.firestore, 'estudiantes'),
        where('email', '==', email),
      );
      return collectionData(q, { idField: 'id' }).pipe(
        map(list => (list.length > 0 ? list[0] : null) as Estudiante | null),
      );
    }),
    shareReplay(1),
  );

  /** Documento del estudiante logueado (null si no existe en la colección) */
  readonly estudiante = toSignal(this.estudiante$, { initialValue: null as Estudiante | null });

  /** Código del estudiante (ej: #EA-2025-249) */
  readonly codigoEstudiante = computed(() => this.estudiante()?.codigo ?? null);

  // ── 3. Materiales (tiempo real) ───────────────────────────────────
  private readonly materiales$ = this.uid$.pipe(
    switchMap((uid) =>
      uid
        ? (collectionData(
            query(collection(this.firestore, 'materiales'), orderBy('__name__')),
          ) as Observable<Material[]>).pipe(retry({ delay: 1500 }), catchError(() => of([] as Material[])))
        : of([] as Material[]),
    ),
    shareReplay(1),
  );

  readonly materiales = toSignal(this.materiales$, { initialValue: [] as Material[] });

  /** Total de materiales disponibles */
  readonly totalMateriales = computed(() => this.materiales().length);

  // ── 4. Asistencias (tiempo real) ──────────────────────────────────
  private readonly asistencias$ = this.uid$.pipe(
    switchMap((uid) =>
      uid
        ? (collectionData(
            query(collection(this.firestore, 'asistencias'), orderBy('__name__')),
          ) as Observable<any[]>).pipe(retry({ delay: 1500 }), catchError(() => of([] as any[])))
        : of([] as any[]),
    ),
    shareReplay(1),
  );

  readonly asistencias = toSignal(this.asistencias$, { initialValue: [] });

  // ── 5. Asistencia del MES ACTUAL ──────────────────────────────────
  private getCicloActual(): { ciclo: string; meses: string[] } {
    const now = new Date();
    let year = now.getFullYear();
    const month = now.getMonth() + 1; // 1-12
    let sem: 1 | 2 = month <= 5 ? 1 : 2; // Ene-Mar (y Abr-May) => 1, Jun-Ago (y Sep-Dic) => 2

    if (year < 2026) { year = 2026; sem = 1; }
    if (year > 2030 || (year === 2030 && sem > 2)) { year = 2030; sem = 2; }

    const ciclo = `${year}-${sem}`;
    const meses = sem === 1
      ? [`${year}-01`, `${year}-02`, `${year}-03`]
      : [`${year}-06`, `${year}-07`, `${year}-08`];
    return { ciclo, meses };
  }

  readonly asistenciaEsteMes = computed<AsistenciaMes>(() => {
    const asistencias = this.asistencias();
    const codigo = this.codigoEstudiante();
    const { ciclo, meses } = this.getCicloActual();
    if (!codigo || asistencias.length === 0) {
      return { presente: 0, total: 0, porcentaje: 0, ciclo };
    }

    const sesionesCiclo = asistencias.filter(
      (a: any) => a.fecha && meses.some((m) => String(a.fecha).startsWith(m)),
    );

    if (sesionesCiclo.length === 0) return { presente: 0, total: 0, porcentaje: 0, ciclo };

    let presente = 0;
    let total = 0;

    for (const sesion of sesionesCiclo) {
      const miRegistro = sesion.estudiantes?.find((e: any) => e.id === codigo);
      if (miRegistro) {
        total++;
        if (miRegistro.presente) presente++;
      }
    }

    return {
      presente,
      total,
      porcentaje: total > 0 ? Math.round((presente / total) * 100) : 0,
      ciclo,
    };
  });

  readonly ultimaAsistencia = computed(() => {
    const asistencias = this.asistencias();
    const codigo = this.codigoEstudiante();
    if (!codigo || asistencias.length === 0) return null;

    const registros = asistencias
      .map((sesion: any) => {
        const miRegistro = sesion.estudiantes?.find((e: any) => e.id === codigo);
        if (!miRegistro) return null;
        return {
          fecha: sesion.fecha ?? '',
          curso: sesion.curso ?? 'Curso',
          presente: !!miRegistro.presente,
        };
      })
      .filter((r): r is { fecha: string; curso: string; presente: boolean } => !!r && !!r.fecha)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));

    return registros[0] ?? null;
  });

  // ── 6. Perfil completado (%) ──────────────────────────────────────
  readonly perfilCompletado = computed(() => {
    const est = this.estudiante();
    if (!est) return 0;
    const campos: (keyof Estudiante)[] = ['nombre', 'email', 'salon', 'carrera'];
    const llenos = campos.filter(c => {
      const v = est[c];
      return v !== undefined && v !== null && String(v).trim() !== '';
    });
    return Math.round((llenos.length / campos.length) * 100);
  });

  // ── 7. Actividad reciente (combinada de asistencias + materiales) ─
  readonly actividadReciente = computed<ActividadReciente[]>(() => {
    const items: ActividadReciente[] = [];
    const codigo = this.codigoEstudiante();
    const asistencias = this.asistencias();
    const materiales = this.materiales();

    // Actividades de asistencia
    if (codigo) {
      for (const sesion of asistencias.slice(0, 15)) {
        const miAsistencia = sesion.estudiantes?.find((e: any) => e.id === codigo);
        if (miAsistencia) {
          const fecha = sesion.fecha ?? '';
          const estado = miAsistencia.presente ? 'Asistencia registrada' : 'Ausencia registrada';
          items.push({
            icon: miAsistencia.presente ? 'meeting_room' : 'block',
            bgColor: miAsistencia.presente ? '#fefce8' : '#fef2f2',
            iconColor: miAsistencia.presente ? '#ca8a04' : '#dc2626',
            title: `${estado}: ${sesion.curso || 'Curso'}`,
            subtitle: `${fecha}${sesion.grupo ? ` • ${sesion.grupo}` : ''}`,
          });
        }
      }
    }

    // Actividades de materiales
    for (const mat of materiales.slice(0, 8)) {
      const icon = mat.icono || 'picture_as_pdf';
      items.push({
        icon,
        bgColor: '#eff6ff',
        iconColor: '#2563eb',
        title: `Material disponible: ${mat.nombre}`,
        subtitle: `${mat.curso || ''}${mat.fecha ? ` • ${mat.fecha}` : ''}`,
      });
    }

    // Ordenar por fecha descendente (extraer YYYY-MM-DD del subtitle)
    items.sort((a, b) => {
      const getDate = (s: string) => s.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
      const da = getDate(a.subtitle);
      const db = getDate(b.subtitle);
      if (da && db) return db.localeCompare(da);
      if (da) return -1;
      if (db) return 1;
      return 0;
    });

    return items.slice(0, 10);
  });

}

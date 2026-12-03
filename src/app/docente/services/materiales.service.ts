import { Injectable, Injector, inject, runInInjectionContext, signal } from '@angular/core';
import { toSignal, toObservable } from '@angular/core/rxjs-interop';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { of, map, switchMap, distinctUntilChanged, retry } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { Material } from '../../shared/models/material.model';
import { FirestoreCollectionService } from '../../shared/services/firestore.service';
import { COLOR_MAP, ICON_MAP, detectarTipoArchivo } from '../../shared/services/catalogos.service';
import { environment } from '../../../environments/environment';

export type { Material as MaterialDocente };

const SUPABASE_URL = environment.supabase.url;
const SUPABASE_ANON_KEY = environment.supabase.anonKey;
const BUCKET = 'materiales';

@Injectable({ providedIn: 'root' })
export class MaterialesDocenteService extends FirestoreCollectionService<Material> {
  private readonly injector = inject(Injector);

  /** Cliente Supabase perezoso: no se crea hasta que se usa (evita romper en dev sin credenciales). */
  private supabaseClient: SupabaseClient | null = null;
  private get supabase(): SupabaseClient {
    if (!this.supabaseClient) {
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
        throw new Error('Supabase no está configurado: completá environment.supabase.url y anonKey.');
      }
      this.supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
    return this.supabaseClient;
  }

  private readonly _loading = signal(true);
  readonly loading = this._loading.asReadonly();

  /** Lista reactiva en tiempo real desde Firestore, atada a la sesión actual */
  readonly materiales = runInInjectionContext(this.injector, () =>
    toSignal(
      toObservable(this.auth.authState).pipe(
        map((state) => state.user?.uid ?? null),
        distinctUntilChanged(),
        switchMap((uid) =>
          uid
            ? this.getAll().pipe(
                retry({ delay: 1500 }),
                catchError((err) => {
                  console.error('Error cargando materiales:', err);
                  return of([] as Material[]);
                }),
                tap(() => this._loading.set(false)),
              )
            : of([] as Material[]),
        ),
      ),
      { initialValue: [] as Material[] }
    )
  );

  constructor() {
    super('materiales');
  }

  async crear(file: File, curso: string, onProgress?: (pct: number) => void): Promise<void> {
    const nombre = file.name;
    const tipo = detectarTipoArchivo(nombre);
    const ext = nombre.split('.').pop() ?? '';
    const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;

    onProgress?.(10);
    const { data, error } = await this.supabase.storage
      .from(BUCKET)
      .upload(uniqueName, file, { cacheControl: '3600', upsert: false });

    if (error) throw new Error(error.message);

    onProgress?.(90);
    const { data: publicUrlData } = this.supabase.storage
      .from(BUCKET)
      .getPublicUrl(data.path);

    const url = publicUrlData.publicUrl;
    onProgress?.(100);

    const sizeInMb = file.size / (1024 * 1024);
    const tamano = sizeInMb < 0.1
      ? `${(file.size / 1024).toFixed(1)} KB`
      : `${sizeInMb.toFixed(1)} MB`;

    const material: Omit<Material, 'id'> = {
      nombre,
      curso,
      tipo,
      tamano,
      icono: ICON_MAP[tipo] ?? 'description',
      colorClase: COLOR_MAP[tipo] ?? 'bg-primary-container/10 text-primary',
      fecha: new Date().toISOString().split('T')[0],
      createdAt: new Date().toISOString(),
      url,
      storagePath: data.path,
    };
    await this.create(material as any);
  }

  async eliminar(id: string, storagePath?: string): Promise<void> {
    if (storagePath) {
      const { error } = await this.supabase.storage.from(BUCKET).remove([storagePath]);
      if (error) {
        throw new Error(`No se pudo borrar el archivo de Storage: ${error.message}`);
      }
    }
    await this.delete(id);
  }
}

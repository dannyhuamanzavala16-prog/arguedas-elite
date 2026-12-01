import { Injectable, inject, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  docData,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  DocumentReference,
  WithFieldValue,
  QueryConstraint,
} from '@angular/fire/firestore';
import { Observable, of, map, switchMap, distinctUntilChanged, catchError, retry } from 'rxjs';
import { AuthService } from '../../auth/services/auth.service';

/**
 * Servicio genérico para operaciones CRUD contra Firestore.
 * Cada instancia trabaja sobre una colección específica.
 *
 * @example
 * ```ts
 * class EstudiantesService extends FirestoreCollectionService<Estudiante> {
 *   constructor() {
 *     super('estudiantes');
 *   }
 * }
 * ```
 */
@Injectable()
export abstract class FirestoreCollectionService<T extends { id?: string }> {
  protected readonly firestore = inject(Firestore);
  /** Auth global: ata los listeners de Firestore a la sesión actual. */
  protected readonly auth = inject(AuthService);
  protected readonly collectionRef;

  constructor(protected collectionName: string) {
    this.collectionRef = collection(this.firestore, collectionName);
  }

  /** Obtiene todos los documentos de la colección como observable */
  getAll(...constraints: QueryConstraint[]): Observable<T[]> {
    const q = constraints.length > 0
      ? query(this.collectionRef, ...constraints)
      : query(this.collectionRef, orderBy('__name__'));

    return collectionData(q, { idField: 'id' }) as Observable<T[]>;
  }

  /**
   * Signal de colección atada a la identidad autenticada.
   *
   * Re-suscribe el listener de Firestore cada vez que cambia el uid
   * (login/logout/cambio de usuario) y emite la lista vacía sin sesión.
   *
   * Evita el bug de listeners "zombi": un servicio root que suscribe una
   * sola vez al construirse quedaba con datos vacíos u obsoletos tras
   * logout/login hasta recargar la página.
   */
  protected collectionSignal(initialValue: T[] = []): Signal<T[]> {
    return toSignal(
      toObservable(this.auth.authState).pipe(
        map((state) => state.user?.uid ?? null),
        distinctUntilChanged(),
        switchMap((uid) =>
          uid
            ? this.getAll().pipe(
                retry({ delay: 1500 }),
                catchError(() => of(initialValue)),
              )
            : of(initialValue),
        ),
      ),
      { initialValue },
    );
  }

  /** Obtiene un documento por su ID */
  getById(id: string): Observable<T | undefined> {
    const docRef = doc(this.firestore, `${this.collectionName}/${id}`);
    return docData(docRef, { idField: 'id' }) as Observable<T | undefined>;
  }

  /** Crea un nuevo documento; devuelve el ID generado */
  async create(data: WithFieldValue<T>): Promise<string> {
    const docRef = await addDoc(this.collectionRef, data as any);
    return docRef.id;
  }

  /** Actualiza parcialmente un documento por ID */
  async update(id: string, data: Partial<T>): Promise<void> {
    const docRef = doc(this.firestore, `${this.collectionName}/${id}`);
    await updateDoc(docRef, data as any);
  }

  /** Elimina un documento por ID */
  async delete(id: string): Promise<void> {
    const docRef = doc(this.firestore, `${this.collectionName}/${id}`);
    await deleteDoc(docRef);
  }

  /** Busca documentos donde un campo coincida con un valor */
  findBy(field: string, value: any): Observable<T[]> {
    const q = query(this.collectionRef, where(field, '==', value));
    return collectionData(q, { idField: 'id' }) as Observable<T[]>;
  }
}

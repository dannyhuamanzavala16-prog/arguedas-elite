import { Injectable, inject } from '@angular/core';
import { initializeApp, deleteApp, getApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from '@angular/fire/firestore';
import { Estudiante } from '../../shared/models/estudiante.model';
import { FirestoreCollectionService } from '../../shared/services/firestore.service';
import { CatalogosService } from '../../shared/services/catalogos.service';

@Injectable({ providedIn: 'root' })
export class EstudiantesService extends FirestoreCollectionService<Estudiante> {
  private readonly catalogos = inject(CatalogosService);
  /** Lista reactiva — se actualiza automáticamente cuando Firestore cambia */
  readonly estudiantes = this.collectionSignal([]);

  constructor() {
    super('estudiantes');
  }

  private obtenerNumerosUsados(list: Estudiante[], prefix: string): Set<number> {
    return new Set(
      list
        .filter((e) => e.codigo.startsWith(`#${prefix}`))
        .map((e) => {
          const match = e.codigo.match(/(\d+)$/);
          return match ? parseInt(match[1], 10) : NaN;
        })
        .filter((num) => !isNaN(num)),
    );
  }

  private siguienteNumeroLibre(usados: Set<number>): number {
    let n = 1;
    while (usados.has(n)) n++;
    return n;
  }

  /**
   * Calcula el próximo código disponible para un ciclo+año sin persistir nada.
   * @param ciclo 'I' o 'II'
   * @param year Año del ciclo (ej: 2026). Se usa YY en el código.
   */
  previewNextCodigo(ciclo: 'I' | 'II', year: number): { docId: string; codigo: string } {
    const yy = String(year).slice(-2);
    const prefix = ciclo === 'I' ? `AEI${yy}` : `AEII${yy}`;
    const usados = this.obtenerNumerosUsados(this.estudiantes(), prefix);
    const nextNum = this.siguienteNumeroLibre(usados);
    const padded = String(nextNum).padStart(ciclo === 'I' ? 4 : 3, '0');
    const docId = `${prefix}${padded}`;
    return { docId, codigo: `#${docId}` };
  }

  /**
   * Crea un usuario en Firebase Auth usando una app secundaria para no
   * reemplazar la sesión del admin actual.
   */
  private async crearUsuarioAuth(email: string, password: string): Promise<string> {
    const secondaryName = `secondary-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const secondaryApp = initializeApp(getApp().options, secondaryName);
    try {
      const secondaryAuth = getAuth(secondaryApp);
      const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
      await signOut(secondaryAuth);
      return cred.user.uid;
    } finally {
      await deleteApp(secondaryApp);
    }
  }

  /**
   * Registra un estudiante:
   * 1. Genera código correlativo por año+ciclo (ej: #AEI260001 o #AEII26001)
   * 2. Crea cuenta en Firebase Auth con app secundaria (no afecta sesión admin)
   * 3. Crea documento en usuarios/{uid} con rol 'estudiante'
   * 4. Crea documento en estudiantes/{docId}
   *
   * El código (sin #) se usa como username y contraseña inicial.
   *
   * @param ciclo 'I' o 'II' - determina el formato del código
   * @param year Año del ciclo (ej: 2026). Se usa YY en el código.
   * @returns El código generado (ej: #AEI260001)
   */
  async crear(est: Omit<Estudiante, 'codigo' | 'createdAt' | 'email'>, ciclo: 'I' | 'II', year: number): Promise<string> {
    const yy = String(year).slice(-2);
    const prefix = ciclo === 'I' ? `AEI${yy}` : `AEII${yy}`;
    const usados = this.obtenerNumerosUsados(this.estudiantes(), prefix);
    let nextNum = this.siguienteNumeroLibre(usados);

    const maxAttempts = 50;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      while (usados.has(nextNum)) nextNum++;
      const num = nextNum;
      const padded = String(num).padStart(ciclo === 'I' ? 4 : 3, '0');
      const docId = `${prefix}${padded}`;
      const codigo = `#${docId}`;
      const email = `${docId}@arguedas.edu.pe`;
      nextNum++;
      try {
        const existing = await getDoc(doc(this.firestore, 'estudiantes', docId));
        if (existing.exists()) {
          usados.add(num);
          continue;
        }

        const uid = await this.crearUsuarioAuth(email, docId);

        await setDoc(doc(this.firestore, 'usuarios', uid), {
          username: docId,
          role: 'estudiante' as const,
          nombre: est.nombre,
          email,
          foto: est.foto ?? '',
          telefono: est.telefono ?? '',
          telefonoApoderado: est.telefonoApoderado ?? '',
          estado: est.estado,
        });

        const cursosEsperados = this.catalogos.getCursosPorCarrera(est.carrera);
        const cursos = cursosEsperados.length > 0 ? cursosEsperados : (est.cursos ?? []);

        await setDoc(doc(this.firestore, 'estudiantes', docId), {
          nombre: est.nombre,
          email,
          salon: est.salon,
          aula: est.aula ?? '',
          carrera: est.carrera,
          cursos,
          estado: est.estado,
          foto: est.foto ?? '',
          telefono: est.telefono ?? '',
          telefonoApoderado: est.telefonoApoderado ?? '',
          codigo,
          createdAt: new Date().toISOString(),
        });

        return codigo;
      } catch (err: any) {
        if (err?.code === 'auth/email-already-in-use') {
          usados.add(num);
          continue; // probar siguiente número
        }
        throw err;
      }
    }
    throw new Error('No se pudo generar un código disponible. Intenta de nuevo.');
  }

  async actualizar(codigo: string, cambios: Partial<Estudiante>): Promise<void> {
    const docId = codigo.replace('#', '');
    const actual = this.getByCodigo(codigo);
    const carrera = cambios.carrera ?? actual?.carrera ?? '';
    const cursosEsperados = carrera ? this.catalogos.getCursosPorCarrera(carrera) : [];
    const normalizados: Partial<Estudiante> = {
      ...cambios,
      ...(cursosEsperados.length > 0 ? { cursos: cursosEsperados } : {}),
    };
    await this.update(docId, normalizados);

    const camposUsuario: Record<string, any> = {};
    if (cambios.foto !== undefined) camposUsuario['foto'] = cambios.foto;
    if (cambios.telefono !== undefined) camposUsuario['telefono'] = cambios.telefono;
    if (cambios.telefonoApoderado !== undefined) camposUsuario['telefonoApoderado'] = cambios.telefonoApoderado;
    if (cambios.nombre !== undefined) camposUsuario['nombre'] = cambios.nombre;
    if (cambios.estado !== undefined) camposUsuario['estado'] = cambios.estado;

    if (Object.keys(camposUsuario).length > 0) {
      const q = query(collection(this.firestore, 'usuarios'), where('username', '==', docId));
      const snapshot = await getDocs(q);
      snapshot.forEach((d) => updateDoc(doc(this.firestore, `usuarios/${d.id}`), camposUsuario));
    }
  }

  async eliminar(codigo: string): Promise<void> {
    const docId = codigo.replace('#', '');
    await this.delete(docId);

    // Elimina el perfil en usuarios. La cuenta de Firebase Auth requiere Admin SDK/backend.
    const q = query(collection(this.firestore, 'usuarios'), where('username', '==', docId));
    const snapshot = await getDocs(q);
    await Promise.all(snapshot.docs.map((d) => deleteDoc(doc(this.firestore, 'usuarios', d.id))));
  }

  getByCodigo(codigo: string): Estudiante | undefined {
    return this.estudiantes().find((e) => e.codigo === codigo);
  }

  getCarreras(): string[] {
    return this.catalogos.carreras();
  }
}

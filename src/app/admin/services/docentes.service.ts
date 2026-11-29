import { Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { initializeApp, deleteApp, getApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, query, setDoc, updateDoc, where } from '@angular/fire/firestore';
import { Docente } from '../../shared/models/docente.model';
import { FirestoreCollectionService } from '../../shared/services/firestore.service';

@Injectable({ providedIn: 'root' })
export class DocentesService extends FirestoreCollectionService<Docente> {
  readonly docentes = toSignal(this.getAll(), { initialValue: [] as Docente[] });

  constructor() {
    super('docentes');
  }

  /** Calcula el próximo código disponible sin persistir nada */
  previewNextCodigo(): { docId: string; codigo: string } {
    const list = this.docentes();
    let nextNum = 1;
    if (list.length > 0) {
      const numbers = list
        .map((d) => {
          // Soporta formato viejo (#DOC-2025-001) y nuevo (#DOC001)
          const match = d.codigo.match(/(\d+)$/);
          return match ? parseInt(match[1], 10) : NaN;
        })
        .filter((num) => !isNaN(num));
      if (numbers.length > 0) {
        nextNum = Math.max(...numbers) + 1;
      }
    }
    const padded = String(nextNum).padStart(3, '0');
    const docId = `DOC${padded}`;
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
   * Registra un docente:
   * 1. Genera código correlativo (ej: #DOC001)
   * 2. Crea cuenta en Firebase Auth con app secundaria (no afecta sesión admin)
   * 3. Crea documento en usuarios/{uid} con rol 'docente'
   * 4. Crea documento en docentes/{docId}
   *
   * El código (sin #) se usa como username y contraseña inicial.
   *
   * @returns El código generado (ej: #DOC001)
   */
  async crear(data: Omit<Docente, 'codigo' | 'createdAt' | 'email'>): Promise<string> {
    const list = this.docentes();
    let nextNum = 1;
    if (list.length > 0) {
      const numbers = list
        .map((d) => {
          const match = d.codigo.match(/(\d+)$/);
          return match ? parseInt(match[1], 10) : NaN;
        })
        .filter((num) => !isNaN(num));
      if (numbers.length > 0) nextNum = Math.max(...numbers) + 1;
    }

    const maxAttempts = 50;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const num = nextNum + attempt;
      const padded = String(num).padStart(3, '0');
      const docId = `DOC${padded}`;
      const codigo = `#${docId}`;
      const email = `${docId}@arguedas.edu.pe`;

      try {
        const uid = await this.crearUsuarioAuth(email, docId);

        await setDoc(doc(this.firestore, 'usuarios', uid), {
          username: docId,
          role: 'docente' as const,
          nombre: data.nombre,
          email,
          foto: data.foto ?? '',
          telefono: data.telefono ?? '',
          especializacion: data.especializacion ?? '',
          fechaNacimiento: data.fechaNacimiento ?? '',
        });

        await setDoc(doc(this.firestore, 'docentes', docId), {
          nombre: data.nombre,
          email,
          especialidad: data.especialidad,
          cursos: data.cursos,
          estado: data.estado,
          foto: data.foto ?? '',
          telefono: data.telefono ?? '',
          especializacion: data.especializacion ?? '',
          fechaNacimiento: data.fechaNacimiento ?? '',
          codigo,
          createdAt: new Date().toISOString(),
        });

        return codigo;
      } catch (err: any) {
        if (err?.code === 'auth/email-already-in-use') {
          continue;
        }
        throw err;
      }
    }

    throw new Error('No se pudo generar un código disponible. Intenta de nuevo.');
  }

  async actualizar(codigo: string, cambios: Partial<Docente>): Promise<void> {
    const docId = codigo.replace('#', '');
    await this.update(docId, cambios);

    // Sincronizar campos relevantes a usuarios/{uid}
    const camposUsuario: Record<string, any> = {};
    if (cambios.foto !== undefined) camposUsuario['foto'] = cambios.foto;
    if (cambios.telefono !== undefined) camposUsuario['telefono'] = cambios.telefono;
    if (cambios.especializacion !== undefined) camposUsuario['especializacion'] = cambios.especializacion;
    if (cambios.fechaNacimiento !== undefined) camposUsuario['fechaNacimiento'] = cambios.fechaNacimiento;
    if (cambios.nombre !== undefined) camposUsuario['nombre'] = cambios.nombre;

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

  getEspecialidades(): string[] {
    return [...new Set(this.docentes().map((d) => d.especialidad))];
  }
}

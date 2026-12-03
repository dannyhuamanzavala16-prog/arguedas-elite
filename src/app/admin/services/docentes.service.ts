import { Injectable, computed, inject } from '@angular/core';
import { initializeApp, deleteApp, getApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from '@angular/fire/firestore';
import { CursoAsignado, Docente } from '../../shared/models/docente.model';
import { FirestoreCollectionService } from '../../shared/services/firestore.service';
import { CatalogosService } from '../../shared/services/catalogos.service';

@Injectable({ providedIn: 'root' })
export class DocentesService extends FirestoreCollectionService<Docente> {
  private readonly catalogos = inject(CatalogosService);
  private readonly rawDocentes = this.collectionSignal([]);
  readonly docentes = computed(() => this.rawDocentes().map((d) => this.normalizarDocente(d)));

  constructor() {
    super('docentes');
  }

  private normalizarDocente(docente: Docente): Docente {
    return { ...docente, cursos: this.normalizarCursos(docente.cursos as any) };
  }

  private normalizarCursos(cursos: any): CursoAsignado[] {
    if (!Array.isArray(cursos)) return [];
    const cat = this.catalogos.catalogos();
    const out: CursoAsignado[] = [];
    for (const item of cursos) {
      if (typeof item === 'string') {
        const curso = item.trim();
        if (!curso) continue;
        const grupos = Object.entries(cat.cursosPorGrupo)
          .filter(([, lista]) => lista.includes(curso))
          .map(([grupo]) => grupo);
        if (grupos.length === 1) out.push({ curso, grupo: grupos[0] });
        else if (grupos.length > 1) out.push({ curso, grupo: '' }); // legacy ambiguo: requiere edición
        else out.push({ curso, grupo: '' });
      } else if (item && typeof item === 'object' && typeof item.curso === 'string') {
        const curso = item.curso.trim();
        const grupo = typeof item.grupo === 'string' ? item.grupo.trim() : '';
        if (curso) out.push({ curso, grupo });
      }
    }
    // dedupe por curso+grupo
    const seen = new Set<string>();
    return out.filter((a) => {
      const k = `${a.curso}__${a.grupo}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  private obtenerNumerosUsados(list: Docente[], prefix: string): Set<number> {
    return new Set(
      list
        .filter((d) => d.codigo.startsWith(`#${prefix}`))
        .map((d) => {
          const match = d.codigo.match(/(\d+)$/);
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

    /** Calcula el próximo código disponible para un año sin persistir nada */
  previewNextCodigo(year: number): { docId: string; codigo: string } {
    const yy = String(year).slice(-2);
    const prefix = `DOC${yy}`;
    const usados = this.obtenerNumerosUsados(this.docentes(), prefix);
    const nextNum = this.siguienteNumeroLibre(usados);
    const padded = String(nextNum).padStart(3, '0');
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
  async crear(data: Omit<Docente, 'codigo' | 'createdAt' | 'email'>, year: number): Promise<string> {
    const yy = String(year).slice(-2);
    const prefix = `DOC${yy}`;
    const usados = this.obtenerNumerosUsados(this.docentes(), prefix);
    let nextNum = this.siguienteNumeroLibre(usados);

    const maxAttempts = 50;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      while (usados.has(nextNum)) nextNum++;
      const num = nextNum;
      const padded = String(num).padStart(3, '0');
      const docId = `${prefix}${padded}`;
      const codigo = `#${docId}`;
      const email = `${docId}@arguedas.edu.pe`;
      nextNum++;

      try {
        const existing = await getDoc(doc(this.firestore, 'docentes', docId));
        if (existing.exists()) {
          usados.add(num);
          continue;
        }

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
          estado: data.estado,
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
          ciclo: data.ciclo ?? '',
          codigo,
          createdAt: new Date().toISOString(),
        });

        return codigo;
      } catch (err: any) {
        if (err?.code === 'auth/email-already-in-use') {
          usados.add(num);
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

  getEspecialidades(): string[] {
    return [...new Set(this.docentes().map((d) => d.especialidad))];
  }
}

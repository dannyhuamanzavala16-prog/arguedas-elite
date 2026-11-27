import { Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Horario } from '../../shared/models/horario.model';
import { FirestoreCollectionService } from '../../shared/services/firestore.service';

@Injectable({ providedIn: 'root' })
export class HorariosService extends FirestoreCollectionService<Horario> {
  readonly horarios = toSignal(this.getAll(), { initialValue: [] as Horario[] });

  constructor() {
    super('horarios');
  }

  async crear(data: Omit<Horario, 'id'>): Promise<string> {
    return this.create(data as Horario);
  }

  async actualizar(id: string, cambios: Partial<Horario>): Promise<void> {
    await this.update(id, cambios);
  }

  async eliminar(id: string): Promise<void> {
    await this.delete(id);
  }
}

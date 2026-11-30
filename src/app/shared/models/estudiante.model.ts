export interface Estudiante {
  id?: string;
  createdAt?: string;
  codigo: string;
  nombre: string;
  email: string;
  salon: string;
  aula?: string;
  carrera: string;
  cursos?: string[];
  estado: 'Activo' | 'Pendiente';
  telefono?: string;
  telefonoApoderado?: string;
  foto?: string;
}

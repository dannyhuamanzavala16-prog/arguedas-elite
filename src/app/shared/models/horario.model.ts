export interface Horario {
  id?: string;
  docenteCodigo: string;
  docenteNombre: string;
  curso: string;
  grupo: string;
  aula?: string;
  diaSemana: 'Lunes' | 'Martes' | 'Miércoles' | 'Jueves' | 'Viernes';
  horaInicio: string; // "HH:mm"
  horaFin: string; // "HH:mm"
}

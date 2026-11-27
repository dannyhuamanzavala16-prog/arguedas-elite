export interface Horario {
  id?: string;
  docenteCodigo: string;
  docenteNombre: string;
  curso: string;
  grupo: string;
  diaSemana: 'Lunes' | 'Martes' | 'Miércoles' | 'Jueves' | 'Viernes' | 'Sábado';
  horaInicio: string; // "HH:mm"
  horaFin: string; // "HH:mm"
}

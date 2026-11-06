// src/app/pages/contabilidad/models/planilla.models.ts
// Sueldos y planillas: configuración (paramétricas), configuración de cada
// persona del personal, cálculos de boleta y planilla mensual. Todo es
// opcional: lo que la persona no tiene marcado no se calcula, y lo que se
// envía a mano manda sobre el cálculo.
import { DatosPagoRequest } from './prestamo-personal.models';
import { DescuentoPrestamoRequest, PrestamoParaBoleta } from './boleta-pago.models';

// ------------------------------------------------------------ paramétricas
export type TipoConceptoPlanilla = 'DESCUENTO_LABORAL' | 'APORTE_PATRONAL';
/** ATRASO: desde/hasta en MINUTOS acumulados del mes; valor = días de haber. */
export type TipoEscalaPlanilla = 'BONO_ANTIGUEDAD' | 'VACACION' | 'ATRASO';

/** Valor suelto (salario mínimo, recargo de horas extra...). Numéricos llegan como string. */
export interface ParametroPlanilla {
  id: number;
  codigo: string;
  descripcion: string;
  valor: string | number;
  unidad?: string | null;
  activo?: boolean;
}

/** monto = max(0, totalGanado − montoDesde) × porcentaje / 100 */
export interface ConceptoPlanilla {
  id: number;
  codigo: string;
  nombre: string;
  tipo: TipoConceptoPlanilla;
  entidad: string;
  porcentaje: string | number;
  montoDesde: string | number;
  orden: number;
  activo?: boolean;
}

export interface EscalaPlanilla {
  id?: number;
  tipo?: TipoEscalaPlanilla;
  aniosDesde: number;
  /** null = en adelante. */
  aniosHasta: number | null;
  valor: string | number;
}

/** Checks de lo que le corresponde a un contrato o a una persona. */
export interface ChecksPlanilla {
  aplicaBonoAntiguedad: boolean;
  aplicaHorasExtra: boolean;
  aplicaAguinaldo: boolean;
  aplicaVacaciones: boolean;
  aplicaIndemnizacion: boolean;
  aplicaDesahucio: boolean;
}

export const CHECKS_PLANILLA: { clave: keyof ChecksPlanilla; etiqueta: string; ayuda: string }[] = [
  { clave: 'aplicaBonoAntiguedad', etiqueta: 'Bono de antigüedad', ayuda: 'Se calcula por años cumplidos sobre N salarios mínimos' },
  { clave: 'aplicaHorasExtra', etiqueta: 'Horas extra', ayuda: 'Permite cargar horas extra (al doble de la hora normal)' },
  { clave: 'aplicaAguinaldo', etiqueta: 'Aguinaldo', ayuda: 'Aguinaldo de Navidad y su proporcional en el finiquito' },
  { clave: 'aplicaVacaciones', etiqueta: 'Vacaciones', ayuda: 'Acumula días de vacación y se pagan los pendientes al retirarse' },
  { clave: 'aplicaIndemnizacion', etiqueta: 'Indemnización', ayuda: 'Un sueldo promedio por año trabajado al retirarse' },
  { clave: 'aplicaDesahucio', etiqueta: 'Desahucio', ayuda: 'N sueldos si se lo despide sin preaviso' },
];

export interface TipoContrato extends ChecksPlanilla {
  id: number;
  descripcion: string;
  activo?: boolean;
  conceptos?: ConceptoPlanilla[];
}

/** Horas de un día (1 = lunes ... 7 = domingo), "HH:MM" o "HH:MM:SS". Sin almuerzo = continuo. */
export interface HorarioTrabajoDia {
  id?: number;
  diaSemana: number;
  horaIngreso: string;
  horaSalidaAlmuerzo?: string | null;
  horaRetornoAlmuerzo?: string | null;
  horaSalida: string;
}

/** Horario de trabajo; con idHorarioReemplaza + vigencia es de temporada (invierno). */
export interface HorarioTrabajo {
  id: number;
  descripcion: string;
  idHorarioReemplaza?: number | null;
  horarioReemplaza?: { id: number; descripcion: string } | null;
  vigenciaDesde?: string | null;
  vigenciaHasta?: string | null;
  observaciones?: string | null;
  activo?: boolean;
  dias: HorarioTrabajoDia[];
}

export interface GuardarHorarioRequest {
  id?: number;
  descripcion: string;
  idHorarioReemplaza?: number | null;
  vigenciaDesde?: string | null;
  vigenciaHasta?: string | null;
  observaciones?: string;
  dias: HorarioTrabajoDia[];
}

// ------------------------------------------- beneficios (lactancia...)
/** Catálogo: bono extra que se paga en la boleta durante `meses` meses. Va `porcentaje` (del salario de la persona) o `monto`. */
export interface BeneficioPlanilla {
  id: number;
  nombre: string;
  porcentaje: string | number | null;
  monto: string | number | null;
  meses: number;
  /** Entra en la base de AFP/CNS. */
  cotiza: boolean;
  descripcion: string | null;
  activo?: boolean;
}

/** POST /parametricas/planilla/beneficios — sin `id` crea, con `id` actualiza. */
export interface GuardarBeneficioRequest {
  id?: number;
  nombre: string;
  porcentaje: number | null;
  monto: number | null;
  meses: number;
  cotiza: boolean;
  descripcion?: string | null;
}

export type EstadoPersonalBeneficio = 'POR_INICIAR' | 'VIGENTE' | 'CONCLUIDO' | 'ANULADO';

/** GET /contabilidad/personal-beneficio/:idPersona */
export interface PersonalBeneficio {
  id: string;
  idBeneficioPlanilla: number;
  nombre: string | null;
  /** Primer mes (día 1). */
  fechaInicio: string;
  /** Último mes (día 1). */
  fechaFin: string;
  meses: number;
  porcentaje: number | null;
  monto: number | null;
  cotiza: boolean;
  observaciones: string | null;
  /** Lo que se paga por mes, con el salario mínimo / salario de hoy. */
  importeMensual: number;
  cuotasPagadas: number;
  totalPagado: number;
  pagos: { mes: string; numeroBoleta: number; monto: number }[];
  estado: EstadoPersonalBeneficio;
  activo: boolean;
}

/** POST /contabilidad/personal-beneficio. Lo omitido se copia del catálogo (al asignar). */
export interface GuardarPersonalBeneficioRequest {
  id?: string;
  idPersona: string;
  idBeneficioPlanilla: number;
  fechaInicio: string;
  meses?: number;
  porcentaje?: number | null;
  monto?: number | null;
  cotiza?: boolean;
  observaciones?: string | null;
}

/** GET /parametricas/planilla/configuracion */
export interface ConfiguracionPlanilla {
  parametros: ParametroPlanilla[];
  conceptos: ConceptoPlanilla[];
  beneficios?: BeneficioPlanilla[];
  escalas: { bonoAntiguedad: EscalaPlanilla[]; vacacion: EscalaPlanilla[]; atraso: EscalaPlanilla[] };
  tiposContrato: TipoContrato[];
  horarios: HorarioTrabajo[];
  empleador?: DatosEmpleador;
}

/** Datos de la empresa como empleador: cabecera y pie de la planilla de sueldos. */
export interface DatosEmpleador {
  id?: number;
  razonSocial: string;
  nit: string | null;
  /** Registro Único de Exportadores. */
  ruex: string | null;
  /** Número de Identificación Minera. */
  nim: string | null;
  /** Casa matriz: encabezado de los reportes. */
  sucursal?: string | null;
  puntoVenta?: string | null;
  direccion?: string | null;
  telefono?: string | null;
  ciudad?: string | null;
  numeroEmpleadorMteps: string | null;
  numeroEmpleadorCns: string | null;
  representanteLegal: string | null;
  ciRepresentanteLegal: string | null;
}

export interface GuardarConceptoRequest {
  id?: number;
  codigo: string;
  nombre: string;
  tipo: TipoConceptoPlanilla;
  entidad: string;
  porcentaje: number;
  montoDesde?: number;
  orden?: number;
}

export interface GuardarTipoContratoRequest extends Partial<ChecksPlanilla> {
  id?: number;
  descripcion: string;
  idsConceptos?: number[];
}

// ------------------------------------------------------ configuración persona
export interface PersonalPlanillaResumen {
  id: string;
  nombre: string;
  numeroDocumento: string | null;
  fechaInicioLaboral: string | null;
  fechaFinLabores: string | null;
  salarioMensual: number | null;
  configuracion:
    | (ChecksPlanilla & {
        id: string;
        tipoContrato: string | null;
        cargo: string | null;
        controlaAsistencia: boolean;
        aplicaRcIva?: boolean;
        aplicaOtrosDescuentosLey?: boolean;
        conceptos: string[];
      })
    | null;
}

/** GET /contabilidad/personal-planilla/:idPersona */
export interface PersonalPlanillaDetalle {
  persona: {
    id: string;
    nombre: string;
    /** Tipos de la persona (CHOFER, MUESTRERO...); se proponen como cargo. */
    tipos?: string[];
    numeroDocumento: string | null;
    fechaInicioLaboral: string | null;
    fechaFinLabores: string | null;
    salarioMensual: number | null;
  };
  configurado: boolean;
  configuracion: ChecksPlanilla & {
    id: string | null;
    idTipoContrato: number | null;
    tipoContrato: string | null;
    cargo: string | null;
    nuaCua: string | null;
    matriculaCns: string | null;
    observaciones: string | null;
    controlaAsistencia: boolean;
    /** La boleta pide RC-IVA / otros descuentos de ley (a mano). */
    aplicaRcIva: boolean;
    aplicaOtrosDescuentosLey: boolean;
    idHorarioTrabajo: number | null;
    horarioTrabajo: string | null;
  };
  conceptos: {
    id: number;
    codigo: string;
    nombre: string;
    tipo: TipoConceptoPlanilla;
    entidad: string;
    porcentaje: number;
    montoDesde: number;
    aplica: boolean;
  }[];
  antiguedad: { aniosCumplidos: number; porcentajeBono: number; baseBono: number; bonoMensual: number };
  vacaciones: { saldo: number; ganados: number; tomadas: number; pagadas: number; ajustes: number };
}

export interface GuardarPersonalPlanillaRequest extends Partial<ChecksPlanilla> {
  idPersona: string;
  idTipoContrato?: number | null;
  usarDefectosContrato?: boolean;
  cargo?: string;
  nuaCua?: string;
  matriculaCns?: string;
  idsConceptos?: number[];
  observaciones?: string;
  /** Marca asistencia y se le pueden descontar atrasos (no al personal de ruta). */
  controlaAsistencia?: boolean;
  aplicaRcIva?: boolean;
  aplicaOtrosDescuentosLey?: boolean;
  idHorarioTrabajo?: number | null;
}

// -------------------------------------------------------------- vacaciones
export type TipoVacacion = 'TOMADA' | 'PAGADA' | 'AJUSTE';

export interface Vacacion {
  id: string;
  idPersona: string;
  tipo: TipoVacacion;
  fechaDesde: string;
  fechaHasta?: string | null;
  dias: string | number;
  idBoletaPago?: string | null;
  observaciones?: string | null;
  activo?: boolean;
}

/** GET /contabilidad/vacacion/:idPersona */
export interface SaldoVacaciones {
  fecha: string;
  aniosCumplidos: number;
  ganados: number;
  ajustes: number;
  tomadas: number;
  pagadas: number;
  saldo: number;
  proporcionalAnioEnCurso: number;
  movimientos: Vacacion[];
}

export interface RegistrarVacacionRequest {
  idPersona: string;
  tipo: 'TOMADA' | 'AJUSTE';
  fechaDesde: string;
  fechaHasta?: string;
  dias: number;
  observaciones?: string;
}

// ------------------------------------------------------------------ cálculo
export type TipoBoletaPago = 'SUELDO' | 'AGUINALDO' | 'FINIQUITO' | 'RETROACTIVO' | 'COMPLEMENTARIO';
export type TipoDetalleBoleta = 'INGRESO' | 'DESCUENTO_LABORAL' | 'APORTE_PATRONAL' | 'SANCION';

export interface LineaDetalleBoleta {
  id?: string;
  tipo: TipoDetalleBoleta;
  idConceptoPlanilla: number | null;
  codigo: string;
  nombre: string;
  entidad: string | null;
  porcentaje: string | number | null;
  base: string | number | null;
  monto: string | number;
  orden: number;
  /** Solo en las líneas de beneficios (lactancia, natalidad...). */
  idPersonalBeneficio?: string | null;
  /** Solo en las líneas SANCION (memorándum descontado). */
  idMemorandum?: string | null;
}

/** Respuesta de todos los POST .../calcular (montos como número). */
export interface CalculoBoleta {
  tipo: TipoBoletaPago;
  fechaDesde: string;
  fechaHasta: string;
  diasTrabajados: number | null;
  salarioBase: number;
  bonoAntiguedad: number;
  horasExtra: number;
  montoHorasExtra: number;
  diasDominicales: number;
  montoDominicales: number;
  otrosIngresos: number;
  /** Beneficios del mes (lactancia, natalidad...). */
  montoBeneficios?: number;
  totalGanado: number;
  aporteLaboral: number;
  rcIva: number;
  otrosDescuentosLey: number;
  /** Atrasos, salidas antes de hora y faltas descontados (solo sueldo). */
  descuentoAtrasos: number;
  minutosAtraso: number;
  diasFalta: number;
  /** Sanciones de memorándums descontadas (solo sueldo). */
  descuentoSanciones?: number;
  totalDescuentosLey: number;
  liquidoPagable: number;
  totalAportePatronal: number;
  detalles: LineaDetalleBoleta[];
  explicacion: Record<string, any>;
  /** Solo sueldo y finiquito: préstamos vigentes con su descuento sugerido. */
  prestamos?: PrestamoParaBoleta[];
}

/** POST /contabilidad/boleta-pago/calcular. Lo omitido se calcula. */
export interface CalcularBoletaRequest {
  idPersona: string;
  fechaDesde: string;
  fechaHasta: string;
  diasTrabajados?: number;
  salarioBase?: number;
  bonoAntiguedad?: number;
  horasExtra?: number;
  /** Cuánto vale cada hora extra: importe = horasExtra × valorHoraExtra. */
  valorHoraExtra?: number;
  montoHorasExtra?: number;
  /** Domingos trabajados en el periodo. */
  diasDominicales?: number;
  /** Cuánto vale cada dominical: importe = diasDominicales × valorDominical. */
  valorDominical?: number;
  montoDominicales?: number;
  otrosIngresos?: number;
  /** false = no pagar en esta boleta los beneficios del mes. Por defecto true. */
  incluirBeneficios?: boolean;
  aporteLaboral?: number;
  rcIva?: number;
  otrosDescuentosLey?: number;
  /** Descontar atrasos y faltas sin justificar del periodo. */
  descontarAtrasos?: boolean;
  /** Monto de atrasos a mano (manda sobre el calculado). */
  descuentoAtrasos?: number;
  /** Descontar las sanciones pendientes de memorándums. Por defecto true. */
  descontarSanciones?: boolean;
}

/** Datos de pago de aguinaldo, finiquito y retroactivo. */
export interface PagoBoletaRequest extends DatosPagoRequest {
  fechaPago: string;
  descuentos?: DescuentoPrestamoRequest[];
  concepto?: string;
  observaciones?: string;
}

export interface CalcularAguinaldoRequest {
  idPersona: string;
  gestion: number;
  promedio?: number;
  diasTrabajados?: number;
}

export interface OtroIngresoRequest {
  nombre: string;
  monto: number;
}

export interface CalcularFiniquitoRequest {
  idPersona: string;
  fechaRetiro: string;
  motivoRetiro?: string;
  promedio?: number;
  incluirIndemnizacion?: boolean;
  incluirDesahucio?: boolean;
  incluirAguinaldo?: boolean;
  incluirVacaciones?: boolean;
  diasVacacion?: number;
  otrosIngresos?: OtroIngresoRequest[];
}

export interface CalcularRetroactivoRequest {
  idPersona: string;
  fechaDesde: string;
  fechaHasta: string;
  nuevoSalario?: number;
}

export type EmitirAguinaldoRequest = CalcularAguinaldoRequest & PagoBoletaRequest;
export type EmitirFiniquitoRequest = CalcularFiniquitoRequest & PagoBoletaRequest & { registrarRetiro?: boolean };
export type EmitirRetroactivoRequest = CalcularRetroactivoRequest & PagoBoletaRequest & { actualizarSalario?: boolean };

// ---------------------------------------------------------- planilla mensual
export interface ColumnaPlanilla {
  codigo: string;
  nombre: string;
  tipo: TipoConceptoPlanilla;
  entidad: string;
  porcentaje: number | null;
  orden: number;
}

export interface FilaPlanilla {
  idBoleta: string;
  numero: number;
  tipo: TipoBoletaPago;
  fechaPago: string;
  periodo: { desde: string; hasta: string };
  persona: {
    id: string;
    nombre: string;
    numeroDocumento: string | null;
    fechaInicioLaboral: string | null;
    cargo: string | null;
    nuaCua: string | null;
    matriculaCns: string | null;
    tipoContrato: string | null;
  };
  diasTrabajados: number | null;
  salarioBase: number;
  bonoAntiguedad: number;
  horasExtra: number;
  montoHorasExtra: number;
  diasDominicales?: number;
  montoDominicales?: number;
  otrosIngresos: number;
  /** Beneficios del mes (lactancia, natalidad...). */
  montoBeneficios?: number;
  totalGanado: number;
  /** Monto por código de concepto; falta = 0. */
  montos: Partial<Record<string, number>>;
  aporteLaboral: number;
  rcIva: number;
  otrosDescuentosLey: number;
  descuentoAtrasos: number;
  descuentoSanciones?: number;
  minutosAtraso: number;
  diasFalta: number;
  totalDescuentosLey: number;
  liquidoPagable: number;
  totalAportePatronal: number;
  totalDescuentoPrestamos: number;
  montoPagado: number;
}

/** GET /contabilidad/boleta-pago/planilla */
export interface PlanillaMensual {
  gestion: number;
  mes: number;
  desde: string;
  hasta: string;
  columnas: ColumnaPlanilla[];
  filas: FilaPlanilla[];
  totales: {
    salarioBase: number;
    bonoAntiguedad: number;
    montoHorasExtra: number;
    montoDominicales?: number;
    otrosIngresos: number;
    montoBeneficios?: number;
    totalGanado: number;
    porConcepto: Partial<Record<string, number>>;
    aporteLaboral: number;
    rcIva: number;
    otrosDescuentosLey: number;
    descuentoAtrasos: number;
    descuentoSanciones?: number;
    totalDescuentosLey: number;
    liquidoPagable: number;
    totalAportePatronal: number;
    totalDescuentoPrestamos: number;
    montoPagado: number;
    costoEmpresa: number;
  };
  porEntidad: { entidad: string; descuentoLaboral: number; aportePatronal: number; total: number }[];
}

export const ETIQUETA_TIPO_BOLETA: Record<TipoBoletaPago, string> = {
  SUELDO: 'Sueldo',
  AGUINALDO: 'Aguinaldo',
  FINIQUITO: 'Finiquito',
  RETROACTIVO: 'Retroactivo',
  COMPLEMENTARIO: 'Pago complementario',
};

// -------------------------------------------------------------- asistencia
/** Resumen de atrasos que el back adjunta al cálculo de la boleta (explicacion.atrasos). */
export interface ResumenAtrasos {
  controlaAsistencia: boolean;
  desde: string;
  hasta: string;
  minutosAtraso: number;
  minutosSalidaAnticipada: number;
  minutosDescontables: number;
  diasFalta: number;
  diasJustificados: number;
  modo: 'PROPORCIONAL' | 'ESCALA';
  valorMinuto: number;
  haberDiario: number;
  montoAtrasos: number;
  montoFaltas: number;
  monto: number;
  explicacion: string;
  descontado?: boolean;
  manual?: boolean;
}

export interface RegistroAsistencia {
  id?: string;
  horaIngreso: string | null;
  horaSalidaAlmuerzo: string | null;
  horaRetornoAlmuerzo: string | null;
  horaSalida: string | null;
  falta: boolean;
  justificado: boolean;
  justificacion: string | null;
  observaciones: string | null;
}

export interface DiaAsistencia {
  fecha: string;
  diaSemana: number;
  nombreDia: string;
  /** Horario que rige ese día; null = no laborable. */
  horario: {
    idHorario: number;
    descripcion: string;
    temporada: boolean;
    horaIngreso: string;
    horaSalidaAlmuerzo: string | null;
    horaRetornoAlmuerzo: string | null;
    horaSalida: string;
  } | null;
  registro: RegistroAsistencia | null;
  minutosAtraso: number;
  minutosSalidaAnticipada: number;
  marcasFaltantes: string[];
  descontable: boolean;
}

/** GET /contabilidad/asistencia/:idPersona?desde&hasta */
export interface AsistenciaPeriodo {
  persona: { id: string; nombre: string };
  controlaAsistencia: boolean;
  idHorarioTrabajo: number | null;
  tolerancias: { atraso: number; salida: number };
  dias: DiaAsistencia[];
  resumen: {
    minutosAtraso: number;
    minutosSalidaAnticipada: number;
    faltas: number;
    justificados: number;
    diasConMarcasFaltantes: number;
  };
}

export interface GuardarAsistenciaRequest {
  idPersona: string;
  registros: ({ fecha: string } & Partial<RegistroAsistencia>)[];
}

// ------------------------------------------------- planilla para firmas
/** Fila de GET /contabilidad/boleta-pago/planilla-firmas. */
export interface FilaPlanillaFirmas {
  idPersona: string;
  numeroDocumento: string | null;
  nombre: string;
  nacionalidad: string | null;
  fechaNacimiento: string | null;
  sexo: 'F' | 'M' | null;
  ocupacion: string | null;
  fechaIngreso: string | null;
  /** Retiro: sus días pagados ya cortan en esa fecha. */
  fechaRetiro?: string | null;
  motivoRetiro?: string | null;
  tipoContrato: string | null;
  configurado: boolean;
  diasPagados: number;
  horasDia: number;
  salarioMensual: number;
  haberBasico: number;
  bonoAntiguedad: number;
  totalGanado: number;
  descuentos: Partial<Record<string, number>>;
  totalDescuentos: number;
  anticipos: number;
  liquidoPagable: number;
}

export interface PlanillaFirmas {
  gestion: number;
  mes: number;
  desde: string;
  hasta: string;
  idTipoContrato: number | null;
  tipoContrato: string | null;
  columnasDescuento: { codigo: string; nombre: string; porcentaje: number; orden: number }[];
  filas: FilaPlanillaFirmas[];
  totales: {
    haberBasico: number;
    bonoAntiguedad: number;
    totalGanado: number;
    porDescuento: Partial<Record<string, number>>;
    totalDescuentos: number;
    anticipos: number;
    liquidoPagable: number;
  };
}


// ------------------------------------------------------ pago complementario
/** Qué se paga en un pago complementario (periodo con sueldo ya pagado). */
export type TipoIngresoComplementario = 'HORAS_EXTRA' | 'DOMINICALES' | 'OTRO_INGRESO';

/** POST /contabilidad/boleta-pago/complementario: boleta + recibo propio;
 *  en su kardex PERSONAL una línea de control (DEBE = HABER). */
export interface EmitirComplementarioRequest extends DatosPagoRequest {
  idPersona: string;
  fechaDesde: string;
  fechaHasta: string;
  fechaPago: string;
  tipoIngreso: TipoIngresoComplementario;
  /** Horas extra o domingos; con valorUnitario, monto = cantidad × valor. */
  cantidad?: number;
  valorUnitario?: number;
  monto?: number;
  concepto?: string;
  observaciones?: string;
}

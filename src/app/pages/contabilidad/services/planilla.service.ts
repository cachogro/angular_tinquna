// src/app/pages/contabilidad/services/planilla.service.ts
// Sueldos y planillas: panel de configuración (paramétricas), configuración
// de cada persona, vacaciones, cálculos y emisión de aguinaldo / finiquito /
// retroactivo, y planilla mensual.
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { APP_CONFIG } from 'src/app/config';
import { FormatoReporte } from 'src/app/shared/utils/descarga-archivo.util';
import { BoletaPago } from '../models/boleta-pago.models';
import {
  AsistenciaPeriodo,
  BeneficioPlanilla,
  GuardarBeneficioRequest,
  GuardarPersonalBeneficioRequest,
  PersonalBeneficio,
  GuardarAsistenciaRequest,
  GuardarHorarioRequest,
  HorarioTrabajo,
  CalcularAguinaldoRequest,
  CalcularBoletaRequest,
  CalcularFiniquitoRequest,
  CalcularRetroactivoRequest,
  CalculoBoleta,
  ConceptoPlanilla,
  ConfiguracionPlanilla,
  DatosEmpleador,
  EmitirAguinaldoRequest,
  EmitirFiniquitoRequest,
  EmitirComplementarioRequest,
  EmitirRetroactivoRequest,
  EscalaPlanilla,
  GuardarConceptoRequest,
  GuardarPersonalPlanillaRequest,
  GuardarTipoContratoRequest,
  ParametroPlanilla,
  PersonalPlanillaDetalle,
  PersonalPlanillaResumen,
  PlanillaFirmas,
  PlanillaMensual,
  RegistrarVacacionRequest,
  SaldoVacaciones,
  TipoBoletaPago,
  TipoContrato,
  TipoEscalaPlanilla,
} from '../models/planilla.models';

@Injectable({ providedIn: 'root' })
export class PlanillaService {
  private readonly http = inject(HttpClient);
  private readonly parametricasUrl = `${APP_CONFIG.apiUrl}/parametricas`;
  private readonly contabilidadUrl = `${APP_CONFIG.apiUrl}/contabilidad`;
  private readonly boletaUrl = `${APP_CONFIG.apiUrl}/contabilidad/boleta-pago`;

  // ------------------------------------------------------------ paramétricas
  configuracion(): Observable<ConfiguracionPlanilla> {
    return this.http.get<ConfiguracionPlanilla>(`${this.parametricasUrl}/planilla/configuracion`);
  }

  datosEmpleador(): Observable<DatosEmpleador> {
    return this.http.get<DatosEmpleador>(`${this.parametricasUrl}/planilla/empleador`);
  }

  guardarDatosEmpleador(data: DatosEmpleador): Observable<DatosEmpleador> {
    return this.http.post<DatosEmpleador>(`${this.parametricasUrl}/planilla/empleador`, data);
  }

  guardarParametros(parametros: { codigo: string; valor: number }[]): Observable<ParametroPlanilla[]> {
    return this.http.post<ParametroPlanilla[]>(`${this.parametricasUrl}/planilla/parametros`, { parametros });
  }

  guardarConcepto(data: GuardarConceptoRequest): Observable<ConceptoPlanilla> {
    return this.http.post<ConceptoPlanilla>(`${this.parametricasUrl}/planilla/conceptos`, data);
  }

  cambiarEstadoConcepto(id: number, activo: boolean): Observable<ConceptoPlanilla> {
    return this.http.patch<ConceptoPlanilla>(
      `${this.parametricasUrl}/planilla/conceptos/cambiar_estado/${id}`,
      { activo },
    );
  }

  guardarBeneficio(data: GuardarBeneficioRequest): Observable<BeneficioPlanilla> {
    return this.http.post<BeneficioPlanilla>(`${this.parametricasUrl}/planilla/beneficios`, data);
  }

  cambiarEstadoBeneficio(id: number, activo: boolean): Observable<BeneficioPlanilla> {
    return this.http.patch<BeneficioPlanilla>(
      `${this.parametricasUrl}/planilla/beneficios/cambiar_estado/${id}`,
      { activo },
    );
  }

  /** Reemplaza todos los tramos del tipo. */
  guardarEscala(
    tipo: TipoEscalaPlanilla,
    tramos: { aniosDesde: number; aniosHasta: number | null; valor: number }[],
  ): Observable<EscalaPlanilla[]> {
    return this.http.post<EscalaPlanilla[]>(`${this.parametricasUrl}/planilla/escalas`, { tipo, tramos });
  }

  guardarTipoContrato(data: GuardarTipoContratoRequest): Observable<TipoContrato> {
    return this.http.post<TipoContrato>(`${this.parametricasUrl}/tipo-contrato`, data);
  }

  cambiarEstadoTipoContrato(id: number, activo: boolean): Observable<TipoContrato> {
    return this.http.patch<TipoContrato>(`${this.parametricasUrl}/tipo-contrato/cambiar_estado/${id}`, {
      activo,
    });
  }

  listarHorarios(): Observable<HorarioTrabajo[]> {
    return this.http.get<HorarioTrabajo[]>(`${this.parametricasUrl}/horario-trabajo`);
  }

  guardarHorario(data: GuardarHorarioRequest): Observable<HorarioTrabajo> {
    return this.http.post<HorarioTrabajo>(`${this.parametricasUrl}/horario-trabajo`, data);
  }

  cambiarEstadoHorario(id: number, activo: boolean): Observable<HorarioTrabajo> {
    return this.http.patch<HorarioTrabajo>(`${this.parametricasUrl}/horario-trabajo/cambiar_estado/${id}`, { activo });
  }

  // ------------------------------------------------- configuración persona
  listarPersonal(): Observable<PersonalPlanillaResumen[]> {
    return this.http.get<PersonalPlanillaResumen[]>(`${this.contabilidadUrl}/personal-planilla`);
  }

  obtenerPersonal(idPersona: string): Observable<PersonalPlanillaDetalle> {
    return this.http.get<PersonalPlanillaDetalle>(`${this.contabilidadUrl}/personal-planilla/${idPersona}`);
  }

  /** Registra el retiro (último día trabajado y motivo); admite fecha pasada. */
  registrarRetiro(
    idPersona: string,
    data: { fechaRetiro: string; motivoRetiro: string; observacion?: string },
  ): Observable<PersonalPlanillaDetalle & { avisos: string[] }> {
    return this.http.post<PersonalPlanillaDetalle & { avisos: string[] }>(
      `${this.contabilidadUrl}/personal-planilla/${idPersona}/retiro`,
      data,
    );
  }

  anularRetiro(idPersona: string): Observable<PersonalPlanillaDetalle> {
    return this.http.delete<PersonalPlanillaDetalle>(`${this.contabilidadUrl}/personal-planilla/${idPersona}/retiro`);
  }

  guardarPersonal(data: GuardarPersonalPlanillaRequest): Observable<PersonalPlanillaDetalle> {
    return this.http.post<PersonalPlanillaDetalle>(`${this.contabilidadUrl}/personal-planilla`, data);
  }

  // -------------------------------------------------------------- asistencia
  /** Días del rango con su horario, marcas y minutos de atraso (desde/hasta "YYYY-MM-DD"). */
  asistencia(idPersona: string, desde: string, hasta: string): Observable<AsistenciaPeriodo> {
    const params = new HttpParams().set('desde', desde).set('hasta', hasta);
    return this.http.get<AsistenciaPeriodo>(`${this.contabilidadUrl}/asistencia/${idPersona}`, { params });
  }

  /** Crea o actualiza varios días; un día vacío se borra. */
  guardarAsistencia(data: GuardarAsistenciaRequest): Observable<AsistenciaPeriodo> {
    return this.http.post<AsistenciaPeriodo>(`${this.contabilidadUrl}/asistencia/lote`, data);
  }

  // ------------------------------------------- beneficios de la persona
  beneficiosPersona(idPersona: string): Observable<PersonalBeneficio[]> {
    return this.http.get<PersonalBeneficio[]>(`${this.contabilidadUrl}/personal-beneficio/${idPersona}`);
  }

  /** Asigna (sin id) o actualiza; devuelve la lista de la persona. */
  guardarBeneficioPersona(data: GuardarPersonalBeneficioRequest): Observable<PersonalBeneficio[]> {
    return this.http.post<PersonalBeneficio[]>(`${this.contabilidadUrl}/personal-beneficio`, data);
  }

  anularBeneficioPersona(id: string): Observable<PersonalBeneficio[]> {
    return this.http.patch<PersonalBeneficio[]>(`${this.contabilidadUrl}/personal-beneficio/anular/${id}`, {});
  }

  // -------------------------------------------------------------- vacaciones
  vacaciones(idPersona: string, fecha?: string): Observable<SaldoVacaciones> {
    let params = new HttpParams();
    if (fecha) params = params.set('fecha', fecha);
    return this.http.get<SaldoVacaciones>(`${this.contabilidadUrl}/vacacion/${idPersona}`, { params });
  }

  registrarVacacion(data: RegistrarVacacionRequest): Observable<SaldoVacaciones> {
    return this.http.post<SaldoVacaciones>(`${this.contabilidadUrl}/vacacion`, data);
  }

  anularVacacion(id: string): Observable<SaldoVacaciones> {
    return this.http.patch<SaldoVacaciones>(`${this.contabilidadUrl}/vacacion/anular/${id}`, {});
  }

  // ------------------------------------------------------- cálculo y emisión
  calcularSueldo(data: CalcularBoletaRequest): Observable<CalculoBoleta> {
    return this.http.post<CalculoBoleta>(`${this.boletaUrl}/calcular`, data);
  }

  calcularAguinaldo(data: CalcularAguinaldoRequest): Observable<CalculoBoleta> {
    return this.http.post<CalculoBoleta>(`${this.boletaUrl}/aguinaldo/calcular`, data);
  }

  emitirAguinaldo(data: EmitirAguinaldoRequest): Observable<BoletaPago> {
    return this.http.post<BoletaPago>(`${this.boletaUrl}/aguinaldo`, data);
  }

  calcularFiniquito(data: CalcularFiniquitoRequest): Observable<CalculoBoleta> {
    return this.http.post<CalculoBoleta>(`${this.boletaUrl}/finiquito/calcular`, data);
  }

  emitirFiniquito(data: EmitirFiniquitoRequest): Observable<BoletaPago> {
    return this.http.post<BoletaPago>(`${this.boletaUrl}/finiquito`, data);
  }

  calcularRetroactivo(data: CalcularRetroactivoRequest): Observable<CalculoBoleta> {
    return this.http.post<CalculoBoleta>(`${this.boletaUrl}/retroactivo/calcular`, data);
  }

  emitirRetroactivo(data: EmitirRetroactivoRequest): Observable<BoletaPago> {
    return this.http.post<BoletaPago>(`${this.boletaUrl}/retroactivo`, data);
  }

  /** Horas extra, dominicales u otro ingreso de un periodo ya pagado: boleta
   *  COMPLEMENTARIO con su recibo; en el kardex queda solo de control. */
  /** Vista previa: valores sugeridos por los parámetros de planilla,
   *  descuentos de ley de la persona y líquido. No guarda nada. */
  calcularComplementario(
    data: Pick<EmitirComplementarioRequest, 'idPersona' | 'fechaDesde' | 'fechaHasta' | 'tipoIngreso' | 'cantidad' | 'valorUnitario' | 'monto'>,
  ): Observable<CalculoBoleta> {
    return this.http.post<CalculoBoleta>(`${this.boletaUrl}/complementario/calcular`, data);
  }

  emitirComplementario(data: EmitirComplementarioRequest): Observable<BoletaPago> {
    return this.http.post<BoletaPago>(`${this.boletaUrl}/complementario`, data);
  }

  // ---------------------------------------------------------- planilla mensual
  planilla(gestion: number, mes: number, tipos?: TipoBoletaPago[]): Observable<PlanillaMensual> {
    let params = new HttpParams().set('gestion', gestion).set('mes', mes);
    if (tipos?.length) params = params.set('tipos', tipos.join(','));
    return this.http.get<PlanillaMensual>(`${this.boletaUrl}/planilla`, { params });
  }

  planillaArchivo(
    gestion: number,
    mes: number,
    formato: FormatoReporte,
    tipos?: TipoBoletaPago[],
  ): Observable<Blob> {
    let params = new HttpParams().set('gestion', gestion).set('mes', mes).set('formato', formato);
    if (tipos?.length) params = params.set('tipos', tipos.join(','));
    return this.http.get(`${this.boletaUrl}/planilla/excel`, { params, responseType: 'blob' });
  }

  // ------------------------------------------------- planilla para firmas
  /** Todo el personal activo del mes con su salario establecido (sin `idTipoContrato`: todos). */
  planillaFirmas(gestion: number, mes: number, idTipoContrato?: number | null): Observable<PlanillaFirmas> {
    let params = new HttpParams().set('gestion', gestion).set('mes', mes);
    if (idTipoContrato) params = params.set('idTipoContrato', idTipoContrato);
    return this.http.get<PlanillaFirmas>(`${this.boletaUrl}/planilla-firmas`, { params });
  }

  planillaFirmasArchivo(
    gestion: number,
    mes: number,
    formato: FormatoReporte,
    idTipoContrato?: number | null,
  ): Observable<Blob> {
    let params = new HttpParams().set('gestion', gestion).set('mes', mes).set('formato', formato);
    if (idTipoContrato) params = params.set('idTipoContrato', idTipoContrato);
    return this.http.get(`${this.boletaUrl}/planilla-firmas/excel`, { params, responseType: 'blob' });
  }
}

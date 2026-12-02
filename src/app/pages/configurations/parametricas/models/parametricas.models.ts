export interface Mineral {
  id: number;
  descripcion: string;
  simbolo?: string;
  unidadCotizacion?: string;
  detalleMineral?: string;
  factorConversion?: number;
  calculoRegalia?: string | null;
  tipo?: string;
  /** Estáticas por mineral (no varían por cotización); no todos los
   *  minerales tienen alícuota configurada. */
  alicuotaExterna?: number;
  alicuotaInterna?: number;
  activo?: boolean;
}

/** Un solo POST para crear y actualizar: sin `id` crea, con `id` actualiza */
export interface GuardarMineralRequest {
  id?: number;
  descripcion: string;
  simbolo?: string;
  unidadCotizacion?: string;
  detalleMineral?: string;
  factorConversion?: number;
  tipo?: string;
  alicuotaExterna?: number;
  alicuotaInterna?: number;
}

export interface Codificacion {
  id: string;
  codigo: string;
  nombre: string;
  minerales: Mineral[];
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
}

/** POST /parametricas/codificacion — sin `id` crea, con `id` actualiza.
 *  `minerales` son solo los ids: el backend guarda descripción y símbolo. */
export interface CrearCodificacionRequest {
  codigo: string;
  nombre: string;
  minerales: number[];
}

export interface ActualizarCodificacionRequest {
  id: string;
  codigo: string;
  nombre: string;
  minerales: number[];
}

// ==========================================================
// COTIZACIONES
// ==========================================================

/**
 * Versión resumida del mineral tal como viene anidado en la
 * respuesta de cotización. El backend devuelve el `id` como
 * string en este anidado (aunque en /allMinerales viene number),
 * por eso se tipa como number | string para no romper en runtime.
 */
export interface MineralEnCotizacion {
  id: number | string;
  descripcion: string;
  simbolo?: string;
  unidadCotizacion?: string;
  detalleMineral?: string;
  factorConversion?: number;
  tipo?: string;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
}

export interface Cotizacion {
  id: number;
  idMineral: number;
  cotizacionMineralDolares: number;
  fechaVigenciaInicial: string;
  fechaVigenciaFinal: string;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
  mineral?: MineralEnCotizacion;
}

/** El back asigna fechaVigenciaInicial automáticamente, por eso no va aquí */
export interface CrearCotizacionRequest {
  idMineral: number;
  cotizacionMineralDolares: number;
  fechaVigenciaFinal: string;
  /** Solo cotizaciones pasadas (migración): inicio del rango, "YYYY-MM-DD". */
  fechaVigenciaInicial?: string;
}

/** No se permite cambiar idMineral ni fechaVigenciaInicial.
 *  Todos los campos salvo `id` son opcionales: lo que se omite, no se modifica. */
export interface ActualizarCotizacionRequest {
  id: number;
  cotizacionMineralDolares?: number;
  fechaVigenciaFinal?: string;
}

export interface FiltrosCotizacion {
  page: number;
  limit: number;
  busqueda?: string;
  idMineral?: number;
  /** true = solo la cotización vigente de cada mineral */
  /** Campo por el que se ordena. Por defecto 'id' */
  orderBy?: 'id' | 'mineral' | 'fechaVigenciaInicial' | 'fechaVigenciaFinal';
  /** Por defecto 'DESC' (más nuevos primero) */
  orderDirection?: 'ASC' | 'DESC';
  vigente?: boolean;
  activo?: boolean;
}

export interface CotizacionesPaginadas {
  data: Cotizacion[];
  total: number;
  page: number;
  limit: number;
}

// ==========================================================
// ESCALA DE PRECIO (tabla de precios por tramo de ley, usada para
// valorizar "cargas" en vez de la cotización oficial de mercado)
// ==========================================================

/** Primer día con precios en el sistema (inicio de operación, 01/10/2026):
 *  no se registran cotizaciones ni tablas de escala anteriores. Mismo valor
 *  que FECHA_MINIMA_PRECIOS del back. */
export function fechaMinimaPrecios(): Date {
  return new Date(2026, 9, 1);
}

/** Una tabla de escala de precio registrada (todos los tramos que empiezan
 *  el mismo día). Ver GET escala-precio/tablas/:idMineral. */
export interface TablaEscalaPrecio {
  /** "YYYY-MM-DD" (Bolivia): día desde el que aplica. */
  dia: string;
  fechaVigenciaInicial: string;
  fechaVigenciaFinal: string | null;
  tramos: number;
}

export interface EscalaPrecio {
  id: number;
  idMineral: number;
  ley: number;
  precioPunto: number;
  precioTm: number;
  fechaVigenciaInicial: string;
  fechaVigenciaFinal: string;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  mineral?: MineralEnCotizacion;
}

export interface FilaEscalaPrecioRequest {
  ley: number;
  precioPunto: number;
  precioTm: number;
}

/** Crea de una sola vez todos los tramos de ley de un mineral para un
 *  mismo período de vigencia (ej. la tabla completa de Zinc de agosto). */
export interface CrearEscalaPrecioRequest {
  idMineral: number;
  fechaVigenciaInicial: string;
  fechaVigenciaFinal: string;
  filas: FilaEscalaPrecioRequest[];
}

export interface FilaActualizarEscalaPrecio {
  id: number;
  precioPunto?: number;
  precioTm?: number;
}

/** Corrige uno o varios tramos ya creados (por su id); lo que se omite no se modifica. */
export interface ActualizarEscalaPrecioRequest {
  filas: FilaActualizarEscalaPrecio[];
}

export interface Ingenio {
  id: string;
  nombre: string;
  direccion: string;
  telefono: string;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
}

// ==========================================================
// ACTOR PRODUCTIVO MINERO (antes "Ingenio")
// ==========================================================

export interface TipoActorProductivoMinero {
  id: number | string;
  descripcion: string;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
}

/** Una sección de mina de un actor productivo minero. El `id` es un
 *  correlativo que maneja el frontend (no lo genera la base de datos):
 *  se usa solo para poder editar/quitar filas antes de guardar. */
export interface SeccionMina {
  id: number;
  descripcion: string;
}

export interface ActorProductivoMinero {
  id: string;
  nombre: string;
  direccion: string;
  telefono: string;
  idTipoActorProductivoMinero: number | string;
  tipoActorProductivoMinero?: TipoActorProductivoMinero;
  idMunicipio?: number | null;
  municipio?: Municipio;
  /** Fecha de inicio de operaciones, formato "YYYY-MM-DD" */
  fechaInicioOperaciones?: string | null;
  nim?: string;
  codigo?: string;
  seccionesMina?: SeccionMina[];
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
}

export interface GuardarActorProductivoMineroRequest {
  id?: string;
  nombre: string;
  direccion: string;
  telefono: string;
  idTipoActorProductivoMinero: number | string;
  /** idMunicipio, fechaInicioOperaciones, nim, codigo y seccionesMina son
   *  opcionales: se omiten si no aplican. seccionesMina se reemplaza completo
   *  en cada request. */
  idMunicipio?: number;
  /** Formato "YYYY-MM-DD" */
  fechaInicioOperaciones?: string;
  nim?: string;
  codigo?: string;
  seccionesMina?: SeccionMina[];
}

// ==========================================================
// MUNICIPIO
// ==========================================================

export interface Municipio {
  id: number;
  codigo: string;
  municipio: string;
  provincia: string;
  departamento: string;
  activo?: boolean;
}

export interface FiltrosActorProductivoMinero {
  page: number;
  limit: number;
  /** Solo se busca por nombre */
  busqueda?: string;
  activo?: boolean;
  idTipoActorProductivoMinero?: number | string;
  /** Campo por el que se ordena. Por defecto 'id' */
  orderBy?: 'id' | 'nombre' | 'direccion' | 'telefono' | 'tipoActorProductivoMinero';
  /** Por defecto 'DESC' (más nuevos primero) */
  orderDirection?: 'ASC' | 'DESC';
}

export interface ActoresProductivosMinerosPaginados {
  data: ActorProductivoMinero[];
  total: number;
  page: number;
  limit: number;
}

// ==========================================================
// CLIENTE (compradores del mineral)
// ==========================================================

/** Cómo se le cobra a un cliente comprador.
 *  COMERCIO_INTERNO: cuenta corriente — sus anticipos van pagando los lotes
 *  a medida que se liquidan. EXPORTACION: se cobra lote por lote. */
export type ModalidadVentaCliente = 'COMERCIO_INTERNO' | 'EXPORTACION';

export const MODALIDADES_VENTA_CLIENTE: ReadonlyArray<{
  valor: ModalidadVentaCliente;
  nombre: string;
}> = [
  { valor: 'COMERCIO_INTERNO', nombre: 'Comercio interno' },
  { valor: 'EXPORTACION', nombre: 'Exportación' },
];

/** Tipo de actor "TRADING": al elegirlo en el formulario del cliente se
 *  sugiere la modalidad EXPORTACION (queda editable). */
export const ID_TIPO_ACTOR_TRADING = '6';

export function esClienteExportacion(
  cliente: Pick<Cliente, 'modalidadVenta'>,
): boolean {
  return cliente.modalidadVenta === 'EXPORTACION';
}

export interface Cliente {
  id: string;
  nombre: string;
  modalidadVenta: ModalidadVentaCliente;
  direccion?: string | null;
  telefono?: string | null;
  idMunicipio?: number | null;
  municipio?: Municipio;
  /** Reutiliza el mismo catálogo que ActorProductivoMinero — es solo una
   *  etiqueta, opcional, no lo convierte en proveedor. */
  idTipoActorProductivoMinero?: number | string | null;
  tipoActorProductivoMinero?: TipoActorProductivoMinero;
  nit?: string | null;
  observaciones?: string | null;
  /** Fecha de inicio de operaciones del cliente con la empresa, "YYYY-MM-DD".
   *  Obligatoria en el back (columna NOT NULL); si no se manda, el back la
   *  completa con la fecha actual — pero para migrar el histórico del Excel
   *  hay que mandar la fecha real, por eso el front la exige siempre. */
  fechaInicioOperaciones: string;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
}

/** POST /parametricas/cliente — sin `id` crea, con `id` actualiza. A diferencia
 *  de otras entidades de este módulo, el back NO hace upsert parcial: `nombre`
 *  y `direccion` son siempre obligatorios (incluso al editar) y el resto de
 *  campos se sobreescriben completos con lo que venga en el request (si no
 *  se manda uno, queda vacío) — por eso el diálogo siempre reenvía el
 *  formulario completo, no solo lo que cambió. */
export interface GuardarClienteRequest {
  id?: string;
  nombre: string;
  direccion: string;
  telefono?: string;
  idMunicipio?: number;
  idTipoActorProductivoMinero?: number | string;
  modalidadVenta: ModalidadVentaCliente;
  nit?: string;
  observaciones?: string;
  /** "YYYY-MM-DD". Obligatoria en el front aunque el back la trate como
   *  opcional (default: hoy) — necesaria para migrar el histórico del Excel. */
  fechaInicioOperaciones: string;
}

export interface FiltrosCliente {
  page: number;
  limit: number;
  busqueda?: string;
  activo?: boolean;
  /** Campo por el que se ordena. Por defecto 'id' */
  orderBy?: 'id' | 'nombre';
  /** Por defecto 'DESC' (más nuevos primero) */
  orderDirection?: 'ASC' | 'DESC';
}

export interface ClientesPaginados {
  data: Cliente[];
  total: number;
  page: number;
  limit: number;
  totalPages?: number;
}

export interface Laboratorio {
  id: string;
  nombre: string;
  direccion?: string;
  telefono?: string;
  nit?: string | null;
  activo: boolean;
  fechaRegistro?: string;
  fechaUltimaModificacion?: string;
  usuarioUltimaModificacion?: string;
}

export interface GuardarLaboratorioRequest {
  id?: string | number;
  nombre: string;
  direccion?: string;
  telefono?: string;
  /** NIT (solo dígitos). null = borrar el NIT. */
  nit?: string | null;
}

// ==========================================================
// INVERSIÓN (construcción, vehículo, maquinaria) con kardex propio
// ==========================================================

export type TipoInversion = 'CONSTRUCCION' | 'VEHICULO' | 'MAQUINARIA' | 'OTRO' | 'ALMACEN';
export type EstadoInversion = 'EN_CURSO' | 'CONCLUIDA' | 'VENDIDA';

export const TIPOS_INVERSION: { valor: TipoInversion; nombre: string }[] = [
  { valor: 'CONSTRUCCION', nombre: 'Construcción' },
  { valor: 'VEHICULO', nombre: 'Vehículo' },
  { valor: 'MAQUINARIA', nombre: 'Maquinaria' },
  { valor: 'ALMACEN', nombre: 'Almacén (materiales guardados)' },
  { valor: 'OTRO', nombre: 'Otro' },
];

export const ESTADOS_INVERSION: { valor: EstadoInversion; nombre: string }[] = [
  { valor: 'EN_CURSO', nombre: 'En curso' },
  { valor: 'CONCLUIDA', nombre: 'Concluida' },
  { valor: 'VENDIDA', nombre: 'Vendida' },
];

export interface Inversion {
  id: string;
  nombre: string;
  tipo: TipoInversion;
  descripcion?: string | null;
  /** Placa, N° de chasis o de serie. */
  placaSerie?: string | null;
  /** "YYYY-MM-DD" */
  fechaInicio?: string | null;
  presupuesto?: string | number | null;
  estado: EstadoInversion;
  activo: boolean;
}

export interface GuardarInversionRequest {
  id?: string | number;
  nombre: string;
  tipo: TipoInversion;
  descripcion?: string;
  placaSerie?: string;
  fechaInicio?: string;
  presupuesto?: number;
  estado?: EstadoInversion;
}

// ==========================================================
// ENTIDAD FINANCIERA (banco / entidad + sus cuentas)
// ==========================================================

/** Moneda en todo el sistema (cuentas, caja, recibo, kardex, traspasos):
 *  "BS" o "USD". Desde la migración 067 el back ya no acepta "BOB" (400). */
export type MonedaCuenta = 'BS' | 'USD';

/** Alias histórico: las cuentas bancarias ya usaban "BS"/"USD". */
export type MonedaCuentaBancaria = MonedaCuenta;

export const SIMBOLO_MONEDA: Record<MonedaCuenta, string> = {
  BS: 'Bs',
  USD: '$us',
};

/** Etiqueta de moneda para mostrar al usuario: "Bs" o "$us". */
export function etiquetaMonedaCuenta(moneda: MonedaCuenta): string {
  return SIMBOLO_MONEDA[moneda] ?? moneda;
}

export interface CuentaFinanciera {
  id: number;
  idEntidadFinanciera?: number;
  /** Máx. 40 caracteres; único dentro del banco (409 si se repite). */
  numeroCuenta: string;
  moneda: MonedaCuentaBancaria;
  alias?: string | null;
  /** Saldo de apertura de la cuenta para la libreta de bancos (string tipo "0.00"). */
  saldoInicial?: string | null;
  /** "YYYY-MM-DD" — fecha del saldo inicial; null mientras no se configuró. */
  fechaSaldoInicial?: string | null;
  /** La cuenta usa chequera: los pagos con CHEQUE consumen sus talonarios. */
  manejaCheques?: boolean;
  /** Cuenta contable de la cuenta bancaria (grupo 1101): se preselecciona
   *  como cuenta del medio en cada movimiento de su libreta. */
  idPlanCuentas?: number | null;
  planCuentas?: PlanCuentasResumen | null;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
}

export interface EntidadFinanciera {
  id: number;
  /** Se guarda en MAYÚSCULAS. Único (case-insensitive). */
  nombre: string;
  /** Se guarda en MAYÚSCULAS. */
  sigla: string;
  cuentas: CuentaFinanciera[];
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
}

/** Cuenta tal como va anidada en el request de entidad financiera:
 *  con `id` se modifica, sin `id` se agrega. `activo` no se manda aquí
 *  (para dar de baja una cuenta se usa su endpoint cambiar_estado). */
export interface GuardarCuentaFinancieraRequest {
  id?: number;
  numeroCuenta: string;
  moneda: MonedaCuentaBancaria;
  alias?: string;
  /** Solo se manda cuando se configura/edita el saldo de apertura. */
  saldoInicial?: number;
  /** "YYYY-MM-DD" */
  fechaSaldoInicial?: string;
  manejaCheques?: boolean;
  /** Cuenta contable (grupo 1101); null = sin asignar. */
  idPlanCuentas?: number | null;
}

/** Un solo POST para crear y actualizar: sin `id` crea, con `id` actualiza.
 *  Las cuentas se hacen upsert incremental: las que no vienen no se tocan. */
export interface GuardarEntidadFinancieraRequest {
  id?: number;
  nombre: string;
  sigla: string;
  cuentas?: GuardarCuentaFinancieraRequest[];
}


// Bases de cálculo del aporte: VBV = Valor Bruto de Venta, VNV = Valor Neto de Venta
export type TipoBaseAporte = 'VBV' | 'VNV';

// Detalle de cada aporte
export interface DetalleAporte {
  alicuota: number;
  tipoBaseAporte: TipoBaseAporte;
}

/** Catálogo fijo, codificado en el front (el back no expone servicio para esto) */
export interface TipoEntidadAporte {
  id: number;
  descripcion: string;
}

// Entidad de aporte completa
export interface EntidadAporte {
  id: number;               // En la respuesta es number, no string
  descripcion: string;
  activo: boolean;
  usuarioUltimaModificacion: string | null;
  fechaUltimaModificacion: string | null; // ISO date string o null
  detalleAporte: DetalleAporte[] | null;  // Puede ser null
  idTipoEntidadAporte: number | string;
  tipoEntidadAporte?: TipoEntidadAporte;
}

/** Un solo POST para crear y actualizar: sin `id` crea, con `id` actualiza */
export interface GuardarEntidadAporteRequest {
  id?: number;
  descripcion: string;
  detalleAporte: DetalleAporte[];
  idTipoEntidadAporte: number;
}

// ==========================================================
// TIPO DE CÁLCULO VALORIZACIÓN (Gastos de Tratamiento y Penalidades)
//
// Un solo recurso en el back, particionado por `idTipoCalculo`: 1 = Gastos
// de Tratamiento (maquila, refinación, etc.), 2 = Penalidades (elementos
// traza como As, Sb, Bi...), 3 = Otros (AL, ROLLBACK — mismo mecanismo de
// `calculos` que gastos/penalidades, pero sin `extras` propio). Fijo, no
// cambia.
// ==========================================================

export const ID_TIPO_CALCULO_GASTO_TRATAMIENTO = 1;
export const ID_TIPO_CALCULO_PENALIDAD = 2;
export const ID_TIPO_CALCULO_OTROS = 3;

/** `extras` de un Gasto de Tratamiento (ej. Maquila, Gastos de refinación Ag). */
export interface ExtrasGastoTratamiento {
  /** Cargo base por unidad (ej. 85 USD/TMS de maquila). */
  base: number;
  /** Unidad del cargo, tal como se muestra al liquidador (ej. "USD/TMS", "USD/oz"). */
  unidad: string;
  /** Factor que ajusta el cargo base cuando el valor real difiere del acordado. 0 si no aplica. */
  escalador: number;
}

/** `extras` de una Penalidad (ej. As, Sb, Bi, Sn, Fe, SIO2). */
export interface ExtrasPenalidad {
  /** Incremento de ley al que se aplica `cargo` una vez superado `leyLibre` (ej. 0.001). */
  cada: number;
  /** Cargo monetario por cada `cada` de ley excedida sobre `leyLibre`. */
  cargo: number;
  /** Límite de ley libre de penalidad: por debajo no se cobra nada. */
  leyLibre: number;
  /** Unidad de `leyLibre` (ej. "%", "g/TM"). */
  unidadLey: string;
  /** Unidad de `cargo` (ej. "USD/TMS"). */
  unidadCargo: string;
}

/** `extras` de "Otros" (AL, ROLLBACK): vacío, confirmado por el usuario
 *  2026-08-21 — a diferencia de gastos/penalidades, estos no traen
 *  configuración propia en el catálogo, son solo un id + descripción para
 *  poder guardar su resultado en `calculos`. */
export type ExtrasOtros = Record<string, never>;

export interface TipoCalculoValorizacion<
  TExtras = ExtrasGastoTratamiento | ExtrasPenalidad | ExtrasOtros,
> {
  id: number;
  descripcion: string;
  idTipoCalculo: number;
  extras: TExtras;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
}

/** POST crea, PATCH actualiza — a diferencia del resto de catálogos, este
 *  recurso usa verbos HTTP distintos en vez de "un solo POST"; y el PATCH
 *  pide el body completo (hay que reenviar descripcion e idTipoCalculo). */
export interface GuardarTipoCalculoValorizacionRequest<
  TExtras = ExtrasGastoTratamiento | ExtrasPenalidad,
> {
  id?: number;
  descripcion: string;
  idTipoCalculo: number;
  extras: TExtras;
}

export interface TipoCalculoValorizacionAgrupado {
  gastos: TipoCalculoValorizacion<ExtrasGastoTratamiento>[];
  penalidades: TipoCalculoValorizacion<ExtrasPenalidad>[];
  otros: TipoCalculoValorizacion<ExtrasOtros>[];
}

// ==========================================================
// CATÁLOGOS DEL KARDEX DE ANTICIPOS (contabilidad.movimiento_kardex)
// ==========================================================

/** parametrica.forma_pago */
export interface FormaPago {
  id: number;
  codigo: string;
  nombre: string;
  /** false = movimiento interno (descuento, tranzado): no mueve caja ni banco. */
  afectaFondo?: boolean;
  activo?: boolean;
}

export interface GuardarFormaPagoRequest {
  id?: number;
  /** Solo se toma al crear: el back no lo cambia en una actualización. */
  codigo: string;
  nombre: string;
  afectaFondo: boolean;
}

/** parametrica.lugar_acopio */
export interface LugarAcopio {
  id: number;
  descripcion: string;
  activo: boolean;
}

export interface GuardarLugarAcopioRequest {
  id?: number;
  descripcion: string;
}

/** parametrica.kardex_subcuenta — catálogo extensible (PRINCIPAL, COMPRESORA...). */
export interface KardexSubcuenta {
  id: number;
  nombre: string;
  origen?: 'SEED' | 'USUARIO';
  activo?: boolean;
}

/** Cómo cuenta una subcuenta en la ganancia estimada del dashboard: no todo
 *  lo que sale es gasto ni todo lo que entra es ganancia. */
export type CategoriaPlanCuentas =
  | 'GASTO_OPERATIVO'
  | 'SUELDOS'
  | 'OTRO_INGRESO'
  | 'COMPRA_MINERAL'
  | 'VENTA_MINERAL'
  | 'INVERSION'
  | 'PRESTAMO_ANTICIPO'
  | 'FINANCIERO';

export interface CategoriaPlanCuentasOpcion {
  valor: CategoriaPlanCuentas;
  nombre: string;
  /** Qué hace en la ganancia estimada. */
  efecto: string;
}

export const CATEGORIAS_PLAN_CUENTAS: ReadonlyArray<CategoriaPlanCuentasOpcion> = [
  { valor: 'GASTO_OPERATIVO', nombre: 'Gasto operativo', efecto: 'Resta de la ganancia (lo que sale menos lo que se reintegra)' },
  { valor: 'SUELDOS', nombre: 'Sueldos', efecto: 'Resta de la ganancia' },
  { valor: 'OTRO_INGRESO', nombre: 'Otro ingreso', efecto: 'Suma a la ganancia' },
  { valor: 'COMPRA_MINERAL', nombre: 'Compra de mineral', efecto: 'No cuenta: ya está en lo invertido de cada lote' },
  { valor: 'VENTA_MINERAL', nombre: 'Venta de mineral', efecto: 'No cuenta: ya está en la liquidación de cada lote' },
  { valor: 'INVERSION', nombre: 'Inversión (activos)', efecto: 'No cuenta: terrenos, vehículos, equipos' },
  { valor: 'PRESTAMO_ANTICIPO', nombre: 'Préstamo o anticipo', efecto: 'No cuenta: dinero que debe volver' },
  { valor: 'FINANCIERO', nombre: 'Financiero', efecto: 'No cuenta: caja, bancos, deudas, impuestos por pagar' },
];

export function nombreCategoriaPlanCuentas(categoria: string | null | undefined): string {
  return (
    CATEGORIAS_PLAN_CUENTAS.find((c) => c.valor === categoria)?.nombre ??
    'Sin plan de cuentas'
  );
}

/** R = resumen (agrupa, niveles 1-4, con subcuentas); D = imputable, sin
 *  subcuentas: nivel 5, o nivel 4 cuando la persona la da el kardex (p. ej.
 *  110205 ANTICIPOS PROVEEDORES MINERAL SACOS). */
export type TipoPlanCuentas = 'R' | 'D';
/** D = deudora, H = acreedora. */
export type NaturalezaPlanCuentas = 'D' | 'H';

/** Dígitos que agrega cada nivel al código del padre (1, 11, 1101, 110101, 110101001). */
export const DIGITOS_POR_NIVEL_PLAN_CUENTAS: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3 };
export const NIVEL_MAXIMO_PLAN_CUENTAS = 5;
/** Desde este nivel una cuenta puede ser imputable. */
export const NIVEL_MINIMO_DETALLE_PLAN_CUENTAS = 4;

export const NOMBRES_NIVEL_PLAN_CUENTAS: Record<number, string> = {
  1: 'Clase',
  2: 'Grupo',
  3: 'Subgrupo',
  4: 'Cuenta',
  5: 'Subcuenta',
};

/** Lo mínimo de una cuenta para mostrarla (como llega dentro de un movimiento). */
export interface PlanCuentasResumen {
  id: number;
  codigo: string;
  nombre: string;
}

/** Plan de cuentas contable jerárquico. El catálogo (sin `todos`) trae solo
 *  las imputables (tipo D) activas con su `padre`; la administración trae el
 *  árbol completo. Una cuenta imputable sirve para ingresos y egresos: la
 *  dirección la da el movimiento. */
export interface PlanCuentas extends PlanCuentasResumen {
  nivel: number;
  tipo: TipoPlanCuentas;
  naturaleza: NaturalezaPlanCuentas;
  /** null solo en las clases (nivel 1). */
  idPadre: number | null;
  /** Solo en el catálogo de imputables: la cuenta de nivel 4 a la que pertenece. */
  padre?: PlanCuentasResumen | null;
  idCuentaAitb: number | null;
  /** Solo en cuentas de detalle; null en las de resumen. */
  categoria: CategoriaPlanCuentas | null;
  activo?: boolean;
  usuarioRegistro?: string | null;
  usuarioUltimaModificacion?: string | null;
  fechaRegistro?: string | null;
  fechaUltimaModificacion?: string | null;
}

/** "110204001 Eraldio Francisco Vargas" — cómo se muestra una cuenta en todo el sistema. */
export function textoPlanCuentas(
  cuenta: Pick<PlanCuentasResumen, 'codigo' | 'nombre'> | null | undefined,
): string {
  if (!cuenta) return '';
  return cuenta.codigo ? `${cuenta.codigo} ${cuenta.nombre}` : cuenta.nombre;
}

/** Búsqueda de los campos de plan de cuentas: por código (110204...), por
 *  nombre o por el nombre de su grupo ("anticipos" trae a los proveedores). */
export function filtrarPlanCuentas<T extends PlanCuentas>(
  lista: T[],
  texto: string | null | undefined,
): T[] {
  const buscado = (texto ?? '').trim().toLowerCase();
  if (!buscado) return lista;
  return lista.filter(
    (c) =>
      c.codigo.startsWith(buscado) ||
      c.nombre.toLowerCase().includes(buscado) ||
      !!c.padre?.nombre.toLowerCase().includes(buscado),
  );
}

/** Sin `id` crea una subcuenta de `idPadre`; con `id` actualiza (el padre no cambia). */
export interface GuardarPlanCuentasRequest {
  id?: number;
  idPadre?: number;
  nombre: string;
  naturaleza?: NaturalezaPlanCuentas;
  /** Solo decide en el nivel 4: R = con subcuentas, D = imputable sin subcuentas. */
  tipo?: TipoPlanCuentas;
  categoria?: CategoriaPlanCuentas;
  idCuentaAitb?: number | null;
}

export interface CambioEstadoPlanCuentasResponse {
  cuenta: PlanCuentas;
  /** En una cuenta de resumen el cambio se aplica a toda su rama. */
  cuentasAfectadas: number;
}

// ==========================================================
// CODIFICACIÓN DE LOTE (Comercio interno — promedios)
// ==========================================================

export interface CodificacionLoteParam {
  /** bigint: llega como string. */
  id: string;
  /** Único (sin distinguir mayúsculas); el back lo guarda en MAYÚSCULAS. */
  codigo: string;
  nombre: string;
  /** bigint: llega como string. Arranca en "0"; editar no lo toca. */
  ultimoCorrelativo: string;
  activo: boolean;
  usuarioRegistro?: string | null;
  usuarioUltimaModificacion?: string | null;
  fechaRegistro?: string | null;
  fechaUltimaModificacion?: string | null;
}

export interface GuardarCodificacionLoteRequest {
  id?: string | number;
  codigo: string;
  nombre: string;
}

// ==========================================================
// CAJA (fondo de efectivo — opera en Bs. y $us. a la vez, cada moneda con
// su propio saldo inicial; la usa la Caja de Flujo en Contabilidad).
// ==========================================================

export interface Caja {
  id: number;
  /** Se guarda en MAYÚSCULAS. Único (case-insensitive). */
  nombre: string;
  /** String tipo "0.00": saldo con el que arranca la caja en bolivianos. */
  saldoInicialBs: string;
  /** "YYYY-MM-DD"; null mientras no se aperturó la caja en BS. */
  fechaSaldoInicialBs: string | null;
  saldoInicialUsd: string;
  fechaSaldoInicialUsd: string | null;
  activo?: boolean;
  usuarioUltimaModificacion?: string | null;
  fechaUltimaModificacion?: string | null;
  fechaRegistro?: string;
}

/** Un solo POST para crear y actualizar: sin `id` crea, con `id` actualiza. */
export interface GuardarCajaRequest {
  id?: number;
  nombre: string;
  saldoInicialBs?: number;
  fechaSaldoInicialBs?: string;
  saldoInicialUsd?: number;
  fechaSaldoInicialUsd?: string;
}
// ==========================================================
// TIPO DE CAMBIO OFICIAL (TCO) DEL BCB — parametrica.tipo_cambio_oficial
// ==========================================================

/** Bs por USD con su vigencia "del ... al ..." (fechas 'YYYY-MM-DD'). */
export interface TipoCambioOficial {
  id: number;
  valorBolivianos: number;
  fechaVigenciaInicial: string;
  fechaVigenciaFinal: string;
  fechaCorte: string | null;
  usuarioUltimaModificacion?: string | null;
}

/** El que rige una fecha; alDia=false: falta registrar ese día y es el último anterior. */
export interface TipoCambioOficialVigente extends TipoCambioOficial {
  alDia: boolean;
  dias: number;
}

/** Lo leído de la página del BCB (no se guarda solo). */
export interface TipoCambioBcb {
  valorBolivianos: number;
  fechaVigenciaInicial: string;
  fechaVigenciaFinal: string;
  fechaCorte: string | null;
  fuente: string;
  registrado: boolean;
}

export interface GuardarTipoCambioOficialRequest {
  valorBolivianos: number;
  fechaVigenciaInicial: string;
  fechaVigenciaFinal: string;
  fechaCorte?: string | null;
}

import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
// src/app/pages/contabilidad/fondo-rendir/fondo-rendir-form-dialog/fondo-rendir-form-dialog.component.ts
import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  KardexBuscadorComponent,
  OpcionBuscadorKardex,
} from '../../components/kardex-buscador/kardex-buscador.component';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { montoDosDecimales } from '../../../../shared/utils/numero.util';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  combineLatest,
  forkJoin,
  map,
  Observable,
  startWith,
  Subscription,
} from 'rxjs';
import {
  ActorProductivoMinero,
  PersonaCI,
} from '../../../configurations/models/persona.models';
import {
  PlanCuentas,
  FormaPago,
  MonedaCuentaBancaria,
  etiquetaMonedaCuenta,
} from '../../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { APP_CONFIG } from 'src/app/config';
import { PersonaService } from '../../../configurations/services/persona.service';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { fijarAutorizoBancario, precargarAutorizoUsuario } from '../../../../shared/utils/autorizo.util';
import {
  EditarFondoRendirRequest,
  EntregarFondoRendirRequest,
  FondoRendirCuentas,
} from '../../models/fondo-rendir.models';

/** Sin datos: entregar un fondo nuevo. Con `fondo`: corregir esa entrega
 *  (solo mientras siga PENDIENTE). */
export interface FondoRendirFormDialogData {
  fondo?: FondoRendirCuentas;
}
import { FondoRendirService } from '../../services/fondo-rendir.service';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { PlanCuentasFieldComponent } from '../../components/plan-cuentas-field/plan-cuentas-field.component';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';
import { fechaPropuesta, fechaTrabajoIso } from 'src/app/services/hora-servidor.service';
import { EnteroInputDirective } from 'src/app/shared/directives/entero-input.directive';

/** EXTERNO: no está registrado; solo se escribe su nombre (Entregué fondos a). */
type DestinatarioTipo = 'PERSONA' | 'ACTOR' | 'EXTERNO';

/** Actor de la propia empresa (TINKURIKUNA): no es destinatario de fondos. */
const ID_ACTOR_EMPRESA = '1';

/** N° de comprobante: solo dígitos y . - _ / */type PersonaControlValue = PersonaCI | string | null;

interface CuentaOpcion {
  idCuenta: number;
  numeroCuenta: string;
  moneda: MonedaCuentaBancaria;
  nombreEntidad: string;
  activo: boolean;
  manejaCheques: boolean;
}

@Component({
  selector: 'app-fondo-rendir-form-dialog',
  standalone: true,
  imports: [
    EnteroInputDirective,
    ConceptoAutocompleteComponent,
    FechaInputDirective,
    MontoInputDirective,
    MayusculasDirective,
    PlanCuentasFieldComponent,
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatAutocompleteModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
    KardexBuscadorComponent,
  ],
  templateUrl: './fondo-rendir-form-dialog.component.html',
  styleUrl: './fondo-rendir-form-dialog.component.scss',
})
export class FondoRendirFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<FondoRendirFormDialogComponent>,
  );
  private readonly fondoRendirService = inject(FondoRendirService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly personaService = inject(PersonaService);
  private readonly authService = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly datos = inject<FondoRendirFormDialogData | null>(MAT_DIALOG_DATA, {
    optional: true,
  });

  /** Fondo PENDIENTE que se está corrigiendo (null = entrega nueva). */
  readonly fondoEditado = this.datos?.fondo ?? null;
  get esEdicion(): boolean {
    return !!this.fondoEditado;
  }

  readonly cargandoCatalogos = signal(true);
  readonly guardando = signal(false);

  readonly personas = signal<PersonaCI[]>([]);
  readonly actores = signal<ActorProductivoMinero[]>([]);
  readonly formasPago = signal<FormaPago[]>([]);
  readonly cuentasPlan = signal<PlanCuentas[]>([]);
  readonly cuentas = signal<CuentaOpcion[]>([]);
  readonly personasAutorizadas = signal<PersonaCI[]>([]);

  readonly form = new FormGroup({
    destinatarioTipo: new FormControl<DestinatarioTipo>('PERSONA', {
      nonNullable: true,
    }),
    personaDestinatario: new FormControl<PersonaControlValue>(null),
    idActorDestinatario: new FormControl<string | null>(null),
    /** Sin recibo: el egreso va directo a caja/banco y el respaldo es la
     *  hoja de rendición de cuentas (su N° es el del fondo). */
    emitirRecibo: new FormControl<boolean>(true, { nonNullable: true }),
    /** Rendición POR REEMBOLSO: no se entrega nada al abrirla (monto 0). Traen
     *  sus comprobantes y al final se les paga el total desde "Pagar rendición". */
    porReembolso: new FormControl<boolean>(false, { nonNullable: true }),
    // Migración: con fecha de trabajo, se propone esa.
    fecha: new FormControl<Date | null>(fechaTrabajoIso() ? fechaPropuesta() : null, [Validators.required]),
    /** Migración: N° del recibo físico (vacío = lo asigna el sistema). */
    numeroRecibo: new FormControl<number | null>(null, [Validators.min(1), Validators.pattern(/^[0-9]+$/)]),
    /** N° de la hoja física "RENDICIÓN DE CUENTAS N° X" (opcional). */
    numeroHoja: new FormControl<number | null>(null, [Validators.min(1), Validators.pattern(/^[0-9]+$/)]),
    concepto: new FormControl('', [
      Validators.required,
      Validators.maxLength(255),
    ]),
    monto: new FormControl<string | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.pattern(/^\d+(\.\d+)?$/),
      Validators.min(0.01),
    ]),
    idFormaPago: new FormControl<number | null>(null, [Validators.required]),
    idCuentaBancaria: new FormControl<number | null>(null),
    nroComprobante: new FormControl('', [
      Validators.maxLength(30),
    ]),
    idPlanCuentas: new FormControl<number | null>(null),
    idPersonaAutorizo: new FormControl<string | null>(null, [
      Validators.required,
    ]),
    fechaLimite: new FormControl<Date | null>(null),
    // Entregué fondos a: quien físicamente recibió la plata (texto libre).
    // Se propone el nombre del destinatario.
    nombreFisico: new FormControl<string | null>(null, [
      Validators.required,
      Validators.maxLength(255),
    ]),
  });

  /** Migración: se teclea el N° del recibo físico. */
  readonly numeroReciboManual = APP_CONFIG.migracion.reciboNumeroManual;

  get f() {
    return this.form.controls;
  }

  get destinatarioTipo(): DestinatarioTipo {
    return this.f.destinatarioTipo.value;
  }

  /** Formas de pago que no pasan por banco: se entregan de la caja de flujo. */
  private readonly CODIGOS_SIN_BANCO = new Set(['EFECTIVO']);

  private formaPagoSeleccionada(): FormaPago | undefined {
    const id = this.f.idFormaPago.value;
    return id == null ? undefined : this.formasPago().find((fp) => fp.id === id);
  }

  /** true cuando la forma de pago elegida es bancaria: el fondo sale de la
   *  libreta de esa cuenta (no de la caja) y exige cuenta + comprobante. */
  get requiereCuentaBancaria(): boolean {
    const fp = this.formaPagoSeleccionada();
    return (
      !!fp &&
      fp.afectaFondo !== false &&
      !this.CODIGOS_SIN_BANCO.has((fp.codigo ?? '').toUpperCase())
    );
  }

  /** El fondo se entrega con cheque (siempre es plata que sale). */
  get pagoConCheque(): boolean {
    return (this.formaPagoSeleccionada()?.codigo ?? '').toUpperCase() === 'CHEQUE';
  }

  /** Pagando con cheque solo se ofrecen las cuentas que tienen chequera. */
  get cuentasVisibles(): CuentaOpcion[] {
    return this.pagoConCheque
      ? this.cuentas().filter((c) => c.manejaCheques)
      : this.cuentas();
  }

  private sincronizarCamposBanco(): void {
    // Al pasar a CHEQUE, si la cuenta elegida no tiene chequera se limpia.
    const elegida = this.f.idCuentaBancaria.value;
    if (elegida != null && !this.cuentasVisibles.some((c) => c.idCuenta === elegida)) {
      this.f.idCuentaBancaria.setValue(null, { emitEvent: false });
    }

    const { idCuentaBancaria, nroComprobante } = this.f;
    if (this.requiereCuentaBancaria) {
      // Por nuestras cuentas autoriza siempre la representante legal.
      fijarAutorizoBancario(this.f.idPersonaAutorizo, this.personasAutorizadas(), true);
      idCuentaBancaria.setValidators([Validators.required]);
      nroComprobante.setValidators([
        Validators.required,
        Validators.maxLength(30),
      ]);
    } else {
      idCuentaBancaria.clearValidators();
      nroComprobante.setValidators([
        Validators.maxLength(30),
      ]);
      idCuentaBancaria.setValue(null, { emitEvent: false });
      nroComprobante.setValue('', { emitEvent: false });
    }
    idCuentaBancaria.updateValueAndValidity({ emitEvent: false });
    nroComprobante.updateValueAndValidity({ emitEvent: false });
  }

  readonly personasFiltradas$: Observable<PersonaCI[]> = combineLatest([
    this.form.controls.personaDestinatario.valueChanges.pipe(startWith('')),
    toObservable(this.personas),
  ]).pipe(map(([valor, lista]) => this.filtrarPersonas(valor, lista)));

  /** Buscador único: personas y actores habilitados como destinatarios. */
  readonly opcionesBuscador = computed<OpcionBuscadorKardex<PersonaCI | string>[]>(() => [
    ...this.personas().map((p) => ({
      tipo: 'PERSONA',
      tipoLabel: 'Persona CI',
      clave: `PERSONA:${p.id}`,
      nombre: this.nombreCompleto(p).toUpperCase(),
      detalle: p.numeroDocumento,
      dato: p as PersonaCI | string,
    })),
    ...this.actores().map((a) => ({
      tipo: 'ACTOR',
      tipoLabel: 'Actor productivo',
      clave: `ACTOR:${a.id}`,
      nombre: (a.nombre ?? '').toUpperCase(),
      dato: String(a.id) as PersonaCI | string,
    })),
  ]);

  /** Elegido en el buscador: se marca su tipo (el botón) y se llena su campo. */
  alElegirDelBuscador(o: OpcionBuscadorKardex<PersonaCI | string>): void {
    const tipo = o.tipo as DestinatarioTipo;
    // Cambiar el tipo limpia los campos (valueChanges), por eso va primero.
    if (this.destinatarioTipo !== tipo) this.f.destinatarioTipo.setValue(tipo);
    if (tipo === 'ACTOR') this.f.idActorDestinatario.setValue(o.dato as string);
    else this.f.personaDestinatario.setValue(o.dato as PersonaCI);
  }

  ngOnInit(): void {
    this.f.concepto.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.concepto.setValue(up, { emitEvent: false });
    });

    this.f.destinatarioTipo.valueChanges.subscribe(() => {
      this.f.personaDestinatario.setValue(null, { emitEvent: false });
      this.f.idActorDestinatario.setValue(null, { emitEvent: false });
      this.saldoFavor.set(0);
    });
    // Al elegir el destinatario se propone su nombre como "Entregué fondos a".
    this.f.personaDestinatario.valueChanges.subscribe((p) => {
      if (p && typeof p === 'object' && !(this.f.nombreFisico.value ?? '').trim()) {
        this.f.nombreFisico.setValue(this.nombreCompleto(p).toUpperCase());
      }
    });
    this.f.idActorDestinatario.valueChanges.subscribe((id) => {
      const actor = this.actores().find((a) => String(a.id) === String(id));
      if (actor && !(this.f.nombreFisico.value ?? '').trim()) {
        this.f.nombreFisico.setValue(actor.nombre.toUpperCase());
      }
    });

    // Al elegir el destinatario se consulta si tiene saldo a favor de fondos
    // anteriores: el back lo aplica solo al entregar, acá solo se avisa.
    this.f.personaDestinatario.valueChanges.subscribe((p) =>
      this.consultarSaldoFavor(
        p && typeof p === 'object' ? { idPersona: String(p.id) } : null,
      ),
    );
    this.f.idActorDestinatario.valueChanges.subscribe((id) =>
      this.consultarSaldoFavor(id ? { idActorProductivoMinero: id } : null),
    );

    this.f.idFormaPago.valueChanges.subscribe(() =>
      this.sincronizarCamposBanco(),
    );
    this.f.porReembolso.valueChanges.subscribe((r) => this.aplicarReembolso(r));

    forkJoin({
      personas: this.personaService.listarPersonas({
        page: 1,
        limit: 1000,
        activo: true,
      }),
      actores: this.personaService.getAllActoresMineros(),
      formasPago: this.parametricasService.obtenerFormasPago(),
      cuentasPlan: this.parametricasService.obtenerCuentasPlan(),
      entidades: this.parametricasService.obtenerEntidadesFinancieras(),
      personasAutorizadas: this.personaService.listarPersonasAutorizadas(),
    }).subscribe({
      next: ({
        personas,
        actores,
        formasPago,
        cuentasPlan,
        entidades,
        personasAutorizadas,
      }) => {
        this.personas.set(personas.data ?? []);
        this.actores.set(
          actores.filter((a) => String(a.id) !== ID_ACTOR_EMPRESA),
        );
        this.formasPago.set(formasPago.filter((f) => f.activo !== false));
        this.cuentasPlan.set(cuentasPlan.filter((d) => d.activo !== false));
        const opciones: CuentaOpcion[] = [];
        for (const e of entidades) {
          for (const c of e.cuentas ?? []) {
            opciones.push({
              idCuenta: c.id,
              numeroCuenta: c.numeroCuenta,
              moneda: c.moneda,
              nombreEntidad: e.nombre,
              activo: c.activo !== false,
              manejaCheques: !!c.manejaCheques,
            });
          }
        }
        opciones.sort((a, b) => a.nombreEntidad.localeCompare(b.nombreEntidad));
        this.cuentas.set(opciones.filter((c) => c.activo));
        this.personasAutorizadas.set(
          (personasAutorizadas ?? []).filter(
            (p) => p.autorizado !== false && p.activo !== false,
          ),
        );
        precargarAutorizoUsuario(
          this.form.controls.idPersonaAutorizo,
          this.personasAutorizadas(),
          this.authService.user(),
        );
        this.precargarEdicion();
        this.cargandoCatalogos.set(false);
      },
      error: () => {
        this.cargandoCatalogos.set(false);
        this.snackBar.open('No se pudieron cargar los catálogos', 'Cerrar', {
          duration: 4000,
        });
      },
    });
  }

  /** Edición: carga la entrega tal cual. El medio (recibo, caja o banco) no
   *  se cambia, por eso esos campos quedan fuera del formulario. */
  private precargarEdicion(): void {
    const f = this.fondoEditado;
    if (!f) return;
    const reembolso = Number(f.montoEntregado) === 0;
    this.f.porReembolso.setValue(reembolso);
    this.f.porReembolso.disable({ emitEvent: false });
    this.f.emitirRecibo.setValue(false, { emitEvent: false });
    [this.f.emitirRecibo, this.f.numeroRecibo, this.f.idFormaPago, this.f.idCuentaBancaria, this.f.nroComprobante]
      .forEach((c) => c.disable({ emitEvent: false }));

    if (f.idActorProductivoMinero) {
      this.f.destinatarioTipo.setValue('ACTOR');
      this.f.idActorDestinatario.setValue(String(f.idActorProductivoMinero));
    } else if (f.idPersona) {
      this.f.destinatarioTipo.setValue('PERSONA');
      const persona = this.personas().find((p) => String(p.id) === String(f.idPersona));
      if (persona) this.f.personaDestinatario.setValue(persona);
    } else {
      this.f.destinatarioTipo.setValue('EXTERNO');
    }
    const idAutorizo = f.personaAutorizo?.id ?? f.idPersonaAutorizo;
    this.form.patchValue({
      fecha: this.parseFecha(f.fecha),
      concepto: f.concepto,
      monto: reembolso ? '0' : String(Number(f.montoEntregado)),
      numeroHoja: f.numeroHoja ?? null,
      idPlanCuentas: f.idPlanCuentas ?? null,
      idPersonaAutorizo: idAutorizo != null ? String(idAutorizo) : null,
      fechaLimite: this.parseFecha(f.fechaLimite),
      nombreFisico: f.nombresApellidos ?? null,
    });
    // En la edición no se vuelve a aplicar el saldo a favor: solo al entregar.
    this.consultaSaldoFavor?.unsubscribe();
    this.saldoFavor.set(0);
  }

  private parseFecha(valor?: string | null): Date | null {
    if (!valor) return null;
    const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
    if (!anio || !mes || !dia) return null;
    return new Date(anio, mes - 1, dia);
  }

  // ---------- Destinatario ----------

  /** Lo que la empresa le debe reponer al destinatario elegido por fondos
   *  anteriores rendidos en exceso: entra a este fondo como ya justificado. */
  readonly saldoFavor = signal(0);
  private consultaSaldoFavor?: Subscription;

  private consultarSaldoFavor(
    destinatario: { idPersona?: string; idActorProductivoMinero?: string } | null,
  ): void {
    this.consultaSaldoFavor?.unsubscribe();
    this.saldoFavor.set(0);
    if (!destinatario) return;
    this.consultaSaldoFavor = this.fondoRendirService
      .saldoFavor(destinatario)
      .subscribe({
        next: (r) => this.saldoFavor.set(Number(r.saldoFavor) || 0),
        // Es solo un aviso: si falla, el back igual lo aplica al entregar.
        error: () => this.saldoFavor.set(0),
      });
  }

  /** Lo que le quedará por justificar del monto que se está entregando. */
  get pendienteTrasSaldoFavor(): number {
    const monto = Number(this.f.monto.value) || 0;
    return Math.round((monto - this.saldoFavor()) * 100) / 100;
  }

  nombreCompleto(p: PersonaCI): string {
    return `${p.nombres} ${p.apellidoPaterno} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  displayPersona = (valor: PersonaControlValue): string => {
    if (!valor) return '';
    if (typeof valor === 'string') return valor;
    return `${this.nombreCompleto(valor)} — ${valor.numeroDocumento}`;
  };

  private filtrarPersonas(
    valor: PersonaControlValue,
    lista: PersonaCI[],
  ): PersonaCI[] {
    const texto = (
      typeof valor === 'string' ? valor : valor ? this.nombreCompleto(valor) : ''
    )
      .trim()
      .toLowerCase();
    if (!texto) return lista.slice(0, 50);
    return lista
      .filter(
        (p) =>
          this.nombreCompleto(p).toLowerCase().includes(texto) ||
          (p.numeroDocumento ?? '').toLowerCase().includes(texto),
      )
      .slice(0, 50);
  }

  etiquetaCuenta(c: CuentaOpcion): string {
    return `${c.nombreEntidad} · ${c.numeroCuenta} (${etiquetaMonedaCuenta(c.moneda)})`;
  }

  // ---------- Guardar ----------

  cancelar(): void {
    this.dialogRef.close();
  }

  private resolverDestinatario():
    | { idPersona?: string; idActorProductivoMinero?: string }
    | string {
    // Externo: no está registrado; su nombre va en "Entregué fondos a".
    if (this.destinatarioTipo === 'EXTERNO') {
      return (this.f.nombreFisico.value ?? '').trim()
        ? {}
        : 'Escribe el nombre del externo en "Entregué fondos a"';
    }
    if (this.destinatarioTipo === 'ACTOR') {
      const idActor = this.f.idActorDestinatario.value;
      return idActor
        ? { idActorProductivoMinero: idActor }
        : 'Elige el actor productivo destinatario';
    }
    const p = this.f.personaDestinatario.value;
    return p && typeof p === 'object'
      ? { idPersona: String(p.id) }
      : 'Elige la persona destinataria';
  }

  /** Por reembolso: monto 0, sin recibo ni medio de pago (no sale dinero). */
  private aplicarReembolso(reembolso: boolean): void {
    const controles = [
      this.f.monto,
      this.f.emitirRecibo,
      this.f.numeroRecibo,
      this.f.idFormaPago,
      this.f.idCuentaBancaria,
      this.f.nroComprobante,
    ];
    if (reembolso) {
      this.f.monto.setValue('0', { emitEvent: false });
      this.f.emitirRecibo.setValue(false, { emitEvent: false });
      controles.forEach((c) => c.disable({ emitEvent: false }));
    } else {
      this.f.monto.setValue(null, { emitEvent: false });
      this.f.emitirRecibo.setValue(true, { emitEvent: false });
      controles.forEach((c) => c.enable({ emitEvent: false }));
      this.sincronizarCamposBanco();
    }
  }

  get porReembolso(): boolean {
    return this.f.porReembolso.value;
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    const destinatario = this.resolverDestinatario();
    if (typeof destinatario === 'string') {
      this.snackBar.open(destinatario, 'Cerrar', { duration: 4000 });
      return;
    }

    this.guardando.set(true);
    const v = this.form.getRawValue();

    if (this.fondoEditado) {
      const edicion: EditarFondoRendirRequest = {
        ...destinatario,
        fecha: this.formatFecha(v.fecha!),
        concepto: v.concepto!.trim(),
        monto: v.porReembolso ? 0 : Number(v.monto),
        ...(v.numeroHoja != null && String(v.numeroHoja).trim() !== ''
          ? { numeroHoja: Number(v.numeroHoja) }
          : {}),
        idPersonaAutorizo: v.idPersonaAutorizo!,
        nombresApellidos: (v.nombreFisico ?? '').trim().toUpperCase(),
        ...(v.idPlanCuentas != null ? { idPlanCuentas: v.idPlanCuentas } : {}),
        ...(v.fechaLimite ? { fechaLimite: this.formatFecha(v.fechaLimite) } : {}),
      };
      this.fondoRendirService.editar(this.fondoEditado.id, edicion).subscribe({
        next: (fondo) => {
          this.guardando.set(false);
          this.snackBar.open('Fondo corregido: caja/banco recalculados', 'Cerrar', { duration: 4000 });
          this.dialogRef.close(fondo ?? true);
        },
        error: (err) => {
          this.guardando.set(false);
          this.snackBar.open(err?.error?.message ?? 'No se pudo corregir el fondo', 'Cerrar', {
            duration: 6000,
          });
        },
      });
      return;
    }

    const request: EntregarFondoRendirRequest = {
      ...destinatario,
      fecha: this.formatFecha(v.fecha!),
      concepto: v.concepto!.trim(),
      monto: v.porReembolso ? 0 : Number(v.monto),
      ...(v.numeroHoja != null && String(v.numeroHoja).trim() !== ''
        ? { numeroHoja: Number(v.numeroHoja) }
        : {}),
      idPersonaAutorizo: v.idPersonaAutorizo!,
      nombresApellidos: (v.nombreFisico ?? '').trim().toUpperCase(),
    };
    if (v.porReembolso) {
      // Nada sale al abrirla: ni recibo ni medio de pago.
      request.emitirRecibo = false;
    } else {
    request.idFormaPago = v.idFormaPago!;
    request.emitirRecibo = v.emitirRecibo;
    if (v.emitirRecibo && this.numeroReciboManual && v.numeroRecibo != null && String(v.numeroRecibo).trim() !== '') {
      request.numeroRecibo = Number(v.numeroRecibo);
    }
    // Con cuenta bancaria solo se debita la libreta de esa cuenta; sin ella,
    // sale en efectivo de la caja de flujo. Nunca ambas.
    if (this.requiereCuentaBancaria) {
      request.idCuentaBancaria = v.idCuentaBancaria!;
      request.nroComprobante = (v.nroComprobante ?? '').trim();
    }
    }
    if (v.idPlanCuentas != null) request.idPlanCuentas = v.idPlanCuentas;
    if (v.fechaLimite) request.fechaLimite = this.formatFecha(v.fechaLimite);

    this.fondoRendirService.entregar(request).subscribe({
      next: (fondo) => {
        this.guardando.set(false);
        this.snackBar.open(
          v.porReembolso
            ? `Rendición por reembolso N° ${fondo?.id ?? ''} abierta: carga sus comprobantes y luego Pagar rendición`
            : v.emitirRecibo
            ? 'Fondo entregado'
            : `Fondo entregado sin recibo: Rendición de cuentas N° ${fondo?.id ?? ''}`,
          'Cerrar',
          { duration: 4000 },
        );
        this.dialogRef.close(fondo ?? true);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo entregar el fondo',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  private formatFecha(fecha: Date): string {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  }
}

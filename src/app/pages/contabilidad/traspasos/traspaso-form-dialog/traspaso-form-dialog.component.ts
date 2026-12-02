// src/app/pages/contabilidad/traspasos/traspaso-form-dialog/traspaso-form-dialog.component.ts
import { avisarCamposPendientes } from 'src/app/shared/utils/campos-pendientes.util';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  montoDosDecimales,
  tipoCambioCuatroDecimales,
} from '../../../../shared/utils/numero.util';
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
import { MatSnackBar } from '@angular/material/snack-bar';
import { forkJoin } from 'rxjs';
import {
  PlanCuentas,
  MonedaCuentaBancaria,
  SIMBOLO_MONEDA,
  etiquetaMonedaCuenta,
} from '../../../configurations/parametricas/models/parametricas.models';
import { ParametricasService } from '../../../configurations/services/parametricas.service';
import { PersonaCI } from '../../../configurations/models/persona.models';
import { PersonaService } from '../../../configurations/services/persona.service';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { fijarAutorizoBancario, precargarAutorizoUsuario } from '../../../../shared/utils/autorizo.util';
import {
  GuardarTraspasoRequest,
  PersonaAutorizoEnTraspaso,
  Traspaso,
  TipoTraspaso,
  costoCompraUsd,
} from '../../models/traspaso.models';
import { TraspasoService } from '../../services/traspaso.service';
import { FechaInputDirective } from '../../../../shared/directives/fecha-input.directive';
import { MontoInputDirective } from '../../../../shared/directives/monto-input.directive';
import { MayusculasDirective } from '../../../../shared/directives/mayusculas.directive';
import { PlanCuentasFieldComponent } from '../../components/plan-cuentas-field/plan-cuentas-field.component';
import { ConceptoAutocompleteComponent } from '../../components/concepto-autocomplete/concepto-autocomplete.component';
import { MatAutocompleteModule } from '@angular/material/autocomplete';

export interface TraspasoFormDialogData {
  tipo: TipoTraspaso;
  traspaso?: Traspaso | null;
  /** Nuevo traspaso con datos ya escritos (ej. desde la caja, cuando el
   *  aviso sugiere registrarlo como traspaso). */
  prefill?: {
    fecha?: string | null;
    concepto?: string | null;
    /** En una compra de USD es el monto en dólares: no se precarga. */
    monto?: number | null;
    nroComprobante?: string | null;
  };
}

interface CuentaOpcion {
  idCuenta: number;
  numeroCuenta: string;
  moneda: MonedaCuentaBancaria;
  nombreEntidad: string;
  activo: boolean;
}

@Component({
  selector: 'app-traspaso-form-dialog',
  standalone: true,
  imports: [
    ConceptoAutocompleteComponent,
    MatAutocompleteModule,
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
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatDatepickerModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './traspaso-form-dialog.component.html',
  styleUrl: './traspaso-form-dialog.component.scss',
})
export class TraspasoFormDialogComponent implements OnInit {
  private readonly dialogRef = inject(
    MatDialogRef<TraspasoFormDialogComponent>,
  );
  readonly data = inject<TraspasoFormDialogData>(MAT_DIALOG_DATA);
  private readonly traspasoService = inject(TraspasoService);
  private readonly parametricasService = inject(ParametricasService);
  private readonly personaService = inject(PersonaService);
  private readonly authService = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);

  readonly cargandoCatalogos = signal(true);
  readonly guardando = signal(false);

  readonly cuentas = signal<CuentaOpcion[]>([]);
  readonly cuentasPlan = signal<PlanCuentas[]>([]);
  /** Personas autorizadas + (en edición) el autorizador guardado en el
   *  traspaso aunque ya no figure como autorizado: el back conserva sus
   *  datos si se reenvía el mismo id. */
  readonly personasAutorizadas = signal<PersonaAutorizoEnTraspaso[]>([]);
  /** Lista tal como llega del back (trae la marca de representante legal). */
  private autorizadasCatalogo: PersonaCI[] = [];

  get esEdicion(): boolean {
    return !!this.data.traspaso;
  }

  /** Compra de dólares: sale en Bs de la caja o de una cuenta en Bs y entra a
   *  la caja en $us. */
  get esCompra(): boolean {
    return this.data.tipo === 'COMPRA_USD';
  }

  /** De una cuenta bancaria a otra: solo mueve las dos libretas. */
  get esEntreBancos(): boolean {
    return this.data.tipo === 'ENTRE_BANCOS';
  }

  /** Cuentas que pueden recibir: misma moneda que la que entrega y distinta. */
  cuentasDestino(): CuentaOpcion[] {
    const id = this.f.idCuentaBancaria.value;
    const origen = this.cuentas().find((c) => c.idCuenta === id);
    return this.cuentas().filter(
      (c) => c.idCuenta !== id && (!origen || c.moneda === origen.moneda),
    );
  }

  /** Compra pagada con la caja (sin cuenta bancaria). */
  get compraDesdeCaja(): boolean {
    return this.esCompra && this.f.origenCompra.value === 'CAJA';
  }

  /** En una compra solo se ofrecen las cuentas en Bs (con ellas se paga). */
  cuentasVisibles(): CuentaOpcion[] {
    return this.esCompra ? this.cuentas().filter((c) => c.moneda === 'BS') : this.cuentas();
  }

  get titulo(): string {
    // "Nueva compra" pero "Nuevo depósito / retiro".
    if (this.esCompra) return `${this.esEdicion ? 'Editar' : 'Nueva'} compra de dólares — Bs → Caja $us`;
    if (this.esEntreBancos) return `${this.esEdicion ? 'Editar' : 'Nuevo'} traspaso entre bancos — Banco → Banco`;
    const accion = this.esEdicion ? 'Editar' : 'Nuevo';
    return this.data.tipo === 'DEPOSITO'
      ? `${accion} depósito — Caja → Banco`
      : `${accion} retiro — Banco → Caja`;
  }

  readonly form = new FormGroup({
    fecha: new FormControl<Date | null>(null, [Validators.required]),
    idCuentaBancaria: new FormControl<number | null>(null, [
      Validators.required,
    ]),
    // Entre bancos: la cuenta que recibe (obligatoria solo en ese tipo).
    idCuentaBancariaDestino: new FormControl<number | null>(null),
    // Compra de dólares: se paga con la caja (Bs) o con una cuenta en Bs.
    origenCompra: new FormControl<'CAJA' | 'CUENTA'>('CAJA', { nonNullable: true }),
    nroComprobante: new FormControl('', [Validators.maxLength(30)]),
    idPlanCuentas: new FormControl<number | null>(null),
    concepto: new FormControl('', [
      Validators.required,
      Validators.maxLength(255),
    ]),
    monto: new FormControl<number | string | null>(null, [
      Validators.required,
      montoDosDecimales,
      Validators.min(0.01),
    ]),
    // Bs por 1 USD; validadores dinámicos (obligatorio solo si la cuenta
    // elegida es en USD).
    tipoCambio: new FormControl<number | string | null>(null),
    // Quién autorizó el traspaso: obligatoria, del catálogo de autorizadas.
    idPersonaAutorizo: new FormControl<string | null>(null, [
      Validators.required,
    ]),
  });

  get f() {
    return this.form.controls;
  }

  ngOnInit(): void {
    this.f.concepto.valueChanges.subscribe((v) => {
      if (typeof v !== 'string') return;
      const up = v.toUpperCase();
      if (up !== v) this.f.concepto.setValue(up, { emitEvent: false });
    });
    // La moneda del traspaso es la de la cuenta: al cambiarla aparece o se
    // limpia el tipo de cambio.
    this.f.idCuentaBancaria.valueChanges.subscribe(() => {
      this.sincronizarTipoCambio();
      // Si la que recibe ya no es válida (misma cuenta u otra moneda), se limpia.
      const destino = this.f.idCuentaBancariaDestino.value;
      if (destino != null && !this.cuentasDestino().some((c) => c.idCuenta === destino)) {
        this.f.idCuentaBancariaDestino.setValue(null);
      }
    });
    if (this.esEntreBancos) {
      this.f.idCuentaBancariaDestino.setValidators([Validators.required]);
    }
    this.f.origenCompra.valueChanges.subscribe(() => this.sincronizarOrigenCompra());
    this.sincronizarOrigenCompra();

    forkJoin({
      entidades: this.parametricasService.obtenerEntidadesFinancieras(),
      cuentasPlan: this.parametricasService.obtenerCuentasPlan(),
      personasAutorizadas: this.personaService.listarPersonasAutorizadas(),
    }).subscribe({
      next: ({ entidades, cuentasPlan, personasAutorizadas }) => {
        this.cuentasPlan.set(cuentasPlan.filter((d) => d.activo !== false));
        this.personasAutorizadas.set(
          this.opcionesAutorizo(personasAutorizadas ?? []),
        );
        this.autorizadasCatalogo = personasAutorizadas ?? [];
        const opciones: CuentaOpcion[] = [];
        for (const e of entidades) {
          for (const c of e.cuentas ?? []) {
            opciones.push({
              idCuenta: c.id,
              numeroCuenta: c.numeroCuenta,
              moneda: c.moneda,
              nombreEntidad: e.nombre,
              activo: c.activo !== false,
            });
          }
        }
        opciones.sort((a, b) => a.nombreEntidad.localeCompare(b.nombreEntidad));
        this.cuentas.set(opciones.filter((c) => c.activo));
        this.cargandoCatalogos.set(false);
        this.precargarSiEdicion();
        if (!this.data.traspaso) {
          precargarAutorizoUsuario(
            this.f.idPersonaAutorizo,
            personasAutorizadas ?? [],
            this.authService.user(),
          );
          this.fijarAutorizo();
        }
      },
      error: () => {
        this.cargandoCatalogos.set(false);
        this.snackBar.open('No se pudieron cargar los catálogos', 'Cerrar', {
          duration: 4000,
        });
        this.precargarSiEdicion();
      },
    });
  }

  private precargarSiEdicion(): void {
    const t = this.data.traspaso;
    if (!t) {
      const p = this.data.prefill;
      if (p) {
        this.form.patchValue({
          ...(p.fecha ? { fecha: this.parseFecha(p.fecha) } : {}),
          ...(p.concepto ? { concepto: p.concepto } : {}),
          ...(p.nroComprobante ? { nroComprobante: p.nroComprobante } : {}),
          ...(p.monto && !this.esCompra ? { monto: p.monto } : {}),
        });
      }
      return;
    }
    this.form.patchValue({
      origenCompra: t.idCuentaBancaria ? 'CUENTA' : 'CAJA',
      fecha: this.parseFecha(t.fecha),
      idCuentaBancaria: t.idCuentaBancaria,
      idCuentaBancariaDestino: t.idCuentaBancariaDestino ?? null,
      nroComprobante: t.nroComprobante ?? '',
      idPlanCuentas: t.idPlanCuentas ?? null,
      concepto: t.concepto,
      monto: Number(t.monto),
      // Traspasos en USD anteriores a la 084 vienen sin T.C.: hay que cargarlo.
      tipoCambio: t.tipoCambio != null ? Number(t.tipoCambio) : null,
      // Traspasos anteriores a la 069 vienen sin autorizador: hay que elegirlo.
      idPersonaAutorizo: t.personaAutorizo?.id
        ? String(t.personaAutorizo.id)
        : null,
    });
    // Cuenta bancaria (y en una compra, con qué se pagó): no se cambia en un update.
    this.form.controls.idCuentaBancaria.disable();
    this.form.controls.idCuentaBancariaDestino.disable();
    this.form.controls.origenCompra.disable({ emitEvent: false });
    this.sincronizarOrigenCompra();
    this.sincronizarTipoCambio();
  }

  // ---------- Moneda y tipo de cambio ----------

  /** Moneda de la cuenta elegida; en edición, si la cuenta ya no está en el
   *  catálogo (inactiva), vale la guardada en el traspaso. */
  get moneda(): MonedaCuentaBancaria | null {
    // En una compra el monto son los dólares que entran a la caja.
    if (this.esCompra) return 'USD';
    const id = this.f.idCuentaBancaria.value;
    const cuenta = this.cuentas().find((c) => c.idCuenta === id);
    return cuenta?.moneda ?? (id != null ? this.data.traspaso?.moneda : null) ?? null;
  }

  get esUsd(): boolean {
    return this.moneda === 'USD';
  }

  /** "Bs" o "$us" cuando ya hay cuenta elegida, para la etiqueta del monto. */
  get simbolo(): string {
    return this.moneda ? SIMBOLO_MONEDA[this.moneda] : '';
  }

  private sincronizarTipoCambio(): void {
    const tc = this.f.tipoCambio;
    if (this.esUsd) {
      tc.setValidators([
        Validators.required,
        tipoCambioCuatroDecimales,
        Validators.min(0.0001),
      ]);
    } else {
      tc.clearValidators();
      tc.setValue(null, { emitEvent: false });
    }
    tc.updateValueAndValidity({ emitEvent: false });
  }

  tipoCambio(): number {
    const v = Number(this.f.tipoCambio.value);
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  /** Cuenta obligatoria salvo en una compra pagada con la caja. */
  /** Todo traspaso toca una de nuestras cuentas (salvo la compra de dólares
   *  con la caja): autoriza la representante legal. */
  private fijarAutorizo(): void {
    fijarAutorizoBancario(this.f.idPersonaAutorizo, this.autorizadasCatalogo, !this.compraDesdeCaja);
  }

  private sincronizarOrigenCompra(): void {
    this.fijarAutorizo();
    const cuenta = this.f.idCuentaBancaria;
    if (this.compraDesdeCaja) {
      cuenta.clearValidators();
      if (!this.esEdicion) cuenta.setValue(null, { emitEvent: false });
    } else {
      cuenta.setValidators([Validators.required]);
    }
    cuenta.updateValueAndValidity({ emitEvent: false });
  }

  /** Lo que cuesta en Bs la compra de dólares ($us × T.C.). */
  costoBs(): number {
    return costoCompraUsd(Number(this.f.monto.value), this.tipoCambio());
  }

  /** Referencial: lo que representa el traspaso en Bs (monto × T.C.). */
  equivalenteBs(): number {
    const monto = Number(this.f.monto.value);
    if (!Number.isFinite(monto) || monto <= 0) return 0;
    return Math.round(monto * this.tipoCambio() * 100) / 100;
  }

  /** Autorizadas activas; en edición se suma el autorizador guardado si ya
   *  no está en la lista, para que el select lo muestre. */
  private opcionesAutorizo(lista: PersonaCI[]): PersonaAutorizoEnTraspaso[] {
    const opciones: PersonaAutorizoEnTraspaso[] = lista
      .filter((p) => p.autorizado !== false && p.activo !== false)
      .map((p) => ({
        id: String(p.id),
        nombres: p.nombres,
        apellidoPaterno: p.apellidoPaterno,
        apellidoMaterno: p.apellidoMaterno,
      }));
    const guardada = this.data.traspaso?.personaAutorizo;
    if (guardada && !opciones.some((p) => p.id === String(guardada.id))) {
      opciones.unshift({ ...guardada, id: String(guardada.id) });
    }
    return opciones;
  }

  nombreAutorizo(p: PersonaAutorizoEnTraspaso): string {
    return `${p.nombres} ${p.apellidoPaterno ?? ''} ${p.apellidoMaterno ?? ''}`
      .trim()
      .replace(/\s+/g, ' ');
  }

  etiquetaCuenta(c: CuentaOpcion): string {
    return `${c.nombreEntidad} · ${c.numeroCuenta} (${etiquetaMonedaCuenta(c.moneda)})`;
  }

  /** Todas las cuentas imputables (p. ej. la del banco o la de caja): la
   *  dirección la da el tipo de traspaso. */
  get cuentasPlanFiltrados(): PlanCuentas[] {
    return this.cuentasPlan();
  }

  // ---------- Guardar ----------

  cancelar(): void {
    this.dialogRef.close();
  }

  guardar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      avisarCamposPendientes(this.snackBar);
      return;
    }
    this.guardando.set(true);
    const v = this.form.getRawValue();

    const request: GuardarTraspasoRequest = {
      ...(this.data.traspaso ? { id: this.data.traspaso.id } : {}),
      fecha: this.formatFecha(v.fecha!),
      ...(this.compraDesdeCaja ? {} : { idCuentaBancaria: v.idCuentaBancaria! }),
      ...(this.esEntreBancos ? { idCuentaBancariaDestino: v.idCuentaBancariaDestino! } : {}),
      tipo: this.data.tipo,
      concepto: v.concepto!.trim(),
      monto: Number(v.monto),
      idPersonaAutorizo: v.idPersonaAutorizo!,
    };
    if (this.esUsd) request.tipoCambio = Number(v.tipoCambio);

    const nroComprobante = (v.nroComprobante ?? '').trim();
    if (nroComprobante) request.nroComprobante = nroComprobante;
    if (v.idPlanCuentas != null) request.idPlanCuentas = v.idPlanCuentas;

    this.traspasoService.guardar(request).subscribe({
      next: (traspaso) => {
        this.guardando.set(false);
        this.snackBar.open(
          this.esEdicion ? 'Traspaso actualizado' : 'Traspaso registrado',
          'Cerrar',
          { duration: 3000 },
        );
        this.dialogRef.close(traspaso ?? true);
      },
      error: (err) => {
        this.guardando.set(false);
        this.snackBar.open(
          err?.error?.message ?? 'No se pudo guardar el traspaso',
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

  private parseFecha(valor?: string | null): Date | null {
    if (!valor) return null;
    const [anio, mes, dia] = valor.slice(0, 10).split('-').map(Number);
    if (!anio || !mes || !dia) return null;
    return new Date(anio, mes - 1, dia);
  }
}

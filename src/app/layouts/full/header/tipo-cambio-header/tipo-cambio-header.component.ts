import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TipoCambioOficialDialogComponent } from 'src/app/pages/configurations/parametricas/tipo-cambio-oficial/tipo-cambio-oficial-dialog.component';
import { TipoCambioEstadoService } from 'src/app/services/tipo-cambio-estado.service';

/**
 * Tipo de cambio oficial (TCO) del BCB vigente hoy, en la barra superior,
 * para todos los roles. Si falta registrar el de hoy se pone en rojo
 * ("Actualiza el tipo de cambio") y avisa una vez por sesión. Clic: abre el
 * registro (cualquier rol puede actualizarlo, incluso traerlo del BCB).
 */
@Component({
  selector: 'app-tipo-cambio-header',
  imports: [MatTooltipModule],
  templateUrl: './tipo-cambio-header.component.html',
  styleUrl: './tipo-cambio-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TipoCambioHeaderComponent implements OnInit {
  private readonly estado = inject(TipoCambioEstadoService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private avisado = false;

  readonly vigente = this.estado.vigente;
  readonly cargado = this.estado.cargado;
  readonly desactualizado = this.estado.desactualizado;

  readonly valor = computed(() => {
    const v = this.vigente();
    return v
      ? Number(v.valorBolivianos).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
      : '';
  });

  readonly ayuda = computed(() => {
    const v = this.vigente();
    if (!v) return 'No hay tipos de cambio oficiales registrados. Clic para registrarlo.';
    const rige = this.vigencia(v.fechaVigenciaInicial, v.fechaVigenciaFinal);
    return v.alDia
      ? `Tipo de cambio oficial del BCB vigente hoy: Bs ${this.valor()} por USD (rige ${rige}). Clic para ver o actualizar.`
      : `Falta registrar el tipo de cambio de hoy. El último (Bs ${this.valor()}) rigió ${rige}. Clic para actualizarlo.`;
  });

  constructor() {
    // Una vez por sesión, si está desactualizado, aviso en rojo con acción.
    effect(() => {
      if (!this.desactualizado() || this.avisado) return;
      this.avisado = true;
      this.snackBar
        .open('Actualiza el tipo de cambio oficial del BCB: falta el de hoy.', 'Actualizar', {
          duration: 12000,
          verticalPosition: 'bottom',
          horizontalPosition: 'center',
          panelClass: 'tc-snack-alerta',
        })
        .onAction()
        .subscribe(() => this.abrir());
    });
  }

  ngOnInit(): void {
    this.estado.iniciar();
  }

  abrir(): void {
    this.dialog
      .open(TipoCambioOficialDialogComponent, { width: '1000px', maxWidth: '95vw', autoFocus: false })
      .afterClosed()
      .subscribe(() => this.estado.refrescar());
  }

  private vigencia(desde: string, hasta: string): string {
    const f = (iso: string) => iso.split('-').reverse().join('/');
    return desde === hasta ? `el ${f(desde)}` : `del ${f(desde)} al ${f(hasta)}`;
  }
}

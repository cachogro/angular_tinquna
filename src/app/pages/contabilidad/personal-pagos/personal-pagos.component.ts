// src/app/pages/contabilidad/personal-pagos/personal-pagos.component.ts
// Préstamos y Boletas (/contabilidad/personal-pagos): boletas de pago y
// préstamos al personal y memorándums en una sola pantalla con pestañas
// (?tab=boletas|prestamos|memorandums).
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatTabsModule } from '@angular/material/tabs';
import { tienePermiso } from 'src/app/core/auth/permiso-signal';
import { PERMISO } from 'src/app/core/auth/models/permisos';
import { BoletaListComponent } from '../boletas-pago/boleta-list.component';
import { PrestamoListComponent } from '../prestamos/prestamo-list.component';
import { MemorandumListComponent } from '../memorandums/memorandum-list.component';

export type PestanaPersonalPagos = 'boletas' | 'prestamos' | 'memorandums';

interface Pestana {
  clave: PestanaPersonalPagos;
  label: string;
}

@Component({
  selector: 'app-personal-pagos',
  standalone: true,
  imports: [MatCardModule, MatTabsModule, BoletaListComponent, PrestamoListComponent, MemorandumListComponent],
  templateUrl: './personal-pagos.component.html',
  styleUrl: './personal-pagos.component.scss',
})
export class PersonalPagosComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly puedeBoletas = tienePermiso(PERMISO.BOLETAS_PAGO);
  private readonly puedePrestamos = tienePermiso(PERMISO.PRESTAMOS);

  /** Solo las pestañas que el usuario tiene permitidas. */
  readonly pestanas = computed<Pestana[]>(() => [
    ...(this.puedeBoletas() ? [{ clave: 'boletas' as const, label: 'Boletas de pago' }] : []),
    ...(this.puedePrestamos() ? [{ clave: 'prestamos' as const, label: 'Préstamos al personal' }] : []),
    // Memorándums: mismo permiso que las boletas (las sanciones se descuentan ahí).
    ...(this.puedeBoletas() ? [{ clave: 'memorandums' as const, label: 'Memorándums' }] : []),
  ]);

  private readonly tab = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('tab'))), {
    initialValue: this.route.snapshot.queryParamMap.get('tab'),
  });

  readonly pestanaIndex = computed(() => Math.max(0, this.pestanas().findIndex((p) => p.clave === this.tab())));

  onPestanaChange(index: number): void {
    const clave = this.pestanas()[index]?.clave;
    if (!clave) return;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: clave },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

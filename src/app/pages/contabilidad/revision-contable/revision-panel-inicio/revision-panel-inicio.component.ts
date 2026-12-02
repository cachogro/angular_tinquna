import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { ItemRevision } from '../../models/revision-contable.models';
import { RevisionContableService } from '../../services/revision-contable.service';
import { abrirDetalleRevision } from '../revision-dialogos.util';
import { cuandoRegistro, iconoRevision, irAlOrigen, textoMontos } from '../revision-contable.util';

/**
 * "Movimientos por revisar" en el panel principal. Solo para revisores
 * (contadores): clic en una operación lleva a su documento de origen; lo
 * pendiente sigue aquí hasta marcarlo como revisado o corregir su cuenta.
 */
@Component({
  selector: 'app-revision-panel-inicio',
  imports: [MaterialModule, RouterLink],
  templateUrl: './revision-panel-inicio.component.html',
  styleUrl: './revision-panel-inicio.component.scss',
})
export class RevisionPanelInicioComponent implements OnInit {
  readonly service = inject(RevisionContableService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly resumen = this.service.resumen;
  readonly visible = computed(() => !!this.resumen()?.esRevisor);
  readonly marcando = signal<string | null>(null);

  readonly titulo = computed(() => {
    const n = this.resumen()?.total ?? 0;
    return n === 1 ? 'Hay 1 movimiento por revisar' : `Hay ${n} movimientos por revisar`;
  });

  ngOnInit(): void {
    // Al volver al inicio se ve lo que sigue pendiente, sin esperar al minuto.
    this.service.refrescar();
  }

  abrir(item: ItemRevision): void {
    if (irAlOrigen(this.router, item)) return;
    abrirDetalleRevision(this.dialog, item).subscribe();
  }

  revisar(item: ItemRevision): void {
    abrirDetalleRevision(this.dialog, item).subscribe();
  }

  marcar(item: ItemRevision, evento: Event): void {
    evento.stopPropagation();
    this.marcando.set(item.clave);
    this.service.marcarRevisado([item]).subscribe({
      next: () => {
        this.marcando.set(null);
        this.snackBar.open('Listo: quedó revisado.', 'Cerrar', { duration: 2000 });
      },
      error: (err) => {
        this.marcando.set(null);
        this.service.refrescar();
        if (err?.status !== 400) {
          this.snackBar.open(err?.error?.message ?? 'No se pudo marcar.', 'Cerrar', { duration: 4000 });
        }
      },
    });
  }

  icono = iconoRevision;
  montos = (i: ItemRevision) => textoMontos(i.montos);
  cuando = (i: ItemRevision) => cuandoRegistro(i.fechaRegistro);
}

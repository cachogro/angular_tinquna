// src/app/pages/contabilidad/memorandums/memorandum-list.component.ts
// Bandeja de memorándums de llamada de atención al personal interno
// (pestaña "Memorándums" de Préstamos y Boletas).
import { AnulacionPipe } from 'src/app/shared/pipes/anulacion.pipe';
import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PersonaCI } from '../../configurations/models/persona.models';
import { PersonaService } from '../../configurations/services/persona.service';
import { EstadoMemorandum, MemorandumResumen } from '../models/memorandum.models';
import { MemorandumService } from '../services/memorandum.service';
import { cargarPersonalInterno, fechaFmt, nombrePersona, num } from '../components/personal-interno.util';
import {
  MemorandumFormDialogComponent,
  MemorandumFormDialogData,
} from './memorandum-form-dialog/memorandum-form-dialog.component';
import { MemorandumAnularDialogComponent } from './memorandum-anular-dialog.component';
import { abrirPdfMemorandum } from './memorandum-pdf.util';
import { ahoraServidor } from 'src/app/services/hora-servidor.service';

@Component({
  selector: 'app-memorandum-list',
  standalone: true,
  imports: [
    AnulacionPipe,
    CommonModule,
    FormsModule,
    MatCardModule,
    MatFormFieldModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatTableModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatDialogModule,
  ],
  templateUrl: './memorandum-list.component.html',
  styleUrl: './memorandum-list.component.scss',
})
export class MemorandumListComponent implements OnInit {
  /** true cuando se muestra como pestaña dentro de Préstamos y Boletas. */
  readonly embebido = input(false);

  private readonly memorandumService = inject(MemorandumService);
  private readonly personaService = inject(PersonaService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly columnas = ['idRegistro', 'fecha', 'cite', 'persona', 'llamada', 'motivo', 'sancion', 'importe', 'estado', 'acciones'];

  readonly cargando = signal(true);
  readonly registros = signal<MemorandumResumen[]>([]);
  readonly total = signal(0);
  readonly personal = signal<PersonaCI[]>([]);
  readonly personaFiltro = signal<string | null>(null);
  readonly gestionFiltro = signal<number | null>(ahoraServidor().getFullYear());
  readonly estadoFiltro = signal<EstadoMemorandum | null>(null);
  readonly descargandoPdf = signal<string | null>(null);
  readonly gestiones = (() => {
    const actual = ahoraServidor().getFullYear();
    return [actual, actual - 1, actual - 2];
  })();
  pageIndex = 0;
  pageSize = 10;

  nombre = nombrePersona;
  fechaFmt = fechaFmt;
  num = num;

  /** 'TINKURIQUNA/RRHH/MEMO/026/2026' → 'MEMO/026/2026' (el completo va en el PDF). */
  citeCorto(cite: string | null | undefined): string {
    return (cite ?? '').split('/').slice(-3).join('/') || '—';
  }

  /** Primeros 16 caracteres del motivo; el texto completo sale en el PDF. */
  motivoCorto(motivo: string | null | undefined): string {
    const texto = (motivo ?? '').trim();
    if (!texto) return '—';
    return texto.length > 16 ? `${texto.slice(0, 16).trimEnd()}...` : texto;
  }

  ngOnInit(): void {
    cargarPersonalInterno(this.personaService).subscribe({
      next: (lista) => this.personal.set(lista),
      error: () => this.personal.set([]),
    });
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.memorandumService
      .listar({
        page: this.pageIndex + 1,
        limit: this.pageSize,
        idPersona: this.personaFiltro() ?? undefined,
        gestion: this.gestionFiltro() ?? undefined,
        estado: this.estadoFiltro() ?? undefined,
      })
      .subscribe({
        next: (res) => {
          this.registros.set(res.data);
          this.total.set(res.total);
          this.cargando.set(false);
        },
        error: (err) => {
          this.cargando.set(false);
          this.registros.set([]);
          this.total.set(0);
          this.snackBar.open(err?.error?.message ?? 'No se pudo cargar los memorándums', 'Cerrar', {
            duration: 4000,
          });
        },
      });
  }

  private reiniciar(): void {
    this.pageIndex = 0;
    this.cargar();
  }

  onPersona(id: string | null): void {
    this.personaFiltro.set(id);
    this.reiniciar();
  }

  onGestion(g: number | null): void {
    this.gestionFiltro.set(g);
    this.reiniciar();
  }

  onEstado(e: EstadoMemorandum | null): void {
    this.estadoFiltro.set(e);
    this.reiniciar();
  }

  limpiar(): void {
    this.personaFiltro.set(null);
    this.gestionFiltro.set(null);
    this.estadoFiltro.set(null);
    this.reiniciar();
  }

  onPage(e: PageEvent): void {
    this.pageIndex = e.pageIndex;
    this.pageSize = e.pageSize;
    this.cargar();
  }

  nuevo(): void {
    const data: MemorandumFormDialogData = { idPersona: this.personaFiltro() };
    this.dialog
      .open(MemorandumFormDialogComponent, { data, width: '760px', maxWidth: '95vw', autoFocus: false })
      .afterClosed()
      .subscribe((r) => {
        if (r) this.reiniciar();
      });
  }

  verPdf(m: MemorandumResumen): void {
    if (this.descargandoPdf()) return;
    this.descargandoPdf.set(m.id);
    abrirPdfMemorandum(this.memorandumService, this.snackBar, m.id, () => this.descargandoPdf.set(null));
  }

  anular(m: MemorandumResumen): void {
    this.dialog
      .open(MemorandumAnularDialogComponent, { data: m, width: '520px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((r) => {
        if (r) this.cargar();
      });
  }
}

import { Component, signal, viewChild } from '@angular/core';
import { FormControl } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatTabsModule } from '@angular/material/tabs';
import { ActoresProductivosComponent } from '../actores-productivos/actores-productivos.component';
import { ClientesCompradoresComponent } from '../clientes-compradores/clientes-compradores.component';
import { GestionClientesComponent } from '../gestion-clientes/gestion-clientes.component';
import { LaboratoriosKardexComponent } from '../laboratorios-kardex/laboratorios-kardex.component';
import { InversionesKardexComponent } from '../inversiones-kardex/inversiones-kardex.component';
import { PersonalInternoComponent } from '../personal-interno/personal-interno.component';
import { pestanaTipoKardex } from 'src/app/pages/contabilidad/kardex/kardex-tipos';
import { TipoKardex } from 'src/app/pages/contabilidad/models/kardex.models';
import {
  IrAPestana,
  TodosActoresClientesComponent,
} from './todos-actores-clientes/todos-actores-clientes.component';

/** Orden de las pestañas después de "Todos" (mismo que la bandeja de Kardex). */
const ORDEN_PESTANAS: TipoKardex[] = [
  'ACTOR',
  'ASOCIADO',
  'CLIENTE',
  'LABORATORIO',
  'INVERSION',
  'PERSONAL',
];

/**
 * Contenedor que junta en un solo lugar los Actores Productivos Mineros (antes
 * dentro de Paramétricas), las Personas/Clientes vinculadas a ellos, el
 * personal exclusivo de la propia empresa (TINKURIKUNA) y los Clientes
 * (compradores del mineral), los Laboratorios y las Inversiones de la
 * empresa (construcciones, vehículos, maquinaria). Cada pestaña muestra su
 * bandeja directamente; la primera, "Todos", busca en todas a la vez.
 */
@Component({
  selector: 'app-actores-clientes',
  standalone: true,
  imports: [
    MatTabsModule,
    MatCardModule,
    TodosActoresClientesComponent,
    ActoresProductivosComponent,
    GestionClientesComponent,
    ClientesCompradoresComponent,
    PersonalInternoComponent,
    LaboratoriosKardexComponent,
    InversionesKardexComponent,
  ],
  templateUrl: './actores-clientes.component.html',
  styleUrl: './actores-clientes.component.scss',
})
export class ActoresClientesComponent {
  /** Títulos de pestaña compartidos con la bandeja de Kardex (kardex-tipos.ts). */
  readonly pestana = pestanaTipoKardex;

  readonly pestanaIndex = signal(0);

  private readonly todos = viewChild(TodosActoresClientesComponent);
  private readonly actores = viewChild(ActoresProductivosComponent);
  private readonly asociados = viewChild(GestionClientesComponent);
  private readonly clientes = viewChild(ClientesCompradoresComponent);
  private readonly laboratorios = viewChild(LaboratoriosKardexComponent);
  private readonly inversiones = viewChild(InversionesKardexComponent);
  private readonly personal = viewChild(PersonalInternoComponent);

  onPestanaChange(indice: number): void {
    // Al volver a "Todos" se recarga, para ver lo registrado en otra pestaña.
    if (indice === 0 && this.pestanaIndex() !== 0) this.todos()?.cargar();
    this.pestanaIndex.set(indice);
  }

  /** Desde "Todos": abre la pestaña del registro con la búsqueda puesta. */
  irAPestana(e: IrAPestana): void {
    this.pestanaIndex.set(ORDEN_PESTANAS.indexOf(e.tipo) + 1);
    switch (e.tipo) {
      case 'ACTOR':
        this.buscar(this.actores()?.searchControl, e.texto);
        break;
      case 'ASOCIADO': {
        // Las personas se ubican por CI: la búsqueda del back no encuentra
        // por nombre completo (busca en nombres y apellidos por separado).
        const c = this.asociados();
        if (c) this.buscarPersona(c.searchControl, c.documentoControl, e);
        break;
      }
      case 'PERSONAL': {
        const c = this.personal();
        if (c) this.buscarPersona(c.searchControl, c.documentoControl, e);
        break;
      }
      case 'CLIENTE':
        this.buscar(this.clientes()?.searchControl, e.texto);
        break;
      case 'LABORATORIO':
        this.buscar(this.laboratorios()?.searchControl, e.texto);
        break;
      case 'INVERSION':
        this.buscar(this.inversiones()?.searchControl, e.texto);
        break;
    }
  }

  private buscar(control: FormControl<string | null> | undefined, texto: string): void {
    control?.setValue(texto);
  }

  private buscarPersona(
    search: FormControl<string | null>,
    documento: FormControl<string | null>,
    e: IrAPestana,
  ): void {
    if (e.ci) {
      search.setValue('');
      documento.setValue(e.ci);
    } else {
      documento.setValue('');
      search.setValue(e.texto);
    }
  }
}

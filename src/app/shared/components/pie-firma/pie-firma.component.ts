import { Component } from '@angular/core';
import { APP_CONFIG } from 'src/app/config';
import { ahoraServidor } from 'src/app/services/hora-servidor.service';

/**
 * Pie común del login y del sistema: "Tinkuriquna © año · vX.Y.Z ·
 * Diseñado y desarrollado por: GLCC". La versión sale de package.json (vía
 * APP_CONFIG). El color del enlace se ajusta desde el contenedor con la
 * variable CSS --pie-firma-enlace.
 */
@Component({
  selector: 'app-pie-firma',
  templateUrl: './pie-firma.component.html',
  styleUrl: './pie-firma.component.scss',
})
export class PieFirmaComponent {
  readonly anio = ahoraServidor().getFullYear();
  readonly version = APP_CONFIG.version;
}

import { Component, input } from '@angular/core';

/**
 * Marca de Tinkuriquna Minerals: las montañas del logo con el nombre en texto,
 * para poder pintarlo en blanco sobre fondos oscuros (el logo.svg trae el
 * texto en negro).
 */
@Component({
  selector: 'app-marca-logo',
  templateUrl: './marca-logo.component.html',
  styleUrl: './marca-logo.component.scss',
})
export class MarcaLogoComponent {
  /** Alto del ícono en px. */
  readonly tamano = input(44);
  /** Texto en blanco (fondos oscuros). */
  readonly claro = input(false);
  readonly conTexto = input(true);
}

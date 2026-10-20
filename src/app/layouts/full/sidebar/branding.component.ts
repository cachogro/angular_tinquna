import { Component } from '@angular/core';
import { CoreService } from 'src/app/services/core.service';
import { RouterModule } from '@angular/router';
import { MarcaLogoComponent } from 'src/app/shared/components/marca-logo/marca-logo.component';

@Component({
  selector: 'app-branding',
  imports: [RouterModule, MarcaLogoComponent],
  templateUrl: './branding.component.html',
  styleUrl: './branding.component.scss',
})
export class BrandingComponent {
  sidebarMini = this.settings.sidebarMini;

  constructor(private settings: CoreService) {}
}

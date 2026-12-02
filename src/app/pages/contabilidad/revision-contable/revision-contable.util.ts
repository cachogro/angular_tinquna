import { Router } from '@angular/router';
import { formatearFechaBolivia, horaFechaBolivia } from 'src/app/shared/utils/fecha-bolivia.util';
import { irAGestionKardex } from '../kardex/kardex-gestion/kardex-gestion.component';
import { TipoKardex } from '../models/kardex.models';
import { ItemRevision, MontoRevision } from '../models/revision-contable.models';

/** Ícono (Material) según el documento que generó la operación. */
export function iconoRevision(tipo: string): string {
  switch (tipo) {
    case 'RECIBO':
      return 'receipt_long';
    case 'TRASPASO':
      return 'sync_alt';
    case 'PAGO_VALORIZACION':
      return 'paid';
    case 'FONDO_RENDIR':
      return 'account_balance_wallet';
    case 'CAJA':
      return 'point_of_sale';
    case 'BANCO':
      return 'account_balance';
    case 'PRESTAMO':
      return 'handshake';
    case 'VENTA_LOTE':
      return 'local_shipping';
    default:
      return 'menu_book';
  }
}

const formatoMonto = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function textoMonto(m: MontoRevision): string {
  return `${m.moneda === 'USD' ? '$us' : 'Bs'} ${formatoMonto.format(m.valor)}`;
}

/** "Egreso Bs 1.200,00" (o varios separados por ·). */
export function textoMontos(montos: MontoRevision[]): string {
  return montos.map((m) => `${m.etiqueta} ${textoMonto(m)}`).join(' · ');
}

export function fechaRevision(fecha: string): string {
  return formatearFechaBolivia(fecha);
}

/** "Hace 5 min", "Hoy 14:30" o "12-11-2026 14:30". */
export function cuandoRegistro(iso: string): string {
  const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutos < 1) return 'Hace un momento';
  if (minutos < 60) return `Hace ${minutos} min`;
  if (minutos < 60 * 6) return `Hace ${Math.round(minutos / 60)} h`;
  return horaFechaBolivia(iso);
}

/** Lleva al documento de origen. Devuelve false si no tiene a dónde ir. */
export function irAlOrigen(router: Router, item: ItemRevision): boolean {
  const d = item.destino;
  if (!d) return false;
  if (d.kardex) {
    const k = d.kardex;
    const sub = Number(k.subKardex);
    irAGestionKardex(router, {
      tipo: k.tipo as TipoKardex,
      idActorProductivoMinero: k.idActorProductivoMinero ?? undefined,
      idPersona: k.idPersona ?? undefined,
      idCliente: k.idCliente ?? undefined,
      idLaboratorio: k.idLaboratorio ?? undefined,
      idInversion: k.idInversion ?? undefined,
      nombreDestinatario: k.nombreDestinatario ?? '',
      subKardex: sub > 1 ? sub : undefined,
    });
    return true;
  }
  router.navigate([d.ruta], { queryParams: d.queryParams ?? {} });
  return true;
}

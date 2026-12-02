import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MaterialModule } from 'src/app/material.module';
import { FechaInputDirective } from 'src/app/shared/directives/fecha-input.directive';
import { ahoraServidor } from 'src/app/services/hora-servidor.service';
import { diaCalendarioBolivia } from 'src/app/shared/utils/fecha-bolivia.util';
import {
  AlcanceEvento,
  DestinatariosAgenda,
  EventoAgenda,
  GuardarEvento,
  TipoEvento,
} from '../models/agenda.models';
import { AgendaService } from '../services/agenda.service';
import {
  AVISOS_CON_HORA,
  AVISOS_TODO_EL_DIA,
  TIPOS_EVENTO,
  dateDeDia,
  diaDeDate,
  horaBolivia,
  hoyBolivia,
  isoBolivia,
} from '../agenda.util';

export interface AgendaEventoFormData {
  /** Para editar. */
  evento?: EventoAgenda;
  /** Día propuesto ("YYYY-MM-DD") al crear desde el calendario. */
  dia?: string;
  tipo?: TipoEvento;
  puedeProgramarEquipo: boolean;
}

interface OpcionAlcance {
  valor: AlcanceEvento;
  etiqueta: string;
  icono: string;
}

const ALCANCES: OpcionAlcance[] = [
  { valor: 'PERSONAL', etiqueta: 'Solo para mí', icono: 'person' },
  { valor: 'TODOS', etiqueta: 'Todo el equipo', icono: 'groups' },
  { valor: 'ROLES', etiqueta: 'Por rol', icono: 'badge' },
  { valor: 'USUARIOS', etiqueta: 'Personas elegidas', icono: 'how_to_reg' },
];

/** Aviso que se propone según el tipo. */
const AVISO_POR_TIPO: Record<TipoEvento, number | null> = {
  ACTIVIDAD: 30,
  REUNION: 30,
  RECORDATORIO: 0,
};

@Component({
  selector: 'app-agenda-evento-form-dialog',
  imports: [MaterialModule, ReactiveFormsModule, FechaInputDirective],
  templateUrl: './agenda-evento-form-dialog.component.html',
  styleUrl: './agenda-evento-form-dialog.component.scss',
})
export class AgendaEventoFormDialogComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly agendaService = inject(AgendaService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(MatDialogRef<AgendaEventoFormDialogComponent, EventoAgenda>);
  readonly data = inject<AgendaEventoFormData>(MAT_DIALOG_DATA);

  readonly tipos = TIPOS_EVENTO;
  readonly alcances = ALCANCES;
  readonly editando = !!this.data.evento;
  /** Una actividad de equipo creada por otro no se puede volver personal. */
  readonly bloquearPersonal = !!this.data.evento && !this.data.evento.esMio;

  readonly guardando = signal(false);
  readonly destinatarios = signal<DestinatariosAgenda | null>(null);
  readonly cargandoDestinatarios = signal(false);
  private avisoTocado = this.editando;

  readonly form = this.fb.nonNullable.group({
    tipo: this.fb.nonNullable.control<TipoEvento>('ACTIVIDAD'),
    titulo: ['', [Validators.required, Validators.maxLength(150)]],
    fecha: this.fb.control<Date | null>(null, Validators.required),
    todoElDia: false,
    horaInicio: ['09:00'],
    horaFin: [''],
    lugar: ['', Validators.maxLength(150)],
    avisoMinutos: this.fb.control<number | null>(30),
    importante: false,
    descripcion: ['', Validators.maxLength(1000)],
    alcance: this.fb.nonNullable.control<AlcanceEvento>('PERSONAL'),
    idsRoles: this.fb.nonNullable.control<string[]>([]),
    idsUsuarios: this.fb.nonNullable.control<string[]>([]),
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  readonly tipo = computed(() => this.valores().tipo ?? 'ACTIVIDAD');
  readonly todoElDia = computed(() => !!this.valores().todoElDia);
  readonly alcance = computed(() => this.valores().alcance ?? 'PERSONAL');
  readonly opcionesAviso = computed(() => (this.todoElDia() ? AVISOS_TODO_EL_DIA : AVISOS_CON_HORA));

  readonly placeholderTitulo = computed(() => {
    switch (this.tipo()) {
      case 'REUNION':
        return 'Ej.: Reunión de cierre de mes';
      case 'RECORDATORIO':
        return 'Ej.: Pagar la factura de luz';
      default:
        return 'Ej.: Revisar las valorizaciones pendientes';
    }
  });

  /** A quiénes les llegará, en palabras. */
  readonly resumenDestino = computed(() => {
    const d = this.destinatarios();
    const v = this.valores();
    switch (this.alcance()) {
      case 'PERSONAL':
        return 'Solo tú la verás en tu agenda.';
      case 'TODOS':
        return d
          ? `Les llegará a los ${d.usuarios.length} usuarios del sistema.`
          : 'Les llegará a todos los usuarios del sistema.';
      case 'ROLES': {
        const elegidos = (d?.roles ?? []).filter((r) => v.idsRoles?.includes(r.id));
        if (!elegidos.length) return 'Elige uno o más roles.';
        return `Les llegará a quienes tengan el rol ${elegidos.map((r) => this.nombreRol(r.nombre)).join(', ')}.`;
      }
      case 'USUARIOS': {
        const n = v.idsUsuarios?.length ?? 0;
        return n ? `Les llegará a ${n} ${n === 1 ? 'persona' : 'personas'}.` : 'Elige una o más personas.';
      }
    }
  });

  readonly rolesSinUsuarios = computed(() => {
    const d = this.destinatarios();
    const ids = this.valores().idsRoles ?? [];
    return (d?.roles ?? []).filter((r) => ids.includes(r.id) && r.usuarios === 0);
  });

  readonly textoRolesSinUsuarios = computed(() => {
    const roles = this.rolesSinUsuarios().map((r) => this.nombreRol(r.nombre));
    return roles.length === 1
      ? `El rol ${roles[0]} todavía no tiene usuarios.`
      : `Los roles ${roles.join(', ')} todavía no tienen usuarios.`;
  });

  ngOnInit(): void {
    const e = this.data.evento;
    if (e) {
      const dia = diaCalendarioBolivia(e.fechaInicio);
      this.form.patchValue({
        tipo: e.tipo,
        titulo: e.titulo,
        fecha: dateDeDia(dia),
        todoElDia: e.todoElDia,
        horaInicio: e.todoElDia ? '09:00' : horaBolivia(e.fechaInicio),
        horaFin: !e.todoElDia && e.fechaFin ? horaBolivia(e.fechaFin) : '',
        lugar: e.lugar ?? '',
        avisoMinutos: e.avisoMinutos,
        importante: e.prioridad === 'ALTA',
        descripcion: e.descripcion ?? '',
        alcance: e.alcance,
        idsRoles: e.idsRoles,
        idsUsuarios: e.idsUsuarios,
      });
      if (e.alcance !== 'PERSONAL') this.cargarDestinatarios();
    } else {
      const tipo = this.data.tipo ?? 'ACTIVIDAD';
      const dia = this.data.dia ?? hoyBolivia();
      const inicio = this.horaPropuesta(dia);
      this.form.patchValue({
        tipo,
        fecha: dateDeDia(dia),
        horaInicio: inicio,
        horaFin: tipo === 'REUNION' ? this.sumarHora(inicio, 1) : '',
        avisoMinutos: AVISO_POR_TIPO[tipo],
      });
    }

    this.form.controls.avisoMinutos.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => (this.avisoTocado = true));
  }

  elegirTipo(tipo: TipoEvento): void {
    const c = this.form.controls;
    c.tipo.setValue(tipo);
    if (!this.editando) {
      if (!this.avisoTocado) c.avisoMinutos.setValue(AVISO_POR_TIPO[tipo], { emitEvent: false });
      if (tipo === 'REUNION' && !c.horaFin.value && c.horaInicio.value) {
        c.horaFin.setValue(this.sumarHora(c.horaInicio.value, 1));
      }
    }
    this.form.updateValueAndValidity();
  }

  alternarTodoElDia(todo: boolean): void {
    const aviso = this.form.controls.avisoMinutos;
    const opciones = todo ? AVISOS_TODO_EL_DIA : AVISOS_CON_HORA;
    if (!opciones.some((o) => o.valor === aviso.value)) {
      aviso.setValue(aviso.value == null ? null : todo ? 0 : 30, { emitEvent: false });
    }
  }

  elegirAlcance(alcance: AlcanceEvento): void {
    if (alcance === 'PERSONAL' && this.bloquearPersonal) return;
    this.form.controls.alcance.setValue(alcance);
    if (alcance !== 'PERSONAL') this.cargarDestinatarios();
  }

  alternarRol(id: string): void {
    const c = this.form.controls.idsRoles;
    c.setValue(c.value.includes(id) ? c.value.filter((x) => x !== id) : [...c.value, id]);
  }

  nombreRol(nombre: string): string {
    return nombre.charAt(0) + nombre.slice(1).toLowerCase();
  }

  guardar(): void {
    this.form.markAllAsTouched();
    const error = this.validar();
    if (error) {
      this.snackBar.open(error, 'Cerrar', { duration: 4000 });
      return;
    }

    const v = this.form.getRawValue();
    const dia = diaDeDate(v.fecha!);
    const datos: GuardarEvento = {
      titulo: v.titulo.trim(),
      descripcion: v.descripcion.trim() || null,
      tipo: v.tipo,
      prioridad: v.importante ? 'ALTA' : 'NORMAL',
      todoElDia: v.todoElDia,
      fechaInicio: isoBolivia(dia, v.todoElDia ? '00:00' : v.horaInicio),
      fechaFin: !v.todoElDia && v.horaFin ? isoBolivia(dia, v.horaFin) : null,
      lugar: v.lugar.trim() || null,
      avisoMinutos: v.avisoMinutos,
      alcance: v.alcance,
      idsRoles: v.alcance === 'ROLES' ? v.idsRoles : [],
      idsUsuarios: v.alcance === 'USUARIOS' ? v.idsUsuarios : [],
    };

    this.guardando.set(true);
    const peticion = this.data.evento
      ? this.agendaService.actualizar(this.data.evento.id, datos)
      : this.agendaService.crear(datos);

    peticion.subscribe({
      next: (evento) => {
        this.guardando.set(false);
        const paraOtros = evento.alcance !== 'PERSONAL';
        this.snackBar.open(
          this.editando
            ? paraOtros
              ? 'Cambios guardados. Se avisó a los participantes.'
              : 'Cambios guardados.'
            : paraOtros
              ? 'Listo: se programó y se les avisó.'
              : 'Listo: quedó en tu agenda.',
          'Cerrar',
          { duration: 3500 },
        );
        this.dialogRef.close(evento);
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        const msg = err.error?.message;
        this.snackBar.open(
          Array.isArray(msg) ? msg.join(' ') : msg || 'No se pudo guardar. Intenta de nuevo.',
          'Cerrar',
          { duration: 5000 },
        );
      },
    });
  }

  cerrar(): void {
    this.dialogRef.close();
  }

  private validar(): string | null {
    const v = this.form.getRawValue();
    if (!v.titulo.trim()) return 'Escribe un título.';
    if (!v.fecha) return 'Elige la fecha.';
    if (!v.todoElDia) {
      if (!v.horaInicio) return 'Indica la hora de inicio.';
      if (v.horaFin && v.horaFin <= v.horaInicio) return 'La hora de fin debe ser después de la de inicio.';
    }
    if (v.alcance === 'ROLES' && !v.idsRoles.length) return 'Elige al menos un rol.';
    if (v.alcance === 'USUARIOS' && !v.idsUsuarios.length) return 'Elige al menos una persona.';
    if (this.form.invalid) return 'Revisa los datos marcados en rojo.';
    return null;
  }

  private cargarDestinatarios(): void {
    if (this.destinatarios() || this.cargandoDestinatarios()) return;
    this.cargandoDestinatarios.set(true);
    this.agendaService.destinatarios().subscribe({
      next: (d) => {
        this.destinatarios.set(d);
        this.cargandoDestinatarios.set(false);
      },
      error: () => {
        this.cargandoDestinatarios.set(false);
        this.snackBar.open('No se pudo cargar la lista de roles y personas.', 'Cerrar', {
          duration: 4000,
        });
      },
    });
  }

  /** Hoy: la próxima hora en punto; otro día: 09:00. */
  private horaPropuesta(dia: string): string {
    if (dia !== hoyBolivia()) return '09:00';
    const hora = Number(horaBolivia(ahoraServidor().toISOString()).slice(0, 2)) + 1;
    return hora > 22 ? '23:00' : `${String(hora).padStart(2, '0')}:00`;
  }

  private sumarHora(hora: string, horas: number): string {
    const [h, m] = hora.split(':').map(Number);
    const total = Math.min(h + horas, 23);
    return `${String(total).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}

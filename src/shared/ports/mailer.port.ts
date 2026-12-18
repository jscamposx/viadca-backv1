/**
 * Puerto de envío de correo.
 *
 * Solo el transporte. **No** incluye plantillas ni los correos concretos
 * (verificación, bienvenida, restablecer contraseña): eso es lógica de
 * aplicación y seguirá viviendo en el módulo de usuarios.
 *
 * La separación importa porque hoy `EmailService` mezcla las dos cosas: crea el
 * transporte de Nodemailer, construye el HTML y decide a quién se escribe, en
 * 451 líneas. Este puerto se queda con la parte que de verdad es
 * infraestructura, que es la única intercambiable.
 */

/**
 * Adjunto del correo. Se contempla porque todas las plantillas incrustan el
 * logo como imagen inline referenciada desde el HTML (`<img src="cid:...">`),
 * y eso es parte del correo, no un detalle de Nodemailer.
 */
export interface AdjuntoCorreo {
  nombre: string;
  /** Ruta en disco del archivo. */
  ruta: string;
  /** Identificador para referenciarlo desde el HTML. */
  cid?: string;
}

export interface CorreoSaliente {
  para: string;
  asunto: string;
  html: string;
  texto?: string;
  /** Nombre visible del remitente. El buzón lo decide el adaptador. */
  remitenteNombre?: string;
  adjuntos?: AdjuntoCorreo[];
}

export abstract class MailerPort {
  abstract enviar(correo: CorreoSaliente): Promise<void>;

  /**
   * Comprueba que el transporte es usable, para el health check.
   * No envía nada.
   */
  abstract verificarConexion(): Promise<boolean>;
}

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { MailConfig } from '../../core/config';
import { CorreoSaliente, MailerPort } from '../../shared/ports/mailer.port';

/**
 * Adaptador de `MailerPort` sobre Nodemailer.
 *
 * Es el **único** sitio del proyecto que conoce Nodemailer. Antes el transporte
 * se creaba dentro de `EmailService`, que además construye plantillas y decide
 * a quién se escribe; mezclar las tres cosas hacía imposible probar el envío
 * sin un servidor SMTP de verdad.
 *
 * La configuración llega ya validada desde `core/config`: si faltan variables
 * SMTP en producción, la aplicación no arranca, así que aquí no hace falta
 * volver a comprobarlo.
 */
@Injectable()
export class NodemailerMailerAdapter extends MailerPort implements OnModuleInit {
  private readonly logger = new Logger(NodemailerMailerAdapter.name);
  private readonly transporter: nodemailer.Transporter;
  private readonly remitenteBuzon: string;

  constructor(configService: ConfigService) {
    super();

    const mail = configService.get<MailConfig>('mail')!;

    // Se distinguen dos cosas que antes iban juntas:
    //
    //   - CONFIGURACIÓN incompleta -> error al arrancar. Es el comportamiento
    //     que ya tenía `EmailService`, y se conserva: arrancar sin SMTP solo
    //     aplaza el fallo hasta el primer registro de usuario.
    //   - CONECTIVIDAD caída -> solo un aviso (ver `onModuleInit`). Un SMTP que
    //     no responde no debe tumbar la API entera.
    const buzon = mail.from || mail.fromEmail || mail.user;

    if (!mail.host || !mail.port || !mail.user || !mail.pass || !buzon) {
      throw new Error(
        'Configuración SMTP incompleta: hacen falta SMTP_HOST, SMTP_PORT, SMTP_USER y SMTP_PASS (ver .env.example).',
      );
    }

    this.remitenteBuzon = buzon;

    this.transporter = nodemailer.createTransport({
      host: mail.host,
      port: mail.port,
      // El puerto 465 es TLS implícito: ahí `secure` debe ir en true aunque la
      // configuración no lo diga.
      secure: mail.secure || mail.port === 465,
      auth: { user: mail.user, pass: mail.pass },
    });
  }

  /**
   * Comprueba el SMTP al arrancar, pero **no** impide arrancar si falla: un
   * SMTP caído no debe tumbar la API entera, solo los correos. Queda en el log
   * y el health check lo refleja.
   */
  async onModuleInit(): Promise<void> {
    const ok = await this.verificarConexion();

    if (!ok) {
      this.logger.warn(
        'El servidor SMTP no respondió al arrancar. La API funciona, pero los correos fallarán hasta que se restablezca.',
      );
    }
  }

  async enviar(correo: CorreoSaliente): Promise<void> {
    const remitente = correo.remitenteNombre
      ? `"${correo.remitenteNombre}" <${this.remitenteBuzon}>`
      : this.remitenteBuzon;

    try {
      await this.transporter.sendMail({
        from: remitente,
        to: correo.para,
        subject: correo.asunto,
        html: correo.html,
        text: correo.texto,
        attachments: correo.adjuntos?.map((a) => ({
          filename: a.nombre,
          path: a.ruta,
          cid: a.cid,
        })),
      });
    } catch (error) {
      // Sin el asunto ni el cuerpo: el destinatario basta para diagnosticar y
      // el contenido puede llevar enlaces de verificación de un solo uso.
      this.logger.error(
        `No se pudo enviar el correo a ${correo.para}`,
        (error as Error)?.stack,
      );
      throw error;
    }
  }

  async verificarConexion(): Promise<boolean> {
    try {
      await this.transporter.verify();
      return true;
    } catch {
      return false;
    }
  }
}

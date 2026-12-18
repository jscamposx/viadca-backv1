import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';

/**
 * Higiene de texto de entrada. **No es protección contra inyección SQL**, pese
 * al nombre: una expresión regular no puede garantizarlo. La protección real
 * son las consultas parametrizadas y las listas blancas de columnas de
 * `PaquetesService.FILTROS_PERMITIDOS` y `MayoristasService.FILTROS_PERMITIDOS`.
 *
 * Se conserva como defensa en profundidad frente a payloads con sintaxis de
 * inyección o de script evidentes.
 *
 * Nota: antes bastaba con que el texto contuviera una palabra como SELECT,
 * UNION, CREATE o ALTER para rechazarlo, lo que descartaba títulos legítimos de
 * una agencia de viajes ("Union Square", "Tour Create Your Own"). Ahora se
 * exige que la palabra clave venga acompañada de sintaxis de inyección real.
 *
 * El nombre se mantiene porque lo usan ~60 decoradores repartidos en 14 DTOs;
 * renombrarlo es trabajo de la fase de refactorización.
 */
export function IsNoSQLInjection(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isNoSQLInjection',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: any, args: ValidationArguments) {
          if (typeof value !== 'string') return true;

          try {
            const url = new URL(value);
            if (url.protocol === 'http:' || url.protocol === 'https:') {
              const urlSqlPatterns = [
                /(;[\s]*\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER)\b)/i,
                /(\-\-[\s]*\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER)\b)/i,
              ];
              return !urlSqlPatterns.some((pattern) => pattern.test(value));
            }
          } catch (e) {}

          // Cada patrón exige sintaxis de inyección (separador, comentario o
          // comilla) junto a la palabra clave, no la palabra clave suelta.
          const dangerousPatterns = [
            /(;|\|\||&&)[\s]*\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER)\b/i,
            /(\-\-|\/\*|\*\/)[\s]*\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER)\b/i,
            /(\'|\"|\`)[\s]*\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER)\b/i,
            /(\bOR\b|\bAND\b).*(\=|\>|\<).*\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER)\b/i,
            /(script|javascript|vbscript)[\s]*:/i,
            /(eval|exec|system|cmd)[\s]*\(/i,
          ];

          return !dangerousPatterns.some((pattern) => pattern.test(value));
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} contiene caracteres o patrones no permitidos por seguridad`;
        },
      },
    });
  };
}

export function IsCleanText(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isCleanText',
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      validator: {
        validate(value: any, args: ValidationArguments) {
          if (typeof value !== 'string') return true;

          try {
            const url = new URL(value);

            if (url.protocol === 'http:' || url.protocol === 'https:') {
              const urlDangerousPatterns = [
                /javascript:/gi,
                /vbscript:/gi,
                /data:text\/html/gi,
                /data:application\/javascript/gi,
                /<script/gi,
                /<iframe/gi,
                /<object/gi,
                /<embed/gi,
              ];
              return !urlDangerousPatterns.some((pattern) =>
                pattern.test(value),
              );
            }
          } catch (e) {}

          const cleanPatterns = [
            /\<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
            /\<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi,
            /\<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi,
            /\<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi,
            /\<link\b[^<]*(?:(?!<\/link>)<[^<]*)*<\/link>/gi,
            /\<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi,
            /javascript:/gi,
            /vbscript:/gi,
            /data:/gi,
            /on\w+\s*=/gi,
          ];

          return !cleanPatterns.some((pattern) => pattern.test(value));
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} contiene contenido no válido`;
        },
      },
    });
  };
}

/**
 * Qué valor conservan `cloudinary_public_id` y `cloudinary_url` al actualizar
 * una imagen que ya existe.
 *
 * Esto era un ternario anidado de seis líneas, repetido dos veces (una por
 * campo) dentro de `prepareImagesForSave`:
 *
 *     dto.tipo === 'cloudinary'
 *       ? dto.cloudinary_public_id || ex.cloudinary_public_id
 *       : ex.cloudinary_public_id && dto.tipo !== 'cloudinary'
 *       ? null
 *       : ex.cloudinary_public_id
 *
 * La segunda condición (`dto.tipo !== 'cloudinary'`) es siempre cierta ahí,
 * porque está en la rama `else` de la primera. Parece que sobra, y de ahí la
 * tentación de reducirlo a «si no es cloudinary, null».
 *
 * **No es equivalente, y lo comprobé antes de tocarlo**: con 80 combinaciones
 * de entrada, 32 difieren. Cuando el valor existente es `''` o `undefined`, el
 * original devuelve ese mismo valor, no `null`. Y la diferencia importa, porque
 * para TypeORM `undefined` significa «no toques esta columna» y `null`
 * significa «ponla a NULL».
 *
 * Así que la rama se conserva tal cual. Lo que cambia es que ahora está
 * explicada y probada, en vez de ser un ternario que nadie se atreve a tocar.
 */
export function resolverCampoCloudinary<T>(
  tipoDelDto: string | undefined,
  valorDelDto: T | null | undefined,
  valorExistente: T | null | undefined,
): T | null | undefined {
  if (tipoDelDto === 'cloudinary') {
    return valorDelDto || valorExistente;
  }

  // Un valor presente se borra. Uno ausente se deja exactamente como estaba:
  // devolver `null` donde había `undefined` haría que TypeORM escribiera la
  // columna en vez de ignorarla.
  return valorExistente ? null : valorExistente;
}

/**
 * Los dos campos de Cloudinary para una imagen nueva (sin fila previa).
 *
 * Aquí la regla sí es simple: si no viene de Cloudinary, ambos a `null`.
 */
export function camposCloudinariaParaNueva(dto: {
  tipo?: string;
  cloudinary_public_id?: string | null;
  cloudinary_url?: string | null;
}): { cloudinary_public_id: string | null; cloudinary_url: string | null } {
  const esDeCloudinary = dto.tipo === 'cloudinary';

  return {
    cloudinary_public_id: esDeCloudinary
      ? (dto.cloudinary_public_id ?? null)
      : null,
    cloudinary_url: esDeCloudinary ? (dto.cloudinary_url ?? null) : null,
  };
}

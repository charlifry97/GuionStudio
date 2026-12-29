# Buzón de GuionStudio

Guarda durante 14 días paquetes cifrados que no puede leer. Se usa al pulsar «Crear enlace» y, si tienes activado recibir guiones con tu número, para guardar ese número con sus llaves públicas y los envíos que te manden. Nunca recibe tu nombre, tu contacto ni tus llaves privadas.

El de GuionStudio ya está publicado y viene puesto en el programa. Lo que sigue es para quien quiera el suyo propio.

## Publicarlo (una vez)

Hace falta una cuenta de Cloudflare. En esta carpeta:

1. `npx wrangler login`
2. `npx wrangler kv namespace create PAQUETES` y copia el `id` que muestra en `wrangler.toml`.
3. `npx wrangler deploy` y copia la dirección que muestra en `DEFAULT_BOX`, en `src/lib/mailbox.ts`.
4. En la carpeta del proyecto, `./crear-revisar-web.sh` pone la página de revisión en `docs/`.

Si ya tenías uno, repite el paso 3 al actualizar: los envíos por número necesitan la versión nueva.

Límites: 5 MB por paquete, 10 revisiones por enlace y 20 envíos por minuto desde una misma dirección (aproximado).

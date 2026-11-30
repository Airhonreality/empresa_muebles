# Guía: re-ingreso de claves de proveedor del asistente (DT-14)

**Para:** administradores del ERP y el Supervisor.
**Cuándo aplica:** cada vez que cambie la variable `SESSION_SECRET` en el entorno (Vercel, Production y Preview) o en `.env.local`.

## Por qué pasa

- Las claves de proveedor del asistente (OpenRouter, Anthropic, etc.) se guardan cifradas en `proveedores_asistente.clave_cifrada` (AES-256-GCM).
- La clave de cifrado se **deriva de `SESSION_SECRET`** con HKDF (`lib/asistente/cifrado.ts`). No hay variable propia para el cifrado.
- Si `SESSION_SECRET` cambia, las claves guardadas **no se pueden descifrar**. No hay re-cifrado automático, a propósito.
- `SESSION_SECRET` también es la contraseña de la cookie de sesión (`lib/auth/session.ts`). **Cambiarla cierra todas las sesiones activas**: cada empleado tendrá que volver a entrar.

## Síntoma

Al intentar usar el asistente, el turno falla con este mensaje (texto exacto, probado en `lib/asistente/cifrado.test.ts`):

> no se pudo descifrar la clave guardada: vuelva a ingresarla en Configuración del asistente

El mensaje no dice si falló la clave, el secreto o el contenido, a propósito.

## Procedimiento

1. **Avisar** a los usuarios: la sesión se cierra y el asistente no responde hasta terminar el paso 5.
2. **Tener a mano** las claves reales de cada proveedor (se toman de su panel del proveedor; no están en el repo ni en la base).
3. **Cambiar `SESSION_SECRET`** en el entorno de Vercel (Production y Preview) y, si aplica, en `.env.local` del desarrollador. Usar un valor de al menos 32 caracteres (ej. `openssl rand -base64 32`). Nunca escribirlo en un archivo versionado.
4. **Redesplegar** para que la aplicación tome el nuevo valor.
5. **Re-ingresar las claves**: un administrador entra al ERP, abre el panel de configuración del asistente (componente `components/asistente/PanelConfiguracion.tsx`, montado desde el modal del asistente; solo visible para admin).
   - Eliminar cada clave vieja (`DELETE /api/asistente/claves?id=...`). La lista muestra los últimos 4 caracteres para distinguirlas.
   - Agregar la clave nueva (`POST /api/asistente/claves`). Se cifra con el nuevo secreto.
6. **Verificar**: enviar un mensaje de prueba al asistente. Debe responder sin el mensaje de re-ingreso.

## Qué no hacer

- No copiar `clave_cifrada` de una base a otra esperando que descifre: depende del secreto del entorno.
- No dejar el secreto viejo en otro entorno "por si acaso": cualquiera que lo tenga puede descifrar las claves guardadas en la base.
- No editar `proveedores_asistente` a mano en la base.

## Verificación automática

`lib/asistente/cifrado.test.ts` cubre: round-trip, manipulación de un byte, cambio de `SESSION_SECRET` (mensaje de re-ingreso sin revelar el motivo), secreto ausente y secreto corto. Correr con:

```
DATABASE_URL='postgres://test:test@localhost:5432/no_connect_placeholder' SESSION_SECRET='placeholder-solo-pruebas-no-es-secreto-0123456789' npx tsx lib/asistente/cifrado.test.ts
```

El placeholder solo sirve para pruebas; nunca usar un valor real.

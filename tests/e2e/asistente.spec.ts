// Flujo del asistente en navegador: primera configuración guiada, bloqueo del chat y chat listo.
// Sin base de datos: las rutas /api/asistente/** se interceptan con page.route y responden con el mismo
// diagnóstico del servidor (lib/asistente/preparacion.ts). Correr:
//   DATABASE_URL=postgres://no:no@127.0.0.1:1/no_db npx playwright test --project=asistente
import { test, expect, type Page } from '@playwright/test';
import { diagnosticarPreparacion, type ConfiguracionLeidaPreparacion } from '../../lib/asistente/preparacion';
import { MENSAJE_PRUEBA } from '../../lib/asistente/proveedor-clave';

interface ClaveMock { id: string; proveedor: string; etiqueta: string; ultimos4: string; estado: string; orden: number }
interface EstadoMock {
  claves: ClaveMock[];
  modelo: { proveedor: string; modelo: string } | null;
  temperatura: number | null;
  maxTokensRespuesta: number | null;
  pasosMaximos: number | null;
  topes: { usuarioDiaUsd: number; globalDiaUsd: number; alertaFraccion: number } | null;
  topesMovimientos: { movimientoPesos: number; lotePesos: number } | null;
  herramientasHabilitadas: string[];
  cuerpos: Array<Record<string, unknown>>;
}

const MODELOS = [
  { id: 'meta/llama-gratis:free', nombre: 'Llama gratis', gratis: true, precioPor1MEntradaUsd: 0, precioPor1MSalidaUsd: 0, contexto: 131072 },
  { id: 'anthropic/claude-x', nombre: 'Claude X', gratis: false, precioPor1MEntradaUsd: 3, precioPor1MSalidaUsd: 15, contexto: 200000 },
  { id: 'google/gemini-y', nombre: 'Gemini Y', gratis: false, precioPor1MEntradaUsd: 0.5, precioPor1MSalidaUsd: 1.5, contexto: 1000000 },
];
const HERRAMIENTAS = [
  { nombre: 'cotizacion.buscar', dominio: 'Cotizaciones', operacion: 'buscar', descripcion: 'Buscar cotizaciones', esEscritura: false },
  { nombre: 'caja.registrar', dominio: 'Finanzas', operacion: 'registrar', descripcion: 'Registrar movimiento de caja', esEscritura: true },
];
const CLAVE_VALIDA = 'sk-or-v1-clave-de-prueba-1234567890';

function estadoInicial(): EstadoMock {
  return {
    claves: [],
    modelo: null,
    temperatura: null,
    maxTokensRespuesta: null,
    pasosMaximos: null,
    topes: null,
    topesMovimientos: null,
    herramientasHabilitadas: [],
    cuerpos: [],
  };
}

/** Preparación con la misma regla que el servidor: se calcula desde el estado mock. */
function preparacionDe(e: EstadoMock) {
  const leido: ConfiguracionLeidaPreparacion = {
    modelo: e.modelo,
    temperatura: e.temperatura,
    maxTokensRespuesta: e.maxTokensRespuesta,
    pasosMaximos: e.pasosMaximos,
    topes: e.topes,
    topesMovimientos: e.topesMovimientos,
    precios: e.modelo ? { entradaPorMillon: 0, salidaPorMillon: 0 } : null,
    claves: e.claves.map((c) => ({ proveedor: c.proveedor, estado: c.estado })),
  };
  return { ...diagnosticarPreparacion(leido), puedeConfigurar: true };
}

async function mockAsistente(page: Page, e: EstadoMock) {
  // Coincide con /api/asistente, /api/asistente/... y las consultas; si no, el envío llega al servidor real.
  await page.route(/\/api\/asistente(\/|\?|$)/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const m = req.method();
    const responder = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const cuerpo = (req.postDataJSON() ?? {}) as Record<string, unknown>;

    if (p.endsWith('/preparacion')) return responder(200, preparacionDe(e));
    if (p.endsWith('/proveedores/openrouter/modelos')) return responder(200, { modelos: MODELOS });
    if (p.endsWith('/claves/probar')) {
      const clave = String(cuerpo.clave ?? '');
      const resultado = clave.startsWith('sk-or-') ? 'valida' : 'invalida';
      return responder(200, { resultado, mensaje: MENSAJE_PRUEBA[resultado] });
    }
    if (p.endsWith('/claves') && m === 'POST') {
      e.cuerpos.push({ ruta: 'claves', ...cuerpo });
      const clave = String(cuerpo.clave ?? '');
      e.claves.push({ id: `k${e.claves.length + 1}`, proveedor: 'openrouter', etiqueta: String(cuerpo.etiqueta ?? ''), ultimos4: clave.slice(-4), estado: 'activa', orden: e.claves.length + 1 });
      return responder(201, { clave: e.claves[e.claves.length - 1] });
    }
    if (p.endsWith('/configuracion') && m === 'PUT') {
      e.cuerpos.push({ ruta: 'configuracion', ...cuerpo });
      if (!e.claves.some((c) => c.proveedor === cuerpo.proveedor && (c.estado === 'activa' || c.estado === 'enfriada'))) {
        return responder(409, { error: 'Agrega una clave activa de OpenRouter antes de guardar el modelo.' });
      }
      e.modelo = { proveedor: String(cuerpo.proveedor), modelo: String(cuerpo.modelo) };
      e.temperatura = Number(cuerpo.temperatura);
      e.maxTokensRespuesta = Number(cuerpo.maxTokensRespuesta);
      e.pasosMaximos = Number(cuerpo.pasosMaximos);
      e.topes = { usuarioDiaUsd: Number(cuerpo.topeDiarioUsuarioUsd), globalDiaUsd: Number(cuerpo.topeDiarioGlobalUsd), alertaFraccion: Number(cuerpo.alertaFraccion) };
      e.topesMovimientos = cuerpo.topesMovimientos as EstadoMock['topesMovimientos'];
      e.herramientasHabilitadas = (cuerpo.herramientasHabilitadas as string[]) ?? [];
      return responder(200, { ok: true });
    }
    if (p.endsWith('/configuracion')) {
      return responder(200, {
        configuracion: {
          modelo: e.modelo,
          temperatura: e.temperatura,
          maxTokensRespuesta: e.maxTokensRespuesta,
          pasosMaximos: e.pasosMaximos,
          herramientasHabilitadas: e.herramientasHabilitadas,
          topes: e.topes,
          topesMovimientos: e.topesMovimientos,
          claves: e.claves,
          herramientasDisponibles: HERRAMIENTAS,
        },
      });
    }
    if (p.endsWith('/tokens-mcp')) return responder(200, { tokens: [] });
    if (p.endsWith('/conversaciones')) return responder(200, { conversaciones: [] });
    if (p.match(/\/conversaciones\/[^/]+$/)) return responder(200, { mensajes: [], propuestas: [] });
    if (p === '/api/asistente' && m === 'POST') {
      e.cuerpos.push({ ruta: 'turno', ...cuerpo });
      return responder(200, { respuesta: 'Hola, te ayudo con eso.', conversacionId: '11111111-1111-4111-8111-111111111111' });
    }
    return responder(404, { error: `mock sin respuesta para ${m} ${p}` });
  });
}

async function abrirAsistente(page: Page) {
  await page.goto('/erp/clientes');
  await page.getByRole('button', { name: 'Abrir asistente (Ctrl+/)' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test.describe('asistente: configuración guiada y chat', () => {
  test('sin configurar, el chat no deja escribir y explica qué falta', async ({ page }) => {
    const consola: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') consola.push(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => consola.push(`pageerror: ${e.message}`));
    test.info().annotations.push({ type: 'consola', description: 'pendiente' });
    await mockAsistente(page, estadoInicial());
    await abrirAsistente(page);
    const dialogo = page.getByRole('dialog');
    await expect(dialogo.getByRole('heading', { name: 'El asistente todavía no puede responder' })).toBeVisible();
    await expect(dialogo.getByText('Agrega una clave de proveedor activa.')).toBeVisible();
    await expect(dialogo.getByRole('button', { name: 'Resolver en el paso 1' })).toBeVisible();
    await expect(dialogo.getByRole('textbox', { name: 'Mensaje para el asistente' })).toHaveCount(0);
    await page.screenshot({ path: 'test-results/asistente-bloqueado.png' });
    console.log('CONSOLA_BLOQUEADO\n' + consola.join('\n'));
  });

  test('configuración de principio a fin: clave probada, modelo, límites, revisión y chat', async ({ page }) => {
    const estado = estadoInicial();
    await mockAsistente(page, estado);
    await abrirAsistente(page);
    const dialogo = page.getByRole('dialog');

    // Paso 1: la clave no se puede guardar sin probarla, y una prueba válida se guarda con su texto exacto.
    await dialogo.getByRole('button', { name: 'Resolver en el paso 1' }).click();
    await expect(dialogo.getByRole('heading', { name: 'Proveedor y clave', level: 2 })).toBeVisible();
    const clave = dialogo.getByLabel('Clave de OpenRouter');
    await expect(dialogo.getByRole('button', { name: 'Probar clave' })).toBeDisabled();
    await clave.fill('sk-or-corta');
    await expect(dialogo.getByText('Mínimo 20 caracteres')).toBeVisible();
    await clave.fill('clave-rechazada-por-el-proveedor-xyz');
    await dialogo.getByRole('button', { name: 'Probar clave' }).click();
    await expect(dialogo.getByRole('status').filter({ hasText: 'rechazó esta clave' })).toBeVisible();
    await expect(dialogo.getByRole('button', { name: 'Guardar clave' })).toBeDisabled();

    await clave.fill(CLAVE_VALIDA);
    await dialogo.getByRole('button', { name: 'Probar clave' }).click();
    await expect(dialogo.getByText('La clave funciona. Ya puedes guardarla.')).toBeVisible();
    await dialogo.getByLabel('Etiqueta (opcional)').fill('Cuenta principal');
    await dialogo.getByRole('button', { name: 'Guardar clave' }).click();
    await expect(dialogo.getByText('Cuenta principal', { exact: true })).toBeVisible();
    await expect(dialogo.getByText('••••7890')).toBeVisible();
    await expect(dialogo.getByText('Hay una clave utilizable')).toBeVisible();
    await page.screenshot({ path: 'test-results/asistente-paso1.png' });

    // Paso 2: buscar, filtrar y elegir un modelo de la lista real.
    await dialogo.getByRole('button', { name: /Siguiente/ }).click();
    await expect(dialogo.getByRole('heading', { name: 'Modelo', level: 2 })).toBeFocused();
    await dialogo.getByRole('searchbox', { name: 'Buscar modelo' }).fill('gemini');
    await expect(dialogo.getByRole('radio', { name: /Gemini Y/ })).toBeVisible();
    await expect(dialogo.getByRole('radio', { name: /Llama gratis/ })).toHaveCount(0);
    await dialogo.getByRole('searchbox', { name: 'Buscar modelo' }).fill('');
    await dialogo.getByRole('button', { name: 'Gratis', exact: true }).click();
    await dialogo.getByRole('radio', { name: /Llama gratis/ }).check();
    await expect(dialogo.getByText('Aún no eliges un modelo')).toHaveCount(0);
    await expect(dialogo.getByText('meta/llama-gratis:free').first()).toBeVisible();
    await page.screenshot({ path: 'test-results/asistente-paso2.png' });

    // Paso 3: intentar seguir sin elegir muestra qué falta; con todo elegido, avanza.
    await dialogo.getByRole('button', { name: /Siguiente/ }).click();
    await expect(dialogo.getByRole('heading', { name: 'Límites y herramientas', level: 2 })).toBeFocused();
    await dialogo.getByRole('button', { name: /Siguiente/ }).click();
    await expect(dialogo.getByRole('alert').filter({ hasText: 'Elige la temperatura' })).toBeVisible();
    // Al fallar, el foco va al primer campo con error, no se queda en el botón.
    await expect(dialogo.getByLabel('Temperatura', { exact: true })).toBeFocused();

    await dialogo.getByLabel('Temperatura', { exact: true }).selectOption('0.2');
    await dialogo.getByLabel('Largo máximo de cada respuesta').selectOption('1024');
    await dialogo.getByLabel('Pasos de herramientas por turno').selectOption('8');
    await dialogo.getByLabel('Tope diario por usuario').selectOption('5');
    await dialogo.getByLabel('Tope diario global').selectOption('10');
    await dialogo.getByLabel('Aviso al llegar al').selectOption('0.8');
    await expect(dialogo.getByText(/aviso al llegar a USD 4/)).toBeVisible();
    await dialogo.getByLabel('Tope por movimiento').selectOption('20000000');
    await dialogo.getByLabel('Tope por lote').selectOption('50000000');
    await dialogo.getByRole('checkbox', { name: /Buscar cotizaciones/ }).check();
    await dialogo.getByRole('checkbox', { name: /Registrar movimiento de caja/ }).check();
    await page.screenshot({ path: 'test-results/asistente-paso3.png' });

    // Paso 4: la revisión muestra el resumen y guarda.
    await dialogo.getByRole('button', { name: /Siguiente/ }).click();
    await expect(dialogo.getByRole('heading', { name: 'Revisar y activar', level: 2 })).toBeFocused();
    await expect(dialogo.getByText('Todo listo. Al guardar, el asistente queda activo para tu equipo.')).toBeVisible();
    await expect(dialogo.getByText('2 habilitadas')).toBeVisible();
    await dialogo.getByRole('button', { name: 'Guardar y activar asistente' }).click();

    await expect(dialogo.getByRole('heading', { name: 'El asistente está activo' })).toBeVisible();
    const guardado = estado.cuerpos.find((c) => c.ruta === 'configuracion');
    expect(guardado).toMatchObject({
      proveedor: 'openrouter',
      modelo: 'meta/llama-gratis:free',
      temperatura: 0.2,
      maxTokensRespuesta: 1024,
      pasosMaximos: 8,
      topeDiarioUsuarioUsd: 5,
      topeDiarioGlobalUsd: 10,
      alertaFraccion: 0.8,
      topesMovimientos: { movimientoPesos: 20000000, lotePesos: 50000000 },
      herramientasHabilitadas: ['cotizacion.buscar', 'caja.registrar'],
    });

    // Chat: ahora sí deja escribir y responde.
    await dialogo.getByRole('button', { name: 'Ir al chat' }).click();
    const mensaje = dialogo.getByRole('textbox', { name: 'Mensaje para el asistente' });
    await expect(dialogo.getByText('Listo para responder')).toBeVisible();
    await mensaje.fill('¿Qué cotizaciones tengo?');
    await mensaje.press('Enter');
    await expect(dialogo.getByText('Hola, te ayudo con eso.')).toBeVisible();
    await page.screenshot({ path: 'test-results/asistente-chat-listo.png' });
  });

  test('el servidor rechaza el guardado: vuelve al paso que lo corrige', async ({ page }) => {
    const estado = estadoInicial();
    estado.claves.push({ id: 'k0', proveedor: 'openrouter', etiqueta: 'Principal', ultimos4: '7890', estado: 'activa', orden: 1 });
    await mockAsistente(page, estado);
    await abrirAsistente(page);
    const dialogo = page.getByRole('dialog');
    // Con clave guardada, el asistente abre directo en el paso de modelo (primer paso incompleto).
    await dialogo.getByRole('button', { name: 'Configuración' }).click();
    await expect(dialogo.getByRole('heading', { name: 'Modelo', level: 2 })).toBeVisible();
    await dialogo.getByRole('radio', { name: /Llama gratis/ }).check();
    await dialogo.getByRole('button', { name: /Siguiente/ }).click();
    await dialogo.getByLabel('Temperatura', { exact: true }).selectOption('0.2');
    await dialogo.getByLabel('Largo máximo de cada respuesta').selectOption('1024');
    await dialogo.getByLabel('Pasos de herramientas por turno').selectOption('8');
    await dialogo.getByLabel('Tope diario por usuario').selectOption('5');
    await dialogo.getByLabel('Tope diario global').selectOption('10');
    await dialogo.getByLabel('Aviso al llegar al').selectOption('0.8');
    await dialogo.getByLabel('Tope por movimiento').selectOption('20000000');
    await dialogo.getByLabel('Tope por lote').selectOption('50000000');
    await dialogo.getByRole('button', { name: /Siguiente/ }).click();
    // La clave desaparece justo antes de guardar: el servidor responde 409 y la UI lleva al paso de proveedor.
    estado.claves = [];
    await dialogo.getByRole('button', { name: 'Guardar y activar asistente' }).click();
    await expect(dialogo.getByRole('alert').filter({ hasText: 'Agrega una clave activa de OpenRouter' })).toBeVisible();
    await expect(dialogo.getByRole('heading', { name: 'Proveedor y clave', level: 2 })).toBeFocused();
  });
});

'use client';

import { useCallback, useEffect, useState } from 'react';
import { llamarAsistente } from './api';
import { aCuerpo, FORMULARIO_VACIO, type FormularioConfiguracion, type ModeloLista } from './configuracion-formulario';
import type { ClaveUI } from './configuracion-pasos';
import type { HerramientaHabilitable } from './herramientas';

/** Forma de GET /api/asistente/configuracion (solo admin). Las claves nunca vuelven en claro. */
interface ConfiguracionVista {
  modelo: { proveedor: string; modelo: string } | null;
  temperatura: number | null;
  maxTokensRespuesta: number | null;
  pasosMaximos: number | null;
  herramientasHabilitadas: string[];
  topes: { usuarioDiaUsd: number; globalDiaUsd: number; alertaFraccion: number } | null;
  topesMovimientos: { movimientoPesos: number; lotePesos: number } | null;
  claves: ClaveUI[];
  herramientasDisponibles: HerramientaHabilitable[];
}

export type ResultadoPrueba = { resultado: 'valida' | 'invalida' | 'no_concluyente'; mensaje: string };

/** Carga, edita y guarda la configuración. Una sola fuente de verdad para todos los pasos. */
export function useConfiguracionAsistente(activo: boolean) {
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [formulario, setFormulario] = useState<FormularioConfiguracion>(FORMULARIO_VACIO);
  const [claves, setClaves] = useState<ClaveUI[]>([]);
  const [herramientas, setHerramientas] = useState<HerramientaHabilitable[]>([]);
  const [modelos, setModelos] = useState<ModeloLista[] | null>(null);
  const [avisoModelos, setAvisoModelos] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setErrorCarga(null);
    const [config, catalogo] = await Promise.all([
      llamarAsistente<{ configuracion: ConfiguracionVista }>('/api/asistente/configuracion'),
      llamarAsistente<{ modelos: ModeloLista[] }>('/api/asistente/proveedores/openrouter/modelos'),
    ]);
    if (!config.ok) {
      setErrorCarga(config.data.error ?? 'No se pudo cargar la configuración.');
      setCargando(false);
      return;
    }
    const c = config.data.configuracion;
    setClaves(c.claves);
    setHerramientas(c.herramientasDisponibles);
    setFormulario({
      proveedor: c.modelo?.proveedor ?? 'openrouter',
      modelo: c.modelo?.modelo ?? '',
      temperatura: c.temperatura === null ? '' : String(c.temperatura),
      maxTokensRespuesta: c.maxTokensRespuesta === null ? '' : String(c.maxTokensRespuesta),
      pasosMaximos: c.pasosMaximos === null ? '' : String(c.pasosMaximos),
      topeDiarioUsuarioUsd: c.topes ? String(c.topes.usuarioDiaUsd) : '',
      topeDiarioGlobalUsd: c.topes ? String(c.topes.globalDiaUsd) : '',
      alertaFraccion: c.topes ? String(c.topes.alertaFraccion) : '',
      topesMovimientoPesos: c.topesMovimientos ? String(c.topesMovimientos.movimientoPesos) : '',
      topesLotePesos: c.topesMovimientos ? String(c.topesMovimientos.lotePesos) : '',
      herramientasHabilitadas: c.herramientasHabilitadas,
    });
    // Con caché previa el servidor devuelve la última lista; se marca como no actualizada.
    if (catalogo.ok) {
      setModelos(catalogo.data.modelos ?? []);
      setAvisoModelos(null);
    } else {
      const ultima = catalogo.data.modelos ?? [];
      setModelos(ultima.length > 0 ? ultima : null);
      setAvisoModelos(catalogo.data.error ?? 'No se pudo cargar el catálogo de modelos.');
    }
    setCargando(false);
  }, []);

  useEffect(() => {
    if (activo) void cargar();
  }, [activo, cargar]);

  const cambiar = useCallback((cambios: Partial<FormularioConfiguracion>) => {
    setFormulario((previo) => ({ ...previo, ...cambios }));
  }, []);

  /** Guarda todo. Devuelve el error del servidor para que el asistente lleve al paso que falla. */
  const guardar = useCallback(async (): Promise<{ ok: true } | { ok: false; error: string }> => {
    setGuardando(true);
    const r = await llamarAsistente<{ ok: boolean }>('/api/asistente/configuracion', {
      method: 'PUT',
      body: JSON.stringify(aCuerpo(formulario)),
    });
    setGuardando(false);
    if (!r.ok) return { ok: false, error: r.data.error ?? 'No se pudo guardar la configuración.' };
    await cargar();
    return { ok: true };
  }, [formulario, cargar]);

  /** Prueba una clave con el proveedor. No la guarda. */
  const probarClave = useCallback(async (clave: string): Promise<ResultadoPrueba | { error: string }> => {
    const r = await llamarAsistente<{ resultado: ResultadoPrueba['resultado']; mensaje: string }>('/api/asistente/claves/probar', {
      method: 'POST',
      body: JSON.stringify({ proveedor: 'openrouter', clave }),
    });
    if (!r.ok) return { error: r.data.error ?? 'No se pudo probar la clave.' };
    return { resultado: r.data.resultado, mensaje: r.data.mensaje };
  }, []);

  const agregarClave = useCallback(
    async (etiqueta: string, clave: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const r = await llamarAsistente<{ clave: unknown }>('/api/asistente/claves', {
        method: 'POST',
        body: JSON.stringify({ proveedor: 'openrouter', etiqueta, clave }),
      });
      if (!r.ok) return { ok: false, error: r.data.error ?? 'No se pudo guardar la clave.' };
      await cargar();
      return { ok: true };
    },
    [cargar],
  );

  const eliminarClave = useCallback(
    async (id: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const r = await llamarAsistente<{ ok: boolean }>(`/api/asistente/claves?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!r.ok) return { ok: false, error: r.data.error ?? 'No se pudo eliminar la clave.' };
      await cargar();
      return { ok: true };
    },
    [cargar],
  );

  return {
    cargando,
    errorCarga,
    formulario,
    claves,
    herramientas,
    modelos,
    avisoModelos,
    guardando,
    cambiar,
    guardar,
    probarClave,
    agregarClave,
    eliminarClave,
    recargar: cargar,
  };
}

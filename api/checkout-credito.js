/**
 * API privada de Checkout Pro para el portal de clientes (Vercel).
 * El navegador solo envia un credito_id. No recibe claves ni elige SOFOM,
 * cuenta receptora, monto o configuracion de Mercado Pago.
 * NO activar MP_PORTAL_CHECKOUT_ENABLED hasta verificar el circuito financiero.
 */
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOFOMES = Object.freeze({
  '22cb6baf-0292-4ee3-80cd-3dc8f1fdfe37': 'TRISAL',
  '8499e8a3-9259-4ab0-b7c3-921c155eccdf': 'AB7'
});
function idempotenciaDeCuota(sofomId, creditoId, cuotaId, secreto) {
  // UUID determinista, privado y distinto por SOFOM/credito/cuota.
  const hex = createHmac('sha256', secreto)
    .update(`${sofomId}:${creditoId}:${cuotaId}`)
    .digest('hex');
  const s = hex.slice(0, 32).split('');
  s[12] = '4';
  s[16] = '8'; // RFC 4122 variant
  return `${s.slice(0,8).join('')}-${s.slice(8,12).join('')}-${s.slice(12,16).join('')}-${s.slice(16,20).join('')}-${s.slice(20,32).join('')}`;
}
function error(res, status, codigo, mensaje) {
  return res.status(status).json({ ok: false, codigo, mensaje });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return error(res, 405, 'METHOD_NOT_ALLOWED', 'Metodo no permitido');
  if (process.env.MP_PORTAL_CHECKOUT_ENABLED !== 'true') {
    return error(res, 503, 'PAYMENTS_DISABLED', 'El pago electronico no esta habilitado.');
  }
  const base = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const internalKey = process.env.MP_ORDENES_INTERNAL_KEY;
  if (!base || !serviceKey || !internalKey || internalKey.length < 32) {
    return error(res, 503, 'SERVER_CONFIGURATION_MISSING', 'Integracion en preparacion.');
  }
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!token) return error(res, 401, 'LOGIN_REQUIRED', 'Inicia sesion.');
  const creditoId = req.body?.credito_id;
  if (typeof creditoId !== 'string' || !UUID.test(creditoId)) {
    return error(res, 400, 'INVALID_CREDIT', 'Credito invalido.');
  }
  const admin = createClient(base, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  try {
    const { data: identidad, error: errorAuth } = await admin.auth.getUser(token);
    if (errorAuth || !identidad?.user?.id) return error(res, 401, 'INVALID_SESSION', 'Sesion no valida.');

    const { data: credito, error: errorCredito } = await admin.from('Creditos')
      .select('id,aplicacion_id,sofom_id,motor_financiero_version,estado,fecha_dispersion')
      .eq('id', creditoId).maybeSingle();
    if (errorCredito || !credito) return error(res, 404, 'CREDIT_NOT_FOUND', 'Credito no disponible.');

    const { data: aplicacion, error: errorApp } = await admin.from('Aplicaciones')
      .select('id,user_id,sofom_id')
      .eq('id', credito.aplicacion_id).eq('user_id', identidad.user.id).maybeSingle();
    if (errorApp || !aplicacion || aplicacion.sofom_id !== credito.sofom_id) {
      // Evitar revelar si existe el credito de otra persona/SOFOM.
      return error(res, 404, 'CREDIT_NOT_FOUND', 'Credito no disponible.');
    }
    if (credito.motor_financiero_version !== 2 || !['ACTIVE', 'PAST_DUE'].includes(credito.estado) || !credito.fecha_dispersion) {
      return error(res, 409, 'CREDIT_NOT_PAYABLE', 'Este credito no esta habilitado para pago electronico.');
    }

    const codigo = SOFOMES[credito.sofom_id];
    if (!codigo) return error(res, 409, 'SOFOM_NOT_CONFIGURED', 'Institucion no configurada.');
    // Cada SOFOM requiere su propio config_id; nunca usar el de TRISAL para AB7.
    const configId = process.env[`MP_CONFIG_ID_${codigo}_PRODUCCION`];
    if (!configId || !UUID.test(configId)) {
      return error(res, 503, 'PROVIDER_NOT_CONFIGURED', 'Cuenta receptora no configurada para esta institucion.');
    }

    const { data: cuotas, error: errorCuotas } = await admin.from('CalendarioPagos')
      .select('id,numero_pago,pago_total,monto_pagado,interes_moratorio,iva_interes_moratorio')
      .eq('credito_id', credito.id).order('numero_pago', { ascending: true });
    if (errorCuotas || !cuotas) return error(res, 503, 'QUOTE_UNAVAILABLE', 'No es posible calcular la cuota.');
    const cuota = cuotas.find(c => Number(c.monto_pagado || 0) < Number(c.pago_total || 0));
    if (!cuota) return error(res, 409, 'NO_PENDING_INSTALLMENTS', 'No hay cuotas pendientes.');
    if (Number(cuota.monto_pagado || 0) !== 0 || Number(cuota.interes_moratorio || 0) !== 0 || Number(cuota.iva_interes_moratorio || 0) !== 0) {
      return error(res, 409, 'SPECIAL_QUOTE_REQUIRED', 'La cuota requiere cotizacion de Cobranza.');
    }
    const monto = Number(cuota.pago_total);
    if (!Number.isFinite(monto) || monto <= 0 || Math.abs(Math.round(monto * 100) - monto * 100) > 1e-6) {
      return error(res, 409, 'INVALID_QUOTE', 'Monto de cuota no valido.');
    }
    const clave = idempotenciaDeCuota(credito.sofom_id, credito.id, cuota.id, internalKey);
    const { data: reserva, error: errorReserva } = await admin.rpc('saas_reservar_orden_pago_v2', {
      p_sofom_id: credito.sofom_id,
      p_credito_id: credito.id,
      p_config_id: configId,
      p_clave_idempotencia: clave,
      p_monto_cotizado: monto
    });
    if (errorReserva) {
      console.error('MP_PORTAL_RESERVE_ERROR', { code: errorReserva.code });
      return error(res, 409, 'ORDER_RESERVATION_FAILED', 'No se pudo preparar el pago.');
    }
    if (!reserva?.ok) {
      return error(res, 409, reserva?.motivo === 'ORDER_ALREADY_OPEN' ? 'ORDER_ALREADY_OPEN' : 'ORDER_NOT_AVAILABLE',
        'Hay un pago pendiente o la cuenta receptora todavia no esta habilitada.');
    }

    const respuesta = await fetch(`${base}/functions/v1/mercadopago-crear-orden-v2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-order-key': internalKey },
      body: JSON.stringify({ orden_id: reserva.orden_id }),
      redirect: 'error',
      signal: AbortSignal.timeout(15000)
    });
    const salida = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok || salida.ok !== true || typeof salida.checkout_url !== 'string') {
      return error(res, 503, 'CHECKOUT_NOT_AVAILABLE', 'Checkout pendiente de habilitacion o conciliacion. No repitas el pago.');
    }
    const url = new URL(salida.checkout_url);
    if (url.protocol !== 'https:' || !/(^|\.)mercadopago\.com\.mx$/i.test(url.hostname)) {
      return error(res, 502, 'CHECKOUT_URL_INVALID', 'Enlace de pago invalido.');
    }
    return res.status(200).json({ ok: true, checkout_url: url.href, orden_id: reserva.orden_id });
  } catch (e) {
    console.error('MP_PORTAL_CHECKOUT_ERROR', { name: e?.name || 'Error' });
    return error(res, 503, 'CHECKOUT_UNAVAILABLE', 'Servicio temporalmente no disponible.');
  }
}

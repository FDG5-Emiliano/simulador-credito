import { useState } from 'react';
import { supabase } from '../lib/supabase';

const peso = (valor) => Number(valor || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

// El portal JAMAS recibe credenciales de Mercado Pago ni de service_role.
// La disponibilidad se determina tambien en el backend, aunque se muestre el boton.
export default function PagoMercadoPago({ credito, proximoPago, actualizarCredito }) {
  const [procesando, setProcesando] = useState(false);
  const [actualizando, setActualizando] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const pendiente = Math.max(0, Number(proximoPago?.pago_total || 0) - Number(proximoPago?.monto_pagado || 0));
  const disponibleEnInterfaz = import.meta.env.VITE_MP_CHECKOUT_VISIBLE === 'true';
  const creditoVigente = ['ACTIVE', 'PAST_DUE'].includes(String(credito?.estado || '').toUpperCase());
  const puedeSolicitar = disponibleEnInterfaz && creditoVigente && pendiente > 0 && credito?.id && proximoPago?.id;

  async function pagar() {
    if (!puedeSolicitar || procesando) return;
    setProcesando(true); setError(''); setMensaje('');
    try {
      const { data: { session }, error: errorSesion } = await supabase.auth.getSession();
      if (errorSesion || !session?.access_token) throw new Error('Inicia sesión para pagar tu crédito.');
      const respuesta = await fetch('/api/checkout-credito', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ credito_id: credito.id })
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok || cuerpo?.ok !== true) {
        if (cuerpo.codigo === 'PAYMENTS_DISABLED') throw new Error('Los pagos electrónicos todavía no están habilitados para este crédito.');
        if (cuerpo.codigo === 'ORDER_ALREADY_OPEN') throw new Error('Ya existe un checkout pendiente. Actualiza el estado de tu crédito antes de intentar otro pago.');
        throw new Error(cuerpo.mensaje || 'No pudimos preparar el pago. No se ha realizado ningún cargo.');
      }
      const enlace = new URL(cuerpo.checkout_url);
      if (enlace.protocol !== 'https:' || !/(^|\.)mercadopago\.com\.mx$/i.test(enlace.hostname)) {
        throw new Error('El proveedor devolvió un enlace no permitido.');
      }
      window.location.assign(enlace.href);
    } catch (e) {
      setError(e.message || 'No fue posible iniciar el pago.');
      setProcesando(false);
    }
  }

  async function actualizar() {
    if (actualizando) return;
    setActualizando(true); setError('');
    try {
      await actualizarCredito?.();
      setMensaje('Información actualizada. Una operación puede tardar en aparecer mientras el proveedor confirma su acreditación.');
    } catch {
      setError('No se pudo actualizar el crédito. Vuelve a intentarlo.');
    } finally {
      setActualizando(false);
    }
  }

  return (
    <div className="card" style={{ marginTop: 20, padding: 20, border: '1px solid #dce3ed', borderRadius: 14 }}>
      <h3 style={{ marginTop: 0 }}>Pagar mensualidad</h3>
      {proximoPago ? (
        <>
          <p>Cuota #{proximoPago.numero_pago} · Importe pendiente: <strong>{peso(pendiente)}</strong></p>
          <p style={{ fontSize: 13, color: '#64748b' }}>El pago se reflejará cuando Mercado Pago confirme la acreditación y nuestro motor financiero V2 lo aplique. No hagas un segundo pago mientras el primero esté pendiente.</p>
          <button type="button" className="primaryButton" onClick={pagar} disabled={!puedeSolicitar || procesando}>
            {procesando ? 'Preparando pago…' : disponibleEnInterfaz ? 'Pagar con Mercado Pago' : 'Mercado Pago · Próximamente'}
          </button>
          {!disponibleEnInterfaz && <p style={{ fontSize: 12, color: '#64748b' }}>El pago electrónico aún no está habilitado por la institución.</p>}
        </>
      ) : <p>No tienes mensualidades pendientes.</p>}
      <button type="button" className="smallSecondaryButton" style={{ marginLeft: 10 }} onClick={actualizar} disabled={actualizando}>
        {actualizando ? 'Actualizando…' : 'Actualizar estado de pagos'}
      </button>
      {mensaje && <p role="status" style={{ color: '#166534' }}>{mensaje}</p>}
      {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}
    </div>
  );
}

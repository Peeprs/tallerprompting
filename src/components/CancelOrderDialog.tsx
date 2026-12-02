// Actor: ADMINISTRADOR cancela una orden abierta.
// Confirmación de cancelación con motivo obligatorio. Técnica: modal propio y refresco tras la mutación.
import { useState } from 'react';
import { ordersApi, type OrderRow } from '../api/ordersApi';
import type { Notice } from '../types';
import { Icon } from './Icon';

interface Props {
  order: OrderRow;
  onClose: () => void;
  onCancelled: (order: OrderRow) => void;
  onNotice: (notice: Notice) => void;
}

export function CancelOrderDialog({ order, onClose, onCancelled, onNotice }: Props) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);

  const submit = async () => {
    if (!reason.trim()) {
      onNotice({ kind: 'error', title: 'Falta el motivo', message: 'Describe por qué se cancela la orden.' });
      return;
    }
    setPending(true);
    try {
      const updated = await ordersApi.cancel(order.id, reason.trim());
      onNotice({ kind: 'success', title: 'Orden cancelada', message: `La orden ${order.folio} quedó cancelada.` });
      onCancelled(updated);
    } catch {
      onNotice({ kind: 'error', title: 'No se pudo cancelar', message: 'Solo el administrador cancela órdenes abiertas.' });
    } finally { setPending(false); }
  };

  return <div className="modalBackdrop"><section className="recordDialog cancelDialog" role="dialog" aria-modal="true" aria-labelledby="cancelOrderTitle">
    <button className="iconButton" type="button" aria-label="Cerrar cancelación" onClick={onClose}><Icon name="close" /></button>
    <header><p className="eyebrow">Cancelación</p><h2 id="cancelOrderTitle">Cancelar {order.folio}</h2><p>La orden se cerrará y el vehículo quedará liberado. Esta acción no se puede deshacer.</p></header>
    <label className="field"><span className="fieldLabel">Motivo de cancelación</span><textarea className="selectInput" rows={3} maxLength={280} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Describe el motivo de la cancelación." autoFocus /></label>
    <p className="hint">{reason.length}/280 caracteres.</p>
    <div className="orderActions"><button type="button" className="textButton" onClick={onClose}>Volver</button><button type="button" className="primaryButton dangerButton" disabled={pending || !reason.trim()} onClick={() => void submit()}>{pending ? 'Cancelando…' : 'Confirmar cancelación'}</button></div>
  </section></div>;
}

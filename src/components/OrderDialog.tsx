// Actor: RECEPCIONISTA registra la recepción de un vehículo.
// Alta de orden. Técnica: cliente y vehículo ligados, folio automático y evidencia obligatoria.
import { useEffect, useState } from 'react';
import { ordersApi } from '../api/ordersApi';
import { recordsApi, type ClientItem, type ClientVehicle } from '../api/recordsApi';
import type { Notice } from '../types';
import { Icon } from './Icon';

const today = () => new Date().toISOString().slice(0, 10);

export function OrderDialog({ onClose, onSaved, onNotice }: { onClose: () => void; onSaved: () => void; onNotice: (notice: Notice) => void }) {
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [vehicles, setVehicles] = useState<ClientVehicle[]>([]);
  const [clientId, setClientId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [mileage, setMileage] = useState('');
  const [fuel, setFuel] = useState(50);
  const [symptoms, setSymptoms] = useState('');
  const [entryDate, setEntryDate] = useState(today());
  const [exitDate, setExitDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);

  // Carga clientes activos en todas las páginas autorizadas.
  useEffect(() => {
    void (async () => {
      try {
        const first = await recordsApi.listClients(1, 50, true);
        const rest = await Promise.all(Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) => recordsApi.listClients(index + 2, 50, true)));
        setClients([...first.content, ...rest.flatMap((page) => page.content)]);
      } catch {
        onNotice({ kind: 'error', title: 'Sin clientes', message: 'No se pudieron cargar los clientes activos.' });
      }
    })();
  }, [onNotice]);

  // Carga los vehículos asociados al cliente elegido.
  useEffect(() => {
    setVehicleId('');
    setVehicles([]);
    if (!clientId) return;
    void recordsApi.listClientVehicles(clientId)
      .then(setVehicles)
      .catch(() => onNotice({ kind: 'error', title: 'Sin vehículos', message: 'No se pudieron cargar los vehículos del cliente.' }));
  }, [clientId, onNotice]);

  const submit = async () => {
    if (!clientId || !vehicleId) { onNotice({ kind: 'error', title: 'Datos incompletos', message: 'Elige el cliente y su vehículo.' }); return; }
    if (!confirmed) { onNotice({ kind: 'error', title: 'Falta confirmar', message: 'Confirma la orden de entrada antes de generarla.' }); return; }
    if (!files.length) { onNotice({ kind: 'error', title: 'Falta evidencia', message: 'Adjunta al menos una fotografía del vehículo.' }); return; }
    setPending(true);
    try {
      await ordersApi.create({
        clientId, vehicleId, mileageKm: mileage.trim() === '' ? null : Number(mileage), fuelPercent: fuel,
        symptoms: symptoms.trim(), entryDate, exitDate: exitDate || null, orderConfirmed: confirmed
      }, files);
      onNotice({ kind: 'success', title: 'Orden generada', message: 'La recepción quedó registrada con su folio.' });
      onSaved();
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      const message = code === 'ALREADY_EXISTS' ? 'El vehículo ya tiene una orden activa.' : 'Revisa los datos; el vehículo debe estar asociado al cliente y activo.';
      onNotice({ kind: 'error', title: 'No se pudo crear la orden', message });
    } finally { setPending(false); }
  };

  return <div className="modalBackdrop"><section className="recordDialog orderDialog" role="dialog" aria-modal="true" aria-labelledby="orderDialogTitle">
    <button className="iconButton" type="button" aria-label="Cerrar alta de orden" onClick={onClose}><Icon name="close" /></button>
    <header><p className="eyebrow">Recepción</p><h2 id="orderDialogTitle">Nueva orden de taller</h2><p>El folio se genera automáticamente al confirmar la entrada.</p></header>
    <div className="formRow">
      <label className="field"><span className="fieldLabel">Cliente</span><select className="selectInput" value={clientId} onChange={(event) => setClientId(event.target.value)}><option value="">Elige un cliente…</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
      <label className="field"><span className="fieldLabel">Vehículo</span><select className="selectInput" value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} disabled={!clientId}><option value="">{clientId ? (vehicles.length ? 'Elige el vehículo…' : 'Sin vehículos asociados') : 'Primero elige un cliente'}</option>{vehicles.map((vehicle) => <option key={vehicle.vehicleId} value={vehicle.vehicleId}>{vehicle.plate} · {vehicle.brand} {vehicle.model}</option>)}</select></label>
    </div>
    <div className="formRow">
      <label className="field"><span className="fieldLabel">Kilometraje (km)</span><input className="selectInput" type="number" min={0} value={mileage} onChange={(event) => setMileage(event.target.value)} placeholder="Ej. 128500" /></label>
      <label className="field"><span className="fieldLabel">Combustible: {fuel}%</span><input type="range" min={0} max={100} step={5} value={fuel} onChange={(event) => setFuel(Number(event.target.value))} /></label>
    </div>
    <label className="field"><span className="fieldLabel">Síntomas reportados</span><textarea className="selectInput" rows={3} maxLength={1200} value={symptoms} onChange={(event) => setSymptoms(event.target.value)} placeholder="Describe lo que reporta el cliente." /></label>
    <div className="formRow">
      <label className="field"><span className="fieldLabel">Fecha de entrada</span><input className="selectInput" type="date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} /></label>
      <label className="field"><span className="fieldLabel">Fecha de salida estimada</span><input className="selectInput" type="date" min={entryDate} value={exitDate} onChange={(event) => setExitDate(event.target.value)} /></label>
    </div>
    <label className="field"><span className="fieldLabel">Evidencia fotográfica (máx. 6, 15 MB c/u)</span><input className="selectInput" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 6))} /></label>
    {files.length > 0 && <p className="hint">{files.length} archivo(s): {files.map((file) => file.name).join(', ')}</p>}
    <label className="checkboxRow"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>Confirmo la orden de entrada con los datos del cliente y del vehículo.</span></label>
    <div className="orderActions"><button type="button" className="textButton" onClick={onClose}>Cancelar</button><button type="button" className="primaryButton" disabled={pending} onClick={() => void submit()}>{pending ? 'Generando…' : 'Generar orden'}</button></div>
  </section></div>;
}

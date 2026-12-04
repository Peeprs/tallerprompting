import { ImageDropzone } from './ImageDropzone';
import { SearchableSelect } from './SearchableSelect';
// Actor: RECEPCIONISTA registra la recepción de un vehículo.
// Alta de orden. Técnica: cliente y vehículo ligados, folio automático y evidencia obligatoria.
import { useEffect, useState } from 'react';
import { ordersApi, type OrderRow } from '../api/ordersApi';
import { recordsApi, type ClientItem, type ClientVehicle } from '../api/recordsApi';
import type { Notice } from '../types';
import { Icon } from './Icon';

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const MAX_FILES = 6;
const MB = 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function OrderDialog({ onClose, onSaved, onNotice }: { onClose: () => void; onSaved: (order: OrderRow) => void; onNotice: (notice: Notice) => void }) {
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
  const [validation, setValidation] = useState('');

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
    let active = true;
    void recordsApi.listClientVehicles(clientId)
      .then((rows) => { if (active) setVehicles(rows); })
      .catch(() => { if (active) onNotice({ kind: 'error', title: 'Sin vehículos', message: 'No se pudieron cargar los vehículos del cliente.' }); });
    return () => { active = false; };
  }, [clientId, onNotice]);

  const submit = async () => {
    if (!clientId || !vehicleId) { setValidation('Elige el cliente y su vehículo.'); return; }
    if (!symptoms.trim()) { setValidation('Describe los síntomas reportados.'); return; }
    if (mileage !== '' && (!Number.isInteger(Number(mileage)) || Number(mileage) < 0 || Number(mileage) > 2147483647)) {
      setValidation('Ingresa un kilometraje entero entre 0 y 2,147,483,647 km.');
      return;
    }
    if (!entryDate || (exitDate && exitDate < entryDate)) { setValidation('Revisa la fecha de entrada y la fecha de salida estimada.'); return; }
    if (!files.length) { setValidation('Adjunta al menos una imagen del vehículo.'); return; }
    if (!confirmed) { setValidation('Confirma los datos de entrada antes de generar la orden.'); return; }
    setValidation('');
    setPending(true);
    try {
      const order = await ordersApi.create({
        clientId, vehicleId, mileageKm: mileage.trim() === '' ? null : Number(mileage), fuelPercent: fuel,
        symptoms: symptoms.trim(), entryDate, exitDate: exitDate || null, orderConfirmed: confirmed
      }, files);
      onNotice({ kind: 'success', title: 'Orden generada', message: 'La recepción quedó registrada con su folio.' });
      onSaved(order);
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
      <SearchableSelect id="orderClient" label="Cliente" value={clientId} onChange={setClientId}
        options={clients.map((client) => ({ value: client.id, label: client.name }))} placeholder="Busca un cliente…" />
      <SearchableSelect id="orderVehicle" label="Vehículo" value={vehicleId} onChange={setVehicleId}
        options={vehicles.map((vehicle) => ({ value: vehicle.vehicleId, label: `${vehicle.plate} · ${vehicle.brand} ${vehicle.model}` }))}
        disabled={!clientId} placeholder={clientId ? 'Busca por placa o modelo…' : 'Primero elige un cliente'}
        emptyLabel={vehicles.length ? 'Sin coincidencias.' : 'Sin vehículos asociados.'} />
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
    <ImageDropzone label="Evidencia fotográfica" hint="Hasta 6 imágenes, 15 MB cada una y 45 MB en total"
      multiple disabled={pending} onFiles={(selected) => {
        if (selected.length > MAX_FILES || selected.some((file) => !IMAGE_TYPES.includes(file.type) || file.size > 15 * MB)
          || selected.reduce((total, file) => total + file.size, 0) > 45 * MB) {
          setValidation('Elige hasta 6 imágenes PNG, JPG o WebP, de hasta 15 MB cada una y 45 MB en total.');
          return;
        }
        setFiles(selected);
        setValidation('');
      }} />
    {files.length > 0 && <div className="orderFileList">
      <p className="hint">{files.length} archivo(s): {files.map((file) => file.name).join(', ')}</p>
      <button type="button" className="textButton" onClick={() => setFiles([])}>Quitar selección</button>
    </div>}
    <label className="checkboxRow"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>Confirmo la orden de entrada con los datos del cliente y del vehículo.</span></label>
    {validation && <p className="fieldError" role="alert">{validation}</p>}
    <div className="orderActions"><button type="button" className="textButton" onClick={onClose}>Cancelar</button><button type="button" className="primaryButton" disabled={pending} onClick={() => void submit()}>{pending ? 'Generando…' : 'Generar orden'}</button></div>
  </section></div>;
}

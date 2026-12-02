// Actor: RECEPCIONISTA captura la firma del cliente o del negocio.
// Lienzo de firma. Técnica: pointer events + PNG data URL, sin dependencias externas.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface Props {
  label: string;
  value: string | null;
  onChange: (dataUrl: string | null) => void;
}

export function SignaturePad({ label, value, onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  // Ajusta el lienzo al ancho disponible y a la densidad de pantalla.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.parentElement?.clientWidth ?? 320;
    canvas.width = width * ratio;
    canvas.height = 120 * ratio;
    canvas.style.width = `${width}px`;
    canvas.style.height = '120px';
    const context = canvas.getContext('2d');
    if (context) {
      context.scale(ratio, ratio);
      context.lineWidth = 2;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.strokeStyle = '#12312a';
    }
  }, []);

  // Limpia el lienzo cuando el formulario reinicia el valor.
  useEffect(() => {
    if (value !== null) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  }, [value]);

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const start = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const context = event.currentTarget.getContext('2d');
    if (!context) return;
    const { x, y } = point(event);
    context.beginPath();
    context.moveTo(x, y);
    drawing.current = true;
    setHasInk(true);
  };

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const context = event.currentTarget.getContext('2d');
    if (!context) return;
    const { x, y } = point(event);
    context.lineTo(x, y);
    context.stroke();
  };

  const finish = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(event.currentTarget.toDataURL('image/png'));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    onChange(null);
  };

  return <div className="signatureBlock">
    <div className="signatureHeader"><span className="fieldLabel">{label}</span><button type="button" className="textButton" onClick={clear} disabled={!hasInk}>Limpiar</button></div>
    <canvas ref={canvasRef} className="signaturePad" aria-label={label} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerLeave={finish} />
    <p className="hint">{hasInk ? 'Firma capturada.' : 'Dibuja la firma con el ratón o el dedo.'}</p>
  </div>;
}

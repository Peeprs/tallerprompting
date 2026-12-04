import { useId, useRef, useState } from 'react';
import { Icon } from './Icon';

interface Props {
  label: string;
  hint: string;
  onFiles: (files: File[]) => void;
  error?: string | null;
  multiple?: boolean;
  disabled?: boolean;
}

export function ImageDropzone({ label, hint, onFiles, error, multiple, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [dragging, setDragging] = useState(false);

  return <div className="imageDropzone">
    <button className={`dropzone${dragging ? ' dragging' : ''}${error ? ' hasError' : ''}`}
      type="button" disabled={disabled} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : `${id}-hint`}
      onClick={() => input.current?.click()}
      onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled && event.dataTransfer.files.length) onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <Icon name="image" size={25} />
      <strong>{label}</strong>
      <span>Arrastra aquí o elige {multiple ? 'archivos' : 'un archivo'}</span>
      <small id={`${id}-hint`}>{hint}</small>
    </button>
    <input ref={input} type="file" hidden accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
      multiple={multiple} disabled={disabled} aria-label={label}
      onChange={(event) => {
        if (event.target.files?.length) onFiles(Array.from(event.target.files));
        event.target.value = '';
      }} />
    {error && <p id={`${id}-error`} className="fieldError" role="alert">{error}</p>}
  </div>;
}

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

export function ImageDropzone(props: Props) {
  return <FileDropzone {...props} icon="image" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" />;
}

export function FileDropzone({ label, hint, onFiles, error, multiple, disabled, icon, accept }: Props & { icon: 'image' | 'file'; accept: string }) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [dragging, setDragging] = useState(false);

  return <div className="fileDropzone">
    <button className={`dropzone${dragging ? ' dragging' : ''}${error ? ' hasError' : ''}`}
      type="button" disabled={disabled} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : `${id}-hint`}
      onClick={() => input.current?.click()}
      onDragOver={(event) => {
        event.preventDefault();
        const acceptsDrop = !disabled && event.dataTransfer.types.includes('Files');
        event.dataTransfer.dropEffect = acceptsDrop ? 'copy' : 'none';
        setDragging(acceptsDrop);
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled && event.dataTransfer.files.length) onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <Icon name={icon} size={25} />
      <strong>{label}</strong>
      <span>Arrastra aquí o elige {multiple ? 'archivos' : 'un archivo'}</span>
      <small id={`${id}-hint`}>{hint}</small>
    </button>
    <input ref={input} type="file" hidden accept={accept}
      multiple={multiple} disabled={disabled} aria-label={label}
      onChange={(event) => {
        if (event.target.files?.length) onFiles(Array.from(event.target.files));
        event.target.value = '';
      }} />
    {error && <p id={`${id}-error`} className="fieldError" role="alert">{error}</p>}
  </div>;
}

import { useEffect, useId, useState } from 'react';

interface Option { value: string; label: string; disabled?: boolean }

interface Props {
  id: string;
  label: string;
  value: string;
  options: readonly (string | Option)[];
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
  allowCustom?: boolean;
  disabled?: boolean;
  emptyLabel?: string;
  clearLabel?: string;
}

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function SearchableSelect({
  id, label, value, options, onChange, error, hint, placeholder,
  allowCustom = false, disabled = false, emptyLabel = 'Sin coincidencias.', clearLabel
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(-1);
  const listId = useId();
  const choices = options.map((option) => typeof option === 'string' ? { value: option, label: option, disabled: false } : option);
  const selected = choices.find((option) => option.value === value);
  const term = fold((allowCustom ? value : query).trim());
  const entries = clearLabel ? [{ value: '', label: clearLabel }, ...choices] : choices;
  const results = entries.filter((option) => fold(option.label).includes(term));
  const active = results[highlight];

  useEffect(() => {
    if (open && highlight >= 0) document.getElementById(`${listId}-${highlight}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, highlight, listId]);

  const choose = (option: Option) => {
    if (option.disabled) return;
    onChange(option.value);
    setOpen(false);
  };

  return <div className={`field searchableField ${error ? 'hasError' : ''}`}>
    <label htmlFor={id}>{label}</label>
    <div className="comboBox" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <div className="inputShell searchableInput">
        <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={open && !disabled}
          aria-controls={open && !disabled ? listId : undefined}
          aria-activedescendant={open && active ? `${listId}-${highlight}` : undefined}
          aria-describedby={error ? `${id}Error` : hint ? `${id}Hint` : undefined}
          aria-invalid={Boolean(error)} disabled={disabled} placeholder={placeholder}
          value={allowCustom ? value : open ? query : selected?.label ?? ''} autoComplete="off"
          onFocus={() => { setQuery(''); setHighlight(-1); setOpen(true); }}
          onClick={() => { if (!open) { setQuery(''); setHighlight(-1); setOpen(true); } }}
          onChange={(event) => {
            if (allowCustom) onChange(event.target.value);
            else setQuery(event.target.value);
            setHighlight(-1);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (!open) { setQuery(''); setHighlight(-1); setOpen(true); return; }
              const direction = event.key === 'ArrowDown' ? 1 : -1;
              for (let index = highlight < 0 && direction < 0 ? results.length - 1 : highlight + direction;
                index >= 0 && index < results.length; index += direction) {
                if (!results[index].disabled) { setHighlight(index); break; }
              }
            } else if (event.key === 'Enter' && open) {
              event.preventDefault();
              if (active) choose(active);
              else if (allowCustom) setOpen(false);
            }
          }}
        />
      </div>
      {open && !disabled && <ul id={listId} role="listbox" aria-label={label} className="searchResults comboList">
        {results.map((option, index) => <li id={`${listId}-${index}`} key={option.value} role="option"
          aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
          className={index === highlight ? 'highlighted' : undefined}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}>{option.label}</li>)}
        {!results.length && <li role="presentation" className="hint comboEmpty">{allowCustom ? 'Puedes escribirlo manualmente.' : emptyLabel}</li>}
      </ul>}
    </div>
    {error ? <small id={`${id}Error`} className="fieldError">{error}</small> : hint ? <small id={`${id}Hint`} className="fieldHint">{hint}</small> : null}
  </div>;
}

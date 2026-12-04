import { useEffect, useRef } from 'react';
import type { Notice } from '../types';
import { Icon } from './Icon';

export function NoticeModal({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  const confirmButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!notice) return;
    const previous = document.activeElement;
    confirmButton.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [notice]);
  if (!notice) return null;
  const icon = notice.kind === 'success' ? 'check' : notice.kind === 'error' ? 'close' : 'shield';
  return <div className="modalBackdrop" role="presentation">
    <section className={`noticeModal ${notice.kind}`} role="alertdialog" aria-modal="true" aria-labelledby="noticeTitle" aria-describedby="noticeMessage"
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
        if (event.key === 'Tab') {
          event.preventDefault();
          const buttons = event.currentTarget.querySelectorAll('button');
          (event.target === buttons[0] ? buttons[1] : buttons[0])?.focus();
        }
      }}>
      <button className="iconButton" onClick={onClose} aria-label="Cerrar mensaje"><Icon name="close" /></button>
      <div className="noticeIcon"><Icon name={icon} size={27} /></div>
      <h2 id="noticeTitle">{notice.title}</h2>
      <p id="noticeMessage">{notice.message}</p>
      <button ref={confirmButton} className="primaryButton" onClick={onClose}>Entendido</button>
    </section>
  </div>;
}

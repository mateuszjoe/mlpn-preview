import React, { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import './MatchDetailsDialog.css';

const outsideDialog = event => {
  if (event.target !== event.currentTarget) return false;
  const bounds = event.currentTarget.getBoundingClientRect();
  return event.clientX < bounds.left || event.clientX > bounds.right
    || event.clientY < bounds.top || event.clientY > bounds.bottom;
};

export default function MatchDetailsDialog({ title = 'Szczegóły meczu', darkMode = false, className = '', closeLabel = 'Zamknij szczegóły meczu', onClose, children }) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const backdropPress = useRef(false);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    const scrollStyles = [document.documentElement, document.body].map(element => ({
      element,
      value: element.style.getPropertyValue('overflow'),
      priority: element.style.getPropertyPriority('overflow'),
    }));
    scrollStyles.forEach(({ element }) => element.style.setProperty('overflow', 'hidden'));
    dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });

    return () => {
      if (dialog.open) dialog.close();
      scrollStyles.forEach(({ element, value, priority }) => {
        if (value) element.style.setProperty('overflow', value, priority);
        else element.style.removeProperty('overflow');
      });
      if (trigger?.isConnected && typeof trigger.focus === 'function') trigger.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`mlpn-match-dialog${darkMode ? ' is-dark' : ''}${className ? ` ${className}` : ''}`}
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => { backdropPress.current = outsideDialog(event); }}
      onClick={event => {
        if (backdropPress.current && outsideDialog(event)) onClose();
        backdropPress.current = false;
      }}
    >
      <div className="mlpn-match-dialog-header">
        <h2 id={titleId}>{title}</h2>
        <button ref={closeRef} type="button" className="mlpn-match-dialog-close" aria-label={closeLabel} onClick={onClose}>
          <X size={24} aria-hidden="true" />
        </button>
      </div>
      <div className="mlpn-match-dialog-body">{children}</div>
    </dialog>,
    document.body
  );
}

import { withAppBasePath } from '../lib/appPaths';
import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './MainNavigation.css';

function NavigationLink({ item, onNavigate, className, showIcon = false }) {
  const content = <>
    {showIcon && item.icon && <span className="mlpn-navigation__icon" aria-hidden="true">{item.icon}</span>}
    <span className="mlpn-navigation__label">{item.label}</span>
  </>;

  if (item.disabled) {
    return <span className={`${className} is-disabled`} role="link" aria-disabled="true" title={item.disabledReason}>
      {content}
      {item.disabledReason && <small className="mlpn-navigation__disabled-reason">{item.disabledReason}</small>}
    </span>;
  }

  return <a href={withAppBasePath(item.href)} className={`${className}${item.active ? ' is-active' : ''}`}
    aria-current={item.active ? 'page' : undefined}
    onClick={event => onNavigate?.(item, event)}>
    {content}
  </a>;
}

function LeagueDropdown({ item, onNavigate }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const focusFirstRef = useRef(false);
  const panelId = `mlpn-desktop-leagues-${useId().replace(/:/g, '')}`;

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = event => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (open && focusFirstRef.current) {
      containerRef.current?.querySelector('.mlpn-main-navigation__dropdown a')?.focus();
      focusFirstRef.current = false;
    }
  }, [open]);

  const closeAndFocus = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const navigate = (child, event) => {
    setOpen(false);
    onNavigate?.(child, event);
  };

  return <li className="mlpn-main-navigation__group" ref={containerRef}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        closeAndFocus();
      }
    }}>
    <button ref={triggerRef} type="button"
      className={`mlpn-main-navigation__link${item.active ? ' is-active' : ''}`}
      aria-expanded={open} aria-controls={panelId}
      onClick={() => setOpen(value => !value)}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setOpen(value => !value);
        } else if (event.key === 'ArrowDown') {
          event.preventDefault();
          if (open) containerRef.current?.querySelector('.mlpn-main-navigation__dropdown a')?.focus();
          else {
            focusFirstRef.current = true;
            setOpen(true);
          }
        }
      }}>
      {item.label}<ChevronDown size={14} aria-hidden="true" className={open ? 'is-open' : undefined} />
    </button>
    <ul id={panelId} className="mlpn-main-navigation__dropdown" hidden={!open} aria-label="Wybierz ligę">
      {(item.children || []).map(child => <li key={child.id}>
        <NavigationLink item={child} onNavigate={navigate} showIcon className="mlpn-main-navigation__league" />
      </li>)}
    </ul>
  </li>;
}

export default function MainNavigation({ items, onNavigate, darkMode }) {
  return <div className={`mlpn-main-navigation${darkMode ? ' is-dark' : ''}`}>
    <ul className="mlpn-main-navigation__items" aria-label="Menu główne">
      {items.map(item => item.id === 'leagues' && !item.href
        ? <LeagueDropdown key={item.id} item={item} onNavigate={onNavigate} />
        : <li key={item.id}><NavigationLink item={item} onNavigate={onNavigate} className="mlpn-main-navigation__link" /></li>)}
    </ul>
  </div>;
}

function MobileNavigationItem({ item, onNavigate, depth = 0 }) {
  const hasChildren = Boolean(item.children?.length) && !item.disabled;
  const [open, setOpen] = useState(false);
  const toggleRef = useRef(null);
  const panelId = `mlpn-mobile-nav-${useId().replace(/:/g, '')}`;

  const toggle = () => setOpen(value => !value);
  const chevron = <ChevronDown size={18} className={open ? 'is-open' : undefined} aria-hidden="true" />;

  return <li className={`mlpn-mobile-navigation__item${depth === 0 ? ' mlpn-mobile-navigation__item--top' : ''}`}
    onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        toggleRef.current?.focus();
      }
    }}>
    <div className="mlpn-mobile-navigation__row">
      {item.href || item.disabled
        ? <NavigationLink item={item} onNavigate={onNavigate} showIcon className="mlpn-mobile-navigation__link" />
        : <button ref={toggleRef} type="button" onClick={toggle}
          className={`mlpn-mobile-navigation__link mlpn-mobile-navigation__group${item.active ? ' is-active' : ''}`}
          aria-expanded={open} aria-controls={panelId}>
          {item.icon && <span className="mlpn-navigation__icon" aria-hidden="true">{item.icon}</span>}
          <span className="mlpn-navigation__label">{item.label}</span>{chevron}
        </button>}
      {hasChildren && item.href && <button ref={toggleRef} type="button"
        className="mlpn-mobile-navigation__toggle" onClick={toggle}
        aria-label={`${open ? 'Zwiń' : 'Rozwiń'}: ${item.label}`} aria-expanded={open} aria-controls={panelId}>
        {chevron}
      </button>}
    </div>
    {hasChildren && <ul id={panelId} className="mlpn-mobile-navigation__children" hidden={!open}>
      {item.children.map(child => <MobileNavigationItem key={child.id} item={child} onNavigate={onNavigate} depth={depth + 1} />)}
    </ul>}
  </li>;
}

export function MobileNavigation({ items, onNavigate, darkMode }) {
  return <div className={`mlpn-mobile-navigation${darkMode ? ' is-dark' : ''}`}>
    <ul className="mlpn-mobile-navigation__items" aria-label="Menu główne">
      {items.map(item => <MobileNavigationItem key={item.id} item={item} onNavigate={onNavigate} />)}
    </ul>
  </div>;
}

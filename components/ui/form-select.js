'use client';

import { Children, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

/**
 * Pengganti <select> bawaan: tampilan modern, bisa dicari (jika opsi banyak), keyboard lengkap.
 * Dipakai persis seperti <select>: <Select value onChange className disabled required name>
 *   <option value="a">A</option> ...  (boleh lewat .map, fragment, atau <optgroup>)
 * onChange menerima objek mirip event: e.target.value / e.target.name.
 * Validasi form (required) tetap jalan lewat <select> tersembunyi.
 */

function textOf(node) {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(textOf).join('');
    if (isValidElement(node)) return textOf(node.props.children);
    return '';
}

function collectOptions(children, group = null, out = []) {
    Children.forEach(children, (child) => {
        if (!isValidElement(child)) return;
        if (child.type === 'option') {
            const label = textOf(child.props.children);
            const value = child.props.value !== undefined ? String(child.props.value) : label;
            out.push({ value, label, disabled: !!child.props.disabled, group });
        } else if (child.type === 'optgroup') {
            collectOptions(child.props.children, child.props.label, out);
        } else if (child.props?.children) {
            collectOptions(child.props.children, group, out); // fragment / pembungkus
        }
    });
    return out;
}

const SEARCH_THRESHOLD = 8;

export default function Select({
    value,
    defaultValue,
    onChange,
    children,
    className = '',
    disabled = false,
    required = false,
    name,
    id,
    placeholder,
    style,
    title,
    'aria-label': ariaLabel,
}) {
    const options = useMemo(() => collectOptions(children), [children]);
    const controlled = value !== undefined;
    const [inner, setInner] = useState(defaultValue !== undefined ? String(defaultValue) : (options[0]?.value ?? ''));
    const current = controlled ? (value == null ? '' : String(value)) : inner;
    const selected = options.find((o) => o.value === current);

    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(-1);
    const [pos, setPos] = useState(null);
    const triggerRef = useRef(null);
    const listRef = useRef(null);
    const searchRef = useRef(null);
    const nativeRef = useRef(null);
    const listId = useId();

    const searchable = options.length > SEARCH_THRESHOLD;
    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
    }, [options, query]);

    const commit = useCallback((opt) => {
        if (!opt || opt.disabled) return;
        if (!controlled) setInner(opt.value);
        setOpen(false);
        setQuery('');
        if (opt.value !== current && onChange) {
            const target = { value: opt.value, name, id };
            onChange({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
        }
        triggerRef.current?.focus();
    }, [controlled, current, onChange, name, id]);

    const place = useCallback(() => {
        const r = triggerRef.current?.getBoundingClientRect();
        if (!r) return;
        const maxH = 320;
        const below = window.innerHeight - r.bottom;
        const up = below < Math.min(maxH, 220) && r.top > below;
        setPos({
            left: Math.min(r.left, window.innerWidth - Math.max(r.width, 200) - 8),
            width: Math.max(r.width, 200),
            top: up ? undefined : r.bottom + 6,
            bottom: up ? window.innerHeight - r.top + 6 : undefined,
            maxH: Math.min(maxH, (up ? r.top : below) - 16),
        });
    }, []);

    useLayoutEffect(() => {
        if (!open) return;
        place();
        const idx = filtered.findIndex((o) => o.value === current);
        setActive(idx >= 0 ? idx : 0);
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
            window.removeEventListener('resize', place);
            window.removeEventListener('scroll', place, true);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, place]);

    useEffect(() => {
        if (open && searchable) setTimeout(() => searchRef.current?.focus(), 0);
    }, [open, searchable]);

    useEffect(() => {
        if (!open) return;
        const onDown = (e) => {
            if (triggerRef.current?.contains(e.target) || listRef.current?.contains(e.target)) return;
            setOpen(false);
            setQuery('');
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('touchstart', onDown);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('touchstart', onDown);
        };
    }, [open]);

    useEffect(() => {
        if (!open || active < 0) return;
        listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
    }, [active, open]);

    const move = (dir) => {
        if (!filtered.length) return;
        let i = active;
        for (let n = 0; n < filtered.length; n++) {
            i = (i + dir + filtered.length) % filtered.length;
            if (!filtered[i].disabled) break;
        }
        setActive(i);
    };

    const onKeyDown = (e) => {
        if (disabled) return;
        if (!open) {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
                e.preventDefault();
                setOpen(true);
            }
            return;
        }
        if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
        else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
        else if (e.key === 'End') { e.preventDefault(); setActive(filtered.length - 1); }
        else if (e.key === 'Enter') { e.preventDefault(); commit(filtered[active]); }
        else if (e.key === 'Escape' || e.key === 'Tab') { setOpen(false); setQuery(''); }
    };

    // Gaya trigger: pakai className asal (ukuran, border, warna) + tata letak tombol
    const label = selected?.label || placeholder || options[0]?.label || '';
    const isPlaceholder = !selected || selected.value === '';

    let lastGroup = null;

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                id={id}
                title={title}
                style={style}
                disabled={disabled}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={listId}
                aria-label={ariaLabel}
                onClick={() => !disabled && setOpen((o) => !o)}
                onKeyDown={onKeyDown}
                className={`ui-select-trigger ${className} inline-flex items-center justify-between gap-2 text-left ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
            >
                <span className={`truncate ${isPlaceholder ? 'opacity-60' : ''}`}>{label}</span>
                <ChevronDown size={16} className={`shrink-0 opacity-60 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            </button>

            {/* Untuk validasi form & pengiriman nilai via name */}
            <select
                ref={nativeRef}
                aria-hidden="true"
                tabIndex={-1}
                name={name}
                required={required}
                disabled={disabled}
                value={current}
                onChange={() => {}}
                onInvalid={() => triggerRef.current?.focus()}
                className="ui-select-native"
            >
                {options.map((o, i) => <option key={`${o.value}-${i}`} value={o.value}>{o.label}</option>)}
            </select>

            {open && pos && typeof document !== 'undefined' && createPortal(
                <div
                    ref={listRef}
                    className="ui-select-panel"
                    style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }}
                    onKeyDown={onKeyDown}
                >
                    {searchable && (
                        <div className="ui-select-search">
                            <Search size={15} className="opacity-50 shrink-0" />
                            <input
                                ref={searchRef}
                                value={query}
                                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                                placeholder="Cari…"
                                className="w-full bg-transparent outline-none text-sm"
                            />
                        </div>
                    )}
                    <ul id={listId} role="listbox" className="ui-select-list" style={{ maxHeight: pos.maxH }}>
                        {filtered.length === 0 && <li className="px-3 py-2 text-sm opacity-60">Tidak ditemukan</li>}
                        {filtered.map((o, i) => {
                            const header = o.group && o.group !== lastGroup ? o.group : null;
                            lastGroup = o.group;
                            const isSel = o.value === current;
                            return (
                                <li key={`${o.value}-${i}`} role="presentation">
                                    {header && <div className="ui-select-group">{header}</div>}
                                    <div
                                        role="option"
                                        aria-selected={isSel}
                                        aria-disabled={o.disabled}
                                        data-idx={i}
                                        onMouseEnter={() => setActive(i)}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => commit(o)}
                                        className={`ui-select-option ${i === active ? 'is-active' : ''} ${isSel ? 'is-selected' : ''} ${o.disabled ? 'is-disabled' : ''}`}
                                    >
                                        <span className="truncate">{o.label || ' '}</span>
                                        {isSel && <Check size={15} className="shrink-0" />}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>,
                document.body
            )}
        </>
    );
}

'use client';

import { createElement, forwardRef } from 'react';

/**
 * Pengganti ringan framer-motion (API yang dipakai proyek ini saja): motion.<tag> & AnimatePresence.
 * - Animasi masuk (initial/animate) -> kelas CSS (fade / naik / zoom / geser), lihat globals.css.
 * - Nilai ukuran di `animate` (width/height, mis. progress bar CPU) tetap diterapkan + transisi CSS.
 * - whileHover/whileTap -> efek hover/tekan CSS.
 * - Animasi keluar (exit) & stagger tidak dijalankan (konten langsung hilang) demi bundle yang kecil.
 */
const MOTION_PROPS = new Set([
    'initial', 'animate', 'exit', 'variants', 'transition', 'whileHover', 'whileTap', 'whileInView', 'whileFocus',
    'layout', 'layoutId', 'custom', 'viewport', 'onAnimationStart', 'onAnimationComplete', 'drag', 'dragConstraints',
]);
const SIZE_KEYS = ['width', 'height', 'maxHeight', 'top', 'left', 'right', 'bottom'];

function enterClass(initial) {
    if (!initial || typeof initial !== 'object') return '';
    if (initial.scale !== undefined) return 'motion-enter-zoom';
    if (initial.x !== undefined) return 'motion-enter-slide';
    if (initial.y !== undefined) return 'motion-enter-rise';
    if (initial.opacity !== undefined) return 'motion-enter-fade';
    return '';
}

function sizeStyle(animate) {
    if (!animate || typeof animate !== 'object') return null;
    const s = {};
    for (const k of SIZE_KEYS) {
        if (animate[k] !== undefined && animate[k] !== 'auto') s[k] = animate[k];
    }
    return Object.keys(s).length ? s : null;
}

const cache = new Map();
function makeComponent(tag) {
    const C = forwardRef(function MotionShim(props, ref) {
        const rest = {};
        for (const k in props) if (!MOTION_PROPS.has(k)) rest[k] = props[k];
        const size = sizeStyle(props.animate);
        const classes = [
            props.className,
            enterClass(props.initial),
            size ? 'motion-size' : '',
            props.whileHover ? 'motion-hover' : '',
            props.whileTap ? 'motion-tap' : '',
        ].filter(Boolean).join(' ');
        if (classes) rest.className = classes;
        if (size) rest.style = { ...(props.style || {}), ...size };
        return createElement(tag, { ...rest, ref });
    });
    C.displayName = `motion.${String(tag)}`;
    return C;
}

export const motion = new Proxy({}, {
    get(_, tag) {
        if (!cache.has(tag)) cache.set(tag, makeComponent(tag));
        return cache.get(tag);
    },
});

export function AnimatePresence({ children }) {
    return children ?? null;
}

'use client';

import { useEffect, useState, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, LayersControl, LayerGroup, useMap, ZoomControl } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import L from 'leaflet';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTheme } from '@/contexts/ThemeContext';
import { RefreshCw, Search, Wifi, WifiOff, AlertTriangle, MapPin, Navigation } from 'lucide-react';

// Penanda pelanggan berupa ikon SINYAL (bukan pin): lingkaran besar berwarna sesuai status.
// online = hijau, offline = merah (sinyal dicoret), isolir = oranye, redaman buruk = ungu (1 bar).
const SIGNAL_COLORS = { emerald: '#10b981', rose: '#f43f5e', orange: '#f97316', weak: '#a855f7' };
export function signalSvg(kind, size = 26) {
  const arcs = kind === 'weak'
    ? '<path d="M8.5 16.5a5 5 0 0 1 7 0" opacity=".35"/><path d="M5 13a10 10 0 0 1 14 0" opacity=".35"/><path d="M1.5 9.5a15 15 0 0 1 21 0" opacity=".35"/>'
    : '<path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M5 13a10 10 0 0 1 14 0"/><path d="M1.5 9.5a15 15 0 0 1 21 0"/>';
  const slash = kind === 'rose' ? '<path d="M3 3l18 18" stroke-width="2.6"/>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">${arcs}<circle cx="12" cy="20" r="1.6" fill="#fff" stroke="none"/>${slash}</svg>`;
}
const iconCache = {};
// Kelompok penanda (cluster): lingkaran emas besar dengan jumlah pelanggan + ikon sinyal
const createClusterIcon = (cluster) => {
  const n = cluster.getChildCount();
  const size = n < 10 ? 54 : n < 50 ? 62 : 70;
  return L.divIcon({
    html: `<div class="flex flex-col items-center justify-center rounded-full" style="width:${size}px;height:${size}px;background:#b8892f;border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.45);color:#fff">${signalSvg('emerald', 18)}<span style="font:700 13px/1 sans-serif;margin-top:1px">${n}</span></div>`,
    className: 'custom-leaflet-marker-wrapper',
    iconSize: [size, size],
  });
};
const createCustomIcon = (statusColor, weak = false) => {
  const kind = weak && statusColor === 'emerald' ? 'weak' : statusColor;
  if (iconCache[kind]) return iconCache[kind];
  const color = SIGNAL_COLORS[kind] || SIGNAL_COLORS.emerald;
  const pulse = kind === 'emerald' || kind === 'weak'
    ? `<span class="absolute inset-0 rounded-full animate-ping motion-reduce:hidden" style="background:${color};opacity:.28;animation-duration:2.6s"></span>`
    : '';
  const html = `
    <div class="relative flex items-center justify-center" style="width:52px;height:52px">
      ${pulse}
      <span class="relative flex items-center justify-center rounded-full" style="width:46px;height:46px;background:${color};border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.45)">${signalSvg(kind)}</span>
    </div>`;
  iconCache[kind] = L.divIcon({
    html,
    className: 'custom-leaflet-marker-wrapper',
    iconSize: [52, 52],
    iconAnchor: [26, 26],
    popupAnchor: [0, -26],
  });
  return iconCache[kind];
};

// Robust coordinate parser supporting "-8.189, 111.484" or swapped "111.484, -8.189"
function parseCoord(coordStr) {
    if (!coordStr || typeof coordStr !== 'string') return null;
    const match = coordStr.match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
    if (!match) return null;
    let lat = parseFloat(match[1]);
    let lng = parseFloat(match[2]);
    if (isNaN(lat) || isNaN(lng)) return null;

    // Auto-correct if user entered (Longitude, Latitude) for Indonesia (Lat: -11..6, Lng: 95..141)
    if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
        const tmp = lat;
        lat = lng;
        lng = tmp;
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return [lat, lng];
}

function FitMapBounds({ points, selectedPoint }) {
    const map = useMap();

    useEffect(() => {
        if (selectedPoint) {
            map.flyTo(selectedPoint, 18, { duration: 1.0 });
            return;
        }
        if (points && points.length > 0) {
            if (points.length === 1) {
                map.setView(points[0], 16);
            } else {
                const bounds = L.latLngBounds(points);
                map.fitBounds(bounds, { padding: [40, 40], maxZoom: 17 });
            }
        }
    }, [map, points, selectedPoint]);

    return null;
}

export default function CustomerMap({ onStatsChange }) {
    const { t } = useLanguage();
    const { effectiveMode } = useTheme();
    const isDark = effectiveMode === 'dark';
    const [customers, setCustomers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all'); // all, online, offline, isolir
    const [selectedPoint, setSelectedPoint] = useState(null);

    const fetchMapData = async (isBackground = false) => {
        try {
            if (isBackground) setRefreshing(true);
            else setLoading(true);

            const res = await fetch('/api/customers/map');
            if (res.ok) {
                const data = await res.json();
                const list = Array.isArray(data) ? data : [];
                setCustomers(list);
                if (onStatsChange) {
                    onStatsChange({
                        total: list.length,
                        online: list.filter(c => c.statusColor === 'emerald').length,
                        offline: list.filter(c => c.statusColor === 'rose').length,
                        isolir: list.filter(c => c.statusColor === 'orange').length
                    });
                }
            }
        } catch (error) {
            console.error("Failed to fetch data for map:", error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        fetchMapData(false);
        const timer = setInterval(() => {
            if (!document.hidden) fetchMapData(true);
        }, 30000);
        return () => clearInterval(timer);
    }, []);

    // Parse coordinates and apply small deterministic jitter for identical coordinates so overlapping markers can both be clicked
    const validCustomers = useMemo(() => {
        const coordCounts = new Map();
        return customers
            .map(c => {
                const baseCoords = parseCoord(c.coordinates);
                if (!baseCoords) return null;

                const key = `${baseCoords[0].toFixed(6)},${baseCoords[1].toFixed(6)}`;
                const count = coordCounts.get(key) || 0;
                coordCounts.set(key, count + 1);

                let finalCoords = baseCoords;
                if (count > 0) {
                    // Offset by ~4 meters in a circle so identical coordinates don't completely hide each other
                    const angle = (count * 137.5) * (Math.PI / 180);
                    const radius = 0.00004 * Math.ceil(count / 2);
                    finalCoords = [
                        baseCoords[0] + radius * Math.cos(angle),
                        baseCoords[1] + radius * Math.sin(angle)
                    ];
                }

                return {
                    ...c,
                    parsedCoords: finalCoords,
                    rawCoords: baseCoords
                };
            })
            .filter(Boolean);
    }, [customers]);

    const stats = useMemo(() => {
        let online = 0, offline = 0, isolir = 0, weakSignal = 0;
        for (const c of validCustomers) {
            if (c.statusColor === 'emerald') online++;
            else if (c.statusColor === 'orange') isolir++;
            else offline++;
            if (c.rx_power !== null && c.rx_power !== undefined && c.rx_power !== '-' && parseFloat(c.rx_power) < -25) {
                weakSignal++;
            }
        }
        return { total: validCustomers.length, online, offline, isolir, weakSignal };
    }, [validCustomers]);

    const filteredCustomers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return validCustomers.filter(c => {
            if (statusFilter === 'online' && c.statusColor !== 'emerald') return false;
            if (statusFilter === 'offline' && c.statusColor !== 'rose') return false;
            if (statusFilter === 'isolir' && c.statusColor !== 'orange') return false;
            if (statusFilter === 'weak_signal' && !(c.rx_power !== null && c.rx_power !== undefined && c.rx_power !== '-' && parseFloat(c.rx_power) < -25)) return false;

            if (!q) return true;
            return (
                (c.name && c.name.toLowerCase().includes(q)) ||
                (c.username && c.username.toLowerCase().includes(q)) ||
                (c.address && c.address.toLowerCase().includes(q)) ||
                (c.ipAddress && c.ipAddress.toLowerCase().includes(q)) ||
                (c.routerName && c.routerName.toLowerCase().includes(q))
            );
        });
    }, [validCustomers, searchQuery, statusFilter]);

    const allPoints = useMemo(() => validCustomers.map(c => c.parsedCoords), [validCustomers]);

    if (loading) {
        return (
            <div className="w-full h-[70vh] flex items-center justify-center bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                <div className="flex flex-col items-center gap-3">
                    <div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full"></div>
                    <span className="text-slate-500 dark:text-slate-400 font-medium">{t('maps.loading') || 'Memuat data peta pelanggan...'}</span>
                </div>
            </div>
        );
    }

    const centerLat = validCustomers.length > 0 ? validCustomers[0].parsedCoords[0] : -8.1894;
    const centerLng = validCustomers.length > 0 ? validCustomers[0].parsedCoords[1] : 111.4852;

    return (
        <div className="relative isolate w-full h-[calc(100dvh-112px)] md:h-[calc(100dvh-60px)] min-h-[480px] overflow-hidden rounded-[20px] border border-brand-500/25 bg-card">
            {/* Kontrol melayang di atas peta: filter status + pencarian */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex flex-col lg:flex-row items-stretch lg:items-start justify-between gap-2 p-3 [&>*]:pointer-events-auto">
                {/* Status Filter Pills */}
                <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-background/85 p-2 backdrop-blur-md border border-brand-500/20">
                    <button
                        onClick={() => { setStatusFilter('all'); setSelectedPoint(null); }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all border ${
                            statusFilter === 'all'
                                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                    >
                        <MapPin size={14} /> Semua ({stats.total})
                    </button>
                    <button
                        onClick={() => { setStatusFilter('online'); setSelectedPoint(null); }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all border ${
                            statusFilter === 'online'
                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100'
                        }`}
                    >
                        <Wifi size={14} /> Online ({stats.online})
                    </button>
                    <button
                        onClick={() => { setStatusFilter('offline'); setSelectedPoint(null); }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all border ${
                            statusFilter === 'offline'
                                ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60 hover:bg-rose-100'
                        }`}
                    >
                        <WifiOff size={14} /> Offline ({stats.offline})
                    </button>
                    <button
                        onClick={() => { setStatusFilter('isolir'); setSelectedPoint(null); }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all border ${
                            statusFilter === 'isolir'
                                ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                                : 'bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/60 hover:bg-orange-100'
                        }`}
                    >
                        <AlertTriangle size={14} /> Isolir ({stats.isolir})
                    </button>
                    <button
                        onClick={() => setStatusFilter('weak_signal')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                            statusFilter === 'weak_signal'
                                ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                                : 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/60 hover:bg-purple-100'
                        }`}
                    >
                        <Wifi size={14} /> Redaman Buruk ({stats.weakSignal})
                    </button>
                </div>

                {/* Search & Refresh Controls */}
                <div className="flex items-center gap-2 rounded-2xl bg-background/85 p-2 backdrop-blur-md border border-brand-500/20">
                    <div className="relative flex-1 sm:w-64">
                        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                const q = e.target.value.trim().toLowerCase();
                                if (q.length >= 2) {
                                    const found = validCustomers.find(c =>
                                        (c.name && c.name.toLowerCase().includes(q)) ||
                                        (c.username && c.username.toLowerCase().includes(q))
                                    );
                                    if (found) setSelectedPoint(found.parsedCoords);
                                } else {
                                    setSelectedPoint(null);
                                }
                            }}
                            placeholder="Cari nama, PPPoE, alamat, router..."
                            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>
                    <button
                        onClick={() => setSelectedPoint(null)}
                        title="Reset Fokus Peta"
                        className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors"
                    >
                        <Navigation size={15} />
                    </button>
                    <button
                        onClick={() => fetchMapData(true)}
                        disabled={refreshing}
                        title="Muat Ulang Data Peta"
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
                    >
                        <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                        <span className="hidden sm:inline">Refresh</span>
                    </button>
                </div>
            </div>

            {validCustomers.length === 0 ? (
                <div className="absolute inset-0 flex items-center justify-center">
                    <p className="text-slate-500 dark:text-slate-400">{t('maps.noData') || 'Belum ada data koordinat pelanggan.'}</p>
                </div>
            ) : (
                <div className="absolute inset-0">
                    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                    <MapContainer 
                        center={[centerLat, centerLng]} 
                        zoom={14} 
                        scrollWheelZoom={true} 
                        zoomControl={false}
                        maxZoom={20}
                        style={{ height: '100%', width: '100%', zIndex: 0 }}
                    >
                        {/* Kontrol peta di kanan bawah agar tidak tertutup filter yang melayang di atas */}
                        <ZoomControl position="bottomright" />
                        <FitMapBounds points={allPoints} selectedPoint={selectedPoint} />
                        <LayersControl position="bottomright">
                            {/* Satelit gratis (Esri) + label tempat. Ubin Google tidak resmi dihapus: tidak diizinkan oleh ketentuan Google */}
                            <LayersControl.BaseLayer checked name="Satelit">
                                <LayerGroup>
                                    <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution="Citra &copy; Esri" maxNativeZoom={17} maxZoom={20} />
                                    <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" maxNativeZoom={17} maxZoom={20} />
                                </LayerGroup>
                            </LayersControl.BaseLayer>
                            <LayersControl.BaseLayer name="Peta jalan">
                                <TileLayer
                                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                                    maxNativeZoom={19}
                                    maxZoom={20}
                                />
                            </LayersControl.BaseLayer>
                        </LayersControl>
                        
                        <MarkerClusterGroup chunkedLoading maxClusterRadius={35} iconCreateFunction={createClusterIcon} showCoverageOnHover={false}>
                            {filteredCustomers.map((customer) => (
                                <Marker 
                                    key={customer.id} 
                                    position={customer.parsedCoords}
                                    icon={createCustomIcon(customer.statusColor, customer.rx_power !== null && customer.rx_power !== undefined && customer.rx_power !== '-' && parseFloat(customer.rx_power) < -25)}
                                >
                                    <Popup>
                                        <div className="p-0.5 min-w-[230px]">
                                            <div className={`flex items-start justify-between gap-2 border-b pb-1.5 mb-2 ${
                                                isDark ? 'border-slate-700' : 'border-slate-200'
                                            }`}>
                                                <div>
                                                    <h3 className={`font-bold text-sm leading-snug ${
                                                        isDark ? 'text-slate-100' : 'text-slate-900'
                                                    }`}>
                                                        {customer.name}
                                                    </h3>
                                                    <p className="text-xs font-mono text-blue-500">{customer.username}</p>
                                                </div>
                                                <span className={`px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${
                                                    customer.statusColor === 'rose'
                                                        ? 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                                                        : customer.statusColor === 'orange'
                                                        ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300'
                                                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                                }`}>
                                                    {customer.statusText}
                                                </span>
                                            </div>

                                            <div className={`text-xs space-y-1 ${
                                                isDark ? 'text-slate-300' : 'text-slate-700'
                                            }`}>
                                                <p><strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>Router / POP:</strong> {customer.routerName}</p>
                                                <p><strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>Paket:</strong> {customer.profileName}</p>
                                                <p><strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>IP / Uptime:</strong> <span className="font-mono">{customer.ipAddress}</span> ({customer.uptime})</p>
                                                <p>
                                                    <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>Redaman ONT:</strong>{' '}
                                                    {customer.rx_power && customer.rx_power !== '-' ? (
                                                        <span className={`font-semibold ${
                                                            parseFloat(customer.rx_power) < -24 ? 'text-red-500' : 'text-emerald-500'
                                                        }`}>
                                                            {customer.rx_power} dBm
                                                        </span>
                                                    ) : '-'}
                                                </p>
                                                {customer.ssid && customer.ssid !== '-' && (
                                                    <p><strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>SSID Wi-Fi:</strong> {customer.ssid}</p>
                                                )}
                                                <p><strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>{t('maps.phoneLabel') || 'No. HP'}:</strong> {customer.phone || '-'}</p>
                                                <p><strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>{t('maps.addressLabel') || 'Alamat'}:</strong> {customer.address || '-'}</p>
                                                <div className="pt-1.5 mt-1.5 border-t border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                                                    <span className="font-mono text-slate-400">
                                                        {customer.rawCoords[0].toFixed(6)}, {customer.rawCoords[1].toFixed(6)}
                                                    </span>
                                                    <a
                                                        href={`https://www.google.com/maps?q=${customer.rawCoords[0]},${customer.rawCoords[1]}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-blue-500 hover:underline font-semibold"
                                                    >
                                                        Buka Google Maps ↗
                                                    </a>
                                                </div>
                                            </div>
                                        </div>
                                    </Popup>
                                </Marker>
                            ))}
                        </MarkerClusterGroup>
                    </MapContainer>
                </div>
            )}

            {/* Ringkasan: kalimat + legenda ikon sinyal (bukan sekadar angka) */}
            {validCustomers.length > 0 && (
                <div className="absolute bottom-3 left-3 z-[500] max-w-[calc(100%-1.5rem)] sm:max-w-md rounded-2xl border border-brand-500/25 bg-background/90 p-4 backdrop-blur-md">
                    <p className="text-sm font-semibold text-foreground">
                        {stats.total} pelanggan di peta · {stats.total ? Math.round((stats.online / stats.total) * 100) : 0}% sedang online
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        {stats.offline > 0 ? `${stats.offline} pelanggan offline perlu dicek` : 'Tidak ada pelanggan offline'}
                        {stats.isolir > 0 ? `, ${stats.isolir} terisolir` : ''}
                        {stats.weakSignal > 0 ? `, ${stats.weakSignal} redamannya buruk (di bawah -25 dBm)` : ''}.
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-foreground">
                        {[
                            ['emerald', 'Online', stats.online],
                            ['rose', 'Offline', stats.offline],
                            ['orange', 'Terisolir', stats.isolir],
                            ['weak', 'Redaman buruk', stats.weakSignal],
                        ].map(([kind, label, n]) => (
                            <span key={kind} className="flex items-center gap-2">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-white"
                                    style={{ background: SIGNAL_COLORS[kind] }}
                                    dangerouslySetInnerHTML={{ __html: signalSvg(kind, 15) }} />
                                <span>{label} <b className="tabular-nums">{n}</b></span>
                            </span>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

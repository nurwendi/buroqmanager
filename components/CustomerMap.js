'use client';

import { useEffect, useState, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, LayersControl, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import L from 'leaflet';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTheme } from '@/contexts/ThemeContext';
import { RefreshCw, Search, Wifi, WifiOff, AlertTriangle, MapPin, Navigation } from 'lucide-react';

// Custom SVG Pin Marker generator with status color coding & pulsing animations
const createCustomIcon = (statusColor) => {
  let colorClass = 'text-white fill-emerald-500';
  let pulseClass = 'bg-emerald-500';

  if (statusColor === 'rose') {
    colorClass = 'text-white fill-rose-500';
    pulseClass = 'bg-rose-500';
  } else if (statusColor === 'orange') {
    colorClass = 'text-white fill-orange-500';
    pulseClass = 'bg-orange-500';
  }
  
  const html = `
    <div class="relative flex items-center justify-center w-10 h-10">
      <span class="absolute inline-flex h-full w-full rounded-full ${pulseClass} opacity-30 animate-ping" style="animation-duration: 2.5s;"></span>
      <span class="absolute inline-flex h-8 w-8 rounded-full ${pulseClass} opacity-10"></span>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="36" height="36" class="${colorClass} filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)] transition-all duration-300">
        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" stroke="currentColor" stroke-width="1.5"/>
      </svg>
    </div>
  `;

  return L.divIcon({
    html: html,
    className: 'custom-leaflet-marker-wrapper',
    iconSize: [40, 40],
    iconAnchor: [20, 40],
    popupAnchor: [0, -40]
  });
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
        <div className="space-y-3">
            {/* Top Filter & Summary Bar */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 px-2 pt-1">
                {/* Status Filter Pills */}
                <div className="flex flex-wrap items-center gap-2">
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
                <div className="flex items-center gap-2">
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
                <div className="w-full h-[65vh] flex items-center justify-center bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-100 dark:border-slate-800">
                    <p className="text-slate-500 dark:text-slate-400">{t('maps.noData') || 'Belum ada data koordinat pelanggan.'}</p>
                </div>
            ) : (
                <div className="w-full h-[70vh] rounded-2xl overflow-hidden border border-slate-100 dark:border-slate-800 shadow-md relative">
                    <style>{`
                        .leaflet-popup-content-wrapper, .leaflet-popup-tip {
                            background: ${isDark ? '#1e293b' : '#ffffff'} !important;
                            color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                            border: 1px solid ${isDark ? '#334155' : '#e2e8f0'};
                        }
                        .leaflet-popup-content-wrapper {
                            box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1);
                            border-radius: 12px;
                        }
                        .leaflet-popup-content {
                            margin: 12px 16px !important;
                        }
                    `}</style>
                    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
                    <MapContainer 
                        center={[centerLat, centerLng]} 
                        zoom={14} 
                        scrollWheelZoom={true} 
                        style={{ height: '100%', width: '100%', zIndex: 0 }}
                    >
                        <FitMapBounds points={allPoints} selectedPoint={selectedPoint} />
                        <LayersControl position="topright">
                            <LayersControl.BaseLayer checked name="Google Maps (Hybrid)">
                                <TileLayer
                                    url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
                                    attribution="&copy; Google Maps"
                                    maxZoom={20}
                                />
                            </LayersControl.BaseLayer>
                            <LayersControl.BaseLayer name="Google Maps (Jalan)">
                                <TileLayer
                                    url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
                                    attribution="&copy; Google Maps"
                                    maxZoom={20}
                                />
                            </LayersControl.BaseLayer>
                            <LayersControl.BaseLayer name="Google Maps (Satelit)">
                                <TileLayer
                                    url="https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"
                                    attribution="&copy; Google Maps"
                                    maxZoom={20}
                                />
                            </LayersControl.BaseLayer>
                            <LayersControl.BaseLayer name="OpenStreetMap">
                                <TileLayer
                                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                                    maxZoom={19}
                                />
                            </LayersControl.BaseLayer>
                        </LayersControl>
                        
                        <MarkerClusterGroup chunkedLoading maxClusterRadius={35}>
                            {filteredCustomers.map((customer) => (
                                <Marker 
                                    key={customer.id} 
                                    position={customer.parsedCoords}
                                    icon={createCustomIcon(customer.statusColor)}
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
                                                    <p className="text-[11px] font-mono text-blue-500">{customer.username}</p>
                                                </div>
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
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
                                                <div className="pt-1.5 mt-1.5 border-t border-dashed border-slate-200 dark:border-slate-700 flex items-center justify-between text-[11px]">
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
        </div>
    );
}

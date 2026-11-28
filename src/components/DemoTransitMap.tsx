import React, { useMemo, useState } from 'react';
import { LocateFixed, MapPin, Navigation, Radio } from 'lucide-react';
import type {
  BusArrivalPrediction,
  BusStop,
  NearbyBusStop,
  UserCoordinates,
} from '../types/transit';

interface DemoTransitMapProps {
  prediction?: BusArrivalPrediction | null;
  userLocation?: UserCoordinates | null;
  nearbyStops?: NearbyBusStop[];
  allStops?: BusStop[];
  selectedBoardingStop?: string;
  selectedDestinationStop?: string;
  onSelectStopFromMap?: (stopName: string) => void;
  heightClass?: string;
}

interface ProjectedPoint {
  x: number;
  y: number;
}

const SVG_WIDTH = 640;
const SVG_HEIGHT = 360;
const PADDING = 42;

/**
 * Zero-cost interactive SVG map projecting real Bengaluru GTFS stops.txt and
 * shapes.txt WGS84 coordinates. Displays static route paths without simulated
 * moving bus markers unless an authorised live GPS feed is connected.
 */
export const DemoTransitMap: React.FC<DemoTransitMapProps> = ({
  prediction,
  userLocation,
  nearbyStops = [],
  allStops = [],
  selectedBoardingStop,
  selectedDestinationStop,
  onSelectStopFromMap,
  heightClass = 'h-72 sm:h-80',
}) => {
  const [inspectedStop, setInspectedStop] = useState<{
    name: string;
    nameKn?: string;
    area: string;
    note: string;
  } | null>(null);

  const projection = useMemo(() => {
    const lats: number[] = [];
    const lngs: number[] = [];

    if (prediction) {
      for (const [lat, lng] of prediction.routeShape) {
        lats.push(lat);
        lngs.push(lng);
      }
      for (const node of prediction.upcomingStops) {
        lats.push(node.stop.lat);
        lngs.push(node.stop.lng);
      }
      if (
        prediction.liveTracking.available &&
        prediction.liveTracking.lat !== undefined &&
        prediction.liveTracking.lng !== undefined
      ) {
        lats.push(prediction.liveTracking.lat);
        lngs.push(prediction.liveTracking.lng);
      }
    }

    for (const n of nearbyStops) {
      lats.push(n.stop.lat);
      lngs.push(n.stop.lng);
    }

    if (lats.length === 0) {
      for (const s of allStops.slice(0, 15)) {
        lats.push(s.lat);
        lngs.push(s.lng);
      }
    }

    if (userLocation && userLocation.isWithinBangaloreMetroArea) {
      lats.push(userLocation.lat);
      lngs.push(userLocation.lng);
    }

    // Fallback to Bengaluru bounds
    const minLat = lats.length ? Math.min(...lats) - 0.009 : 12.88;
    const maxLat = lats.length ? Math.max(...lats) + 0.009 : 13.04;
    const minLng = lngs.length ? Math.min(...lngs) - 0.012 : 77.52;
    const maxLng = lngs.length ? Math.max(...lngs) + 0.012 : 77.72;

    const latSpan = Math.max(0.015, maxLat - minLat);
    const lngSpan = Math.max(0.015, maxLng - minLng);

    const project = (lat: number, lng: number): ProjectedPoint => {
      const x =
        PADDING + ((lng - minLng) / lngSpan) * (SVG_WIDTH - PADDING * 2);
      const y =
        SVG_HEIGHT -
        PADDING -
        ((lat - minLat) / latSpan) * (SVG_HEIGHT - PADDING * 2);
      return { x, y };
    };

    return { project };
  }, [prediction, nearbyStops, allStops, userLocation]);

  const routePoints = useMemo(() => {
    if (!prediction) return [];
    return prediction.upcomingStops.map((item) => ({
      ...item,
      pt: projection.project(item.stop.lat, item.stop.lng),
    }));
  }, [prediction, projection]);

  // Prefer real GTFS shapes.txt polyline; fall back to stop sequence if shape absent
  const polylineStr = useMemo(() => {
    if (!prediction) return '';
    if (prediction.routeShape.length >= 2) {
      return prediction.routeShape
        .map(([lat, lng]) => {
          const p = projection.project(lat, lng);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
    }
    return routePoints.map((p) => `${p.pt.x.toFixed(1)},${p.pt.y.toFixed(1)}`).join(' ');
  }, [prediction, routePoints, projection]);

  const liveBusPoint = useMemo(() => {
    if (
      !prediction ||
      !prediction.liveTracking.available ||
      prediction.liveTracking.lat === undefined ||
      prediction.liveTracking.lng === undefined
    ) {
      return null;
    }
    return projection.project(
      prediction.liveTracking.lat,
      prediction.liveTracking.lng
    );
  }, [prediction, projection]);

  const userPoint = useMemo(() => {
    if (!userLocation || !userLocation.isWithinBangaloreMetroArea) return null;
    return projection.project(userLocation.lat, userLocation.lng);
  }, [userLocation, projection]);

  // Avoid label overlap on long 40-stop routes by showing text for endpoints, boarding/dest, and sparse hubs
  const labelStride = Math.max(1, Math.ceil(routePoints.length / 6));

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
      {/* Map Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <Navigation className="w-4 h-4 text-blue-700 shrink-0" />
          <span className="text-xs font-semibold text-slate-900 truncate">
            {prediction
              ? `Route ${prediction.match.route.busNumber} GTFS Path`
              : 'Bengaluru BMTC Stop Map'}
          </span>
        </div>
        <span className="font-mono text-[11px] font-bold text-slate-700 bg-white border border-slate-300 rounded px-2 py-0.5 whitespace-nowrap">
          {prediction?.routeShape.length
            ? `GTFS SHAPE (${prediction.routeShape.length} PTS) · NO LIVE GPS`
            : 'GTFS STATIC COORDS'}
        </span>
      </div>

      {/* Interactive SVG Map Canvas */}
      <div className={`relative w-full ${heightClass} bg-[#EFF4FA]`}>
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="w-full h-full block"
          role="img"
          aria-label="BMTC GTFS static route shape and bus stop map for Bengaluru"
        >
          <defs>
            <pattern
              id="gridPattern"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="#DCE6F2"
                strokeWidth="1"
              />
            </pattern>
          </defs>

          <rect width={SVG_WIDTH} height={SVG_HEIGHT} fill="url(#gridPattern)" />

          {/* Active Route Polyline from GTFS shapes.txt */}
          {polylineStr && (
            <>
              <polyline
                points={polylineStr}
                fill="none"
                stroke="#BFDBFE"
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={polylineStr}
                fill="none"
                stroke="#1D4ED8"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Nearby Stops or Overview Hubs when not inspecting a single route */}
          {!prediction &&
            (nearbyStops.length > 0
              ? nearbyStops.map((item) => {
                  const pt = projection.project(item.stop.lat, item.stop.lng);
                  const isBoarding =
                    selectedBoardingStop &&
                    item.stop.name.toLowerCase() ===
                      selectedBoardingStop.toLowerCase();
                  return (
                    <g
                      key={item.stop.stopId}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      className="cursor-pointer"
                      onClick={() => {
                        setInspectedStop({
                          name: item.stop.name,
                          nameKn: item.stop.nameKn,
                          area: item.stop.area,
                          note: `${item.distanceLabel} · Routes: ${item.availableRoutes.slice(0, 6).join(', ')}`,
                        });
                        onSelectStopFromMap?.(item.stop.name);
                      }}
                    >
                      <circle
                        r={isBoarding ? 8.5 : 6.5}
                        fill={isBoarding ? '#1D4ED8' : '#FFFFFF'}
                        stroke="#1D4ED8"
                        strokeWidth="2.5"
                      />
                      <text
                        y={-12}
                        textAnchor="middle"
                        className="fill-slate-800 text-[10px] font-semibold"
                      >
                        {item.stop.name.split('(')[0].trim()}
                      </text>
                    </g>
                  );
                })
              : allStops.slice(0, 12).map((stop, idx) => {
                  const pt = projection.project(stop.lat, stop.lng);
                  const isSelected =
                    (selectedBoardingStop &&
                      stop.name.toLowerCase() ===
                        selectedBoardingStop.toLowerCase()) ||
                    (selectedDestinationStop &&
                      stop.name.toLowerCase() ===
                        selectedDestinationStop.toLowerCase());
                  return (
                    <g
                      key={stop.stopId}
                      transform={`translate(${pt.x}, ${pt.y})`}
                      className="cursor-pointer"
                      onClick={() => {
                        setInspectedStop({
                          name: stop.name,
                          nameKn: stop.nameKn,
                          area: stop.area,
                          note: `Routes: ${stop.routes.slice(0, 6).join(', ')}`,
                        });
                        onSelectStopFromMap?.(stop.name);
                      }}
                    >
                      <circle
                        r={isSelected ? 8 : 5.5}
                        fill={isSelected ? '#1D4ED8' : '#FFFFFF'}
                        stroke="#1D4ED8"
                        strokeWidth="2"
                      />
                      {(idx < 6 || isSelected) && (
                        <text
                          y={-10}
                          textAnchor="middle"
                          className="fill-slate-700 text-[9.5px] font-medium"
                        >
                          {stop.name.slice(0, 22)}
                        </text>
                      )}
                    </g>
                  );
                }))}

          {/* Route Stops */}
          {routePoints.map((node, idx) => {
            const isBoard = node.isBoardingStop;
            const isDest = node.isDestinationStop;
            const isEndpoint = idx === 0 || idx === routePoints.length - 1;
            const showLabel =
              isBoard || isDest || isEndpoint || idx % labelStride === 0;

            return (
              <g
                key={`${node.stop.stopId}_${idx}`}
                transform={`translate(${node.pt.x}, ${node.pt.y})`}
                className="cursor-pointer"
                onClick={() =>
                  setInspectedStop({
                    name: node.stop.name,
                    nameKn: node.stop.nameKn,
                    area: node.stop.area,
                    note: `Scheduled GTFS arrival: ${node.scheduledTime}`,
                  })
                }
              >
                <circle
                  r={isBoard || isDest ? 8.5 : 4.5}
                  fill={isBoard ? '#059669' : isDest ? '#0F172A' : '#FFFFFF'}
                  stroke={isBoard || isDest ? '#FFFFFF' : '#1D4ED8'}
                  strokeWidth={isBoard || isDest ? 2.5 : 1.75}
                />
                {showLabel && (
                  <text
                    y={isBoard || isDest ? -13 : 14}
                    textAnchor="middle"
                    className={`text-[9.5px] ${
                      isBoard || isDest
                        ? 'fill-slate-900 font-bold'
                        : 'fill-slate-600 font-medium'
                    }`}
                  >
                    {node.stop.name.split('(')[0].trim().slice(0, 24)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Future Authorised Live Bus Marker (Only rendered when liveTracking.available === true) */}
          {liveBusPoint && prediction && prediction.liveTracking.available && (
            <g transform={`translate(${liveBusPoint.x}, ${liveBusPoint.y})`}>
              <circle r="16" fill="#059669" opacity="0.2" />
              <rect
                x="-14"
                y="-11"
                width="28"
                height="22"
                rx="6"
                fill="#059669"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text
                y="3.5"
                textAnchor="middle"
                className="fill-white text-[9px] font-bold font-mono"
              >
                {prediction.match.route.busNumber}
              </text>
            </g>
          )}

          {/* User GPS Marker (only when GPS shared and inside Bangalore area) */}
          {userPoint && (
            <g transform={`translate(${userPoint.x}, ${userPoint.y})`}>
              <circle r="14" fill="#0284C7" opacity="0.2" />
              <circle
                r="6"
                fill="#0284C7"
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
              <text
                y="19"
                textAnchor="middle"
                className="fill-sky-900 text-[10px] font-bold"
              >
                You (GPS)
              </text>
            </g>
          )}
        </svg>

        {/* Non-Bangalore GPS Notice inside map */}
        {userLocation && !userLocation.isWithinBangaloreMetroArea && (
          <div className="absolute top-2.5 left-2.5 right-2.5 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-3 py-2 text-[11px] text-slate-700 shadow-sm">
            Device GPS detected ({userLocation.lat.toFixed(3)},{' '}
            {userLocation.lng.toFixed(3)}) outside Bengaluru metro bounds —
            displaying BMTC GTFS stops.
          </div>
        )}

        {/* Selected Stop Inspection Popover */}
        {inspectedStop && (
          <div className="absolute bottom-2.5 left-2.5 right-2.5 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-sm flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {inspectedStop.name}
                {inspectedStop.nameKn ? ` · ${inspectedStop.nameKn}` : ''}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {inspectedStop.note}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedStop(null)}
              className="text-xs font-semibold text-blue-700 hover:underline shrink-0"
            >
              Close
            </button>
          </div>
        )}
      </div>

      {/* Legend Footer */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2.5 bg-white border-t border-slate-100 text-[11px] text-slate-600">
        {prediction && (
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <Radio className="w-3.5 h-3.5 text-slate-400" />
            {prediction.liveTracking.statusLabel}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          Boarding
          {selectedBoardingStop
            ? `: ${selectedBoardingStop.split('(')[0].trim()}`
            : ''}
        </span>
        {selectedDestinationStop && (
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-900" />
            Dest: {selectedDestinationStop.split('(')[0].trim()}
          </span>
        )}
        {userLocation && (
          <span className="inline-flex items-center gap-1.5">
            <LocateFixed className="w-3.5 h-3.5 text-sky-600" />
            Your GPS Position
          </span>
        )}
      </div>
    </div>
  );
};

export const BmtcRouteMap = DemoTransitMap;

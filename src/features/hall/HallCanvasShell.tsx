import { Flame, Maximize2, Minus, Plus, Route, Snowflake } from 'lucide-react';
import { cn } from '../../utils/cn';
import './HallCanvasShell.css';

export interface HallOverlayState {
  readonly warmth: boolean;
  readonly draught: boolean;
  readonly aisle: boolean;
}

export interface HallCanvasShellProps {
  readonly overlays: HallOverlayState;
  readonly onToggleOverlay: (key: keyof HallOverlayState) => void;
  readonly zoom: number;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onZoomReset: () => void;
}

const HEATER_COORDS = [
  { id: 'heater-nw', x: 305, y: 330 },
  { id: 'heater-ne', x: 1095, y: 330 },
  { id: 'heater-sw', x: 305, y: 750 },
  { id: 'heater-se', x: 1095, y: 750 },
] as const;

const COLUMN_X = [230, 380, 530, 680, 920, 1070, 1220, 1370] as const;
const ROW_Y = [260, 400, 540, 680, 820] as const;

export function HallCanvasShell({
  overlays,
  onToggleOverlay,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
}: HallCanvasShellProps) {
  return (
    <section className="hall-canvas" aria-label="Wedding hall seating canvas placeholder">
      <div className="hall-canvas__toolbar">
        <div className="hall-canvas__toggles" role="group" aria-label="Floor plan overlay layers">
          <button
            type="button"
            className={cn(
              'hall-canvas__toggle',
              overlays.warmth && 'hall-canvas__toggle--warm',
            )}
            aria-pressed={overlays.warmth}
            onClick={() => onToggleOverlay('warmth')}
          >
            <Flame size={14} aria-hidden="true" />
            <span>Warmth</span>
          </button>

          <button
            type="button"
            className={cn(
              'hall-canvas__toggle',
              overlays.draught && 'hall-canvas__toggle--cold',
            )}
            aria-pressed={overlays.draught}
            onClick={() => onToggleOverlay('draught')}
          >
            <Snowflake size={14} aria-hidden="true" />
            <span>Draught</span>
          </button>

          <button
            type="button"
            className={cn(
              'hall-canvas__toggle',
              overlays.aisle && 'hall-canvas__toggle--cold',
            )}
            aria-pressed={overlays.aisle}
            onClick={() => onToggleOverlay('aisle')}
          >
            <Route size={14} aria-hidden="true" />
            <span>Aisle</span>
          </button>
        </div>

        <div className="hall-canvas__zoom" role="group" aria-label="Canvas zoom controls">
          <button
            type="button"
            className="hall-canvas__zoom-btn"
            onClick={onZoomOut}
            aria-label="Zoom out hall canvas"
          >
            <Minus size={15} aria-hidden="true" />
          </button>
          <span
            className="tabular-nums"
            style={{ fontSize: 'var(--t-micro)', minWidth: 44, textAlign: 'center' }}
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="hall-canvas__zoom-btn"
            onClick={onZoomIn}
            aria-label="Zoom in hall canvas"
          >
            <Plus size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="hall-canvas__zoom-btn"
            onClick={onZoomReset}
            aria-label="Reset hall canvas zoom"
          >
            <Maximize2 size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="hall-canvas__viewport">
        <svg
          viewBox="0 0 1600 1000"
          className="hall-canvas__svg"
          style={{ transform: `scale(${zoom})` }}
          role="img"
          aria-label="Structural floor plan of the winter wedding hall showing the Mandap stage, central wheelchair aisle, heater warmth zones, and entrance draught zones. Interactive table and guest placement arrives in Stage 2."
        >
          <defs>
            <radialGradient id="heaterWarmthGradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FF666D" stopOpacity="0.38" />
              <stop offset="65%" stopColor="#FBBEBF" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#FBBEBF" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="draughtEdgeGradient" x1="100%" y1="50%" x2="0%" y2="50%">
              <stop offset="0%" stopColor="#1CFFFF" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#B5F5F4" stopOpacity="0" />
            </linearGradient>
            <pattern
              id="hallFloorGrid"
              width="80"
              height="80"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 80 0 L 0 0 0 80"
                fill="none"
                stroke="#2B1A1C"
                strokeOpacity="0.06"
                strokeWidth="1"
              />
            </pattern>
          </defs>

          {/* Subtle architectural floor grid */}
          <rect width="1600" height="1000" fill="url(#hallFloorGrid)" />

          {/* Mandap / stage */}
          <rect
            x="560"
            y="40"
            width="480"
            height="120"
            rx="24"
            fill="#FBBEBF"
            fillOpacity="0.65"
            stroke="#A8363B"
            strokeWidth="2"
          />
          <text
            x="800"
            y="98"
            textAnchor="middle"
            fill="#2B1A1C"
            fontFamily="Fraunces, Georgia, serif"
            fontSize="28"
            fontWeight="700"
          >
            MANDAP STAGE
          </text>
          <text
            x="800"
            y="130"
            textAnchor="middle"
            fill="#6B5558"
            fontFamily="Inter, sans-serif"
            fontSize="16"
            fontWeight="600"
          >
            Warm front-of-hall anchor
          </text>

          {/* Central Aisle (Farah's lane) */}
          {overlays.aisle && (
            <g>
              <rect
                x="735"
                y="185"
                width="130"
                height="770"
                rx="16"
                fill="#B5F5F4"
                fillOpacity="0.36"
                stroke="#066A70"
                strokeWidth="2"
                strokeDasharray="10 8"
              />
              <line
                x1="800"
                y1="205"
                x2="800"
                y2="935"
                stroke="#066A70"
                strokeWidth="3"
                strokeDasharray="8 10"
              />
              <text
                x="800"
                y="976"
                textAnchor="middle"
                fill="#066A70"
                fontFamily="Inter, sans-serif"
                fontSize="18"
                fontWeight="700"
              >
                CENTRAL WHEELCHAIR AISLE (2.4m)
              </text>
            </g>
          )}

          {/* Warmth overlay */}
          {overlays.warmth && (
            <g>
              {HEATER_COORDS.map((heater) => (
                <g key={heater.id}>
                  <circle
                    cx={heater.x}
                    cy={heater.y}
                    r="170"
                    fill="url(#heaterWarmthGradient)"
                  />
                  <circle
                    cx={heater.x}
                    cy={heater.y}
                    r="18"
                    fill="#FF666D"
                    stroke="#2B1A1C"
                    strokeWidth="2"
                  />
                  <text
                    x={heater.x}
                    y={heater.y + 5}
                    textAnchor="middle"
                    fill="#2B1A1C"
                    fontFamily="Inter, sans-serif"
                    fontSize="13"
                    fontWeight="700"
                  >
                    H
                  </text>
                </g>
              ))}
            </g>
          )}

          {/* Draught overlay: entrance door cone + open east side */}
          {overlays.draught && (
            <g>
              <polygon
                points="40,960 40,620 460,640 460,960"
                fill="#B5F5F4"
                fillOpacity="0.52"
                stroke="#066A70"
                strokeWidth="2"
                strokeDasharray="8 6"
              />
              <rect
                x="1300"
                y="180"
                width="260"
                height="740"
                fill="url(#draughtEdgeGradient)"
              />
              <text
                x="110"
                y="935"
                fill="#066A70"
                fontFamily="Inter, sans-serif"
                fontSize="18"
                fontWeight="700"
              >
                ENTRANCE DOOR DRAUGHT
              </text>
              <text
                x="1430"
                y="946"
                textAnchor="middle"
                fill="#066A70"
                fontFamily="Inter, sans-serif"
                fontSize="16"
                fontWeight="700"
              >
                OPEN WINTER SIDE
              </text>
            </g>
          )}

          {/* Structural table coordinate outlines (40 table positions reserved for Stage 2) */}
          <g opacity="0.55">
            {ROW_Y.map((y, rowIndex) =>
              COLUMN_X.map((x, colIndex) => (
                <circle
                  key={`slot-${rowIndex}-${colIndex}`}
                  cx={x}
                  cy={y}
                  r="42"
                  fill="#FFFDF8"
                  fillOpacity="0.65"
                  stroke="#6B5558"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                />
              )),
            )}
          </g>

          {/* Stage 1 architectural placeholder banner */}
          <g>
            <rect
              x="470"
              y="440"
              width="660"
              height="120"
              rx="20"
              fill="#FFFDF8"
              fillOpacity="0.94"
              stroke="#2B1A1C"
              strokeOpacity="0.18"
              strokeWidth="2"
            />
            <text
              x="800"
              y="490"
              textAnchor="middle"
              fill="#2B1A1C"
              fontFamily="Fraunces, Georgia, serif"
              fontSize="26"
              fontWeight="700"
            >
              Seating Canvas Ready (40 × 10 Layout Grid)
            </text>
            <text
              x="800"
              y="526"
              textAnchor="middle"
              fill="#6B5558"
              fontFamily="Inter, sans-serif"
              fontSize="17"
            >
              Stage 1 structural shell — interactive tables &amp; guest seating connect in Stage 2
            </text>
          </g>
        </svg>
      </div>
    </section>
  );
}

import { useState, useRef, useCallback, useEffect } from 'react';
import type { TimeBlock, TimeRange } from '../types/schedule';
import {
  timeStringToMinutes,
  minutesToTimeString,
  calculateDuration,
  snapToFiveMinutes,
  formatHourTo12Hour,
  formatTo12Hour,
  formatDuration,
} from '../utils/timeUtils';

interface CircularChartProps {
  timeBlocks: TimeBlock[];
  onBlockCreated: (startTime: string, endTime: string) => void;
  onBlockClick: (block: TimeBlock) => void;
  activeBlock?: TimeBlock | null;
  timeRange?: TimeRange;
}

export default function CircularChart({
  timeBlocks,
  onBlockCreated,
  onBlockClick,
  activeBlock,
  timeRange = { start: '08:00', end: '18:00' },
}: CircularChartProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragProgress, setDragProgress] = useState(0);
  const [hasMovedEnough, setHasMovedEnough] = useState(false);
  const [hoveredBlock, setHoveredBlock] = useState<TimeBlock | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 0,
  }));
  const lastDragMinutesRef = useRef<number | null>(null);

  const DRAG_THRESHOLD_MINUTES = 5;

  useEffect(() => {
    const handleResize = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const defaultSize = 720;
  const isMobile = viewport.width < 1024;

  const baseLabelMargin = isMobile ? 24 : 35;
  const estimatedLabelMargin = baseLabelMargin;

  const mobileHeightOffset = 80; // floating pill only, no top toolbar or bottom nav
  const desktopHeightOffset = 80; // floating pill only
  const heightBound = viewport.height
    ? viewport.height - (isMobile ? mobileHeightOffset : desktopHeightOffset) - estimatedLabelMargin * 2
    : defaultSize;

  const sidePadding = isMobile ? 8 : 24;
  const widthBound = viewport.width
    ? viewport.width - sidePadding - estimatedLabelMargin * 2
    : defaultSize;

  const minSize = isMobile ? 280 : 380;
  const maxSize = isMobile ? 900 : 1400;
  const boundedSize = Math.min(Math.max(Math.min(heightBound, widthBound), minSize), maxSize);
  const chartSize = Number.isFinite(boundedSize) ? boundedSize : defaultSize;

  const labelMargin = Math.max(baseLabelMargin, chartSize * 0.085);
  const canvasSize = chartSize + labelMargin * 2;
  const center = canvasSize / 2;
  const radius = chartSize * 0.39;
  const innerRadius = radius * 0.62;
  const labelRadiusOffset = chartSize * 0.1;
  const tickInnerOffset = chartSize * 0.01;
  const tickOuterOffset = chartSize * 0.03;

  const startMinutes = timeStringToMinutes(timeRange.start);
  const endMinutesRaw = timeStringToMinutes(timeRange.end);
  const endMinutes = endMinutesRaw <= startMinutes ? endMinutesRaw + 24 * 60 : endMinutesRaw;
  const totalMinutes = endMinutes - startMinutes;

  const angleToMinutes = (angle: number): number => {
    const normalizedAngle = ((angle % 360) + 360) % 360;
    const minutes = startMinutes + (normalizedAngle / 360) * totalMinutes;
    return snapToFiveMinutes(minutes);
  };

  const minutesToAngle = (minutes: number): number => {
    let adjustedMinutes = minutes;
    if (adjustedMinutes < startMinutes && endMinutes > 24 * 60) {
      adjustedMinutes += 24 * 60;
    }
    return ((adjustedMinutes - startMinutes) / totalMinutes) * 360;
  };

  const isPointInDraggableArea = (e: React.MouseEvent | React.TouchEvent): boolean => {
    if (!svgRef.current) return false;
    const rect = svgRef.current.getBoundingClientRect();
    let clientX: number, clientY: number;

    if ('touches' in e) {
      const touch = e.touches[0];
      if (!touch) return false;
      clientX = touch.clientX;
      clientY = touch.clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    const x = clientX - rect.left - center;
    const y = clientY - rect.top - center;
    const distance = Math.sqrt(x * x + y * y);

    return distance >= innerRadius * 0.9 && distance <= radius + 10;
  };

  const getAngleFromEvent = (e: React.MouseEvent | MouseEvent | React.TouchEvent | TouchEvent): number => {
    if (!svgRef.current) return 0;
    const rect = svgRef.current.getBoundingClientRect();
    let clientX: number, clientY: number;

    if ('touches' in e) {
      const touch = e.touches[0] || e.changedTouches?.[0];
      if (!touch) return 0;
      clientX = touch.clientX;
      clientY = touch.clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    const x = clientX - rect.left - center;
    const y = clientY - rect.top - center;
    const angle = (Math.atan2(y, x) * 180) / Math.PI + 90;
    return angle;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isPointInDraggableArea(e)) return;

    const angle = getAngleFromEvent(e);
    const minutes = angleToMinutes(angle);
    setDragStart(minutes);
    setDragProgress(0);
    setHasMovedEnough(false);
    lastDragMinutesRef.current = minutes;
    setIsDragging(true);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!isPointInDraggableArea(e)) return;
    e.preventDefault();

    const angle = getAngleFromEvent(e);
    const minutes = angleToMinutes(angle);
    setDragStart(minutes);
    setDragProgress(0);
    setHasMovedEnough(false);
    lastDragMinutesRef.current = minutes;
    setIsDragging(true);
  };

  const handleMouseMove = useCallback(
    (e: MouseEvent | TouchEvent) => {
      if (!svgRef.current || !isDragging || dragStart === null) return;

      const rect = svgRef.current.getBoundingClientRect();
      let clientX: number, clientY: number;

      if ('touches' in e) {
        const touch = e.touches[0];
        if (!touch) return;
        clientX = touch.clientX;
        clientY = touch.clientY;
      } else {
        clientX = e.clientX;
        clientY = e.clientY;
      }

      const x = clientX - rect.left - center;
      const y = clientY - rect.top - center;
      const angle = (Math.atan2(y, x) * 180) / Math.PI + 90;
      const minutes = angleToMinutes(angle);

      const lastMinutes = lastDragMinutesRef.current ?? minutes;
      let diff = minutes - lastMinutes;
      if (diff > totalMinutes / 2) diff -= totalMinutes;
      if (diff < -totalMinutes / 2) diff += totalMinutes;

      setDragProgress((prev) => {
        const next = Math.max(0, Math.min(totalMinutes, prev + diff));

        if (!hasMovedEnough && next >= DRAG_THRESHOLD_MINUTES) {
          setHasMovedEnough(true);
          if ('touches' in e) {
            e.preventDefault();
          }
        }

        if (hasMovedEnough && 'touches' in e) {
          e.preventDefault();
        }

        return next;
      });

      lastDragMinutesRef.current = minutes;
    },
    [isDragging, dragStart, center, hasMovedEnough, DRAG_THRESHOLD_MINUTES]
  );

  const handleMouseUp = useCallback(() => {
    if (isDragging && hasMovedEnough && dragStart !== null && dragProgress >= 5) {
      const startTime = minutesToTimeString(dragStart);
      const endTime = minutesToTimeString((dragStart + dragProgress) % (24 * 60));
      onBlockCreated(startTime, endTime);

      if ('vibrate' in navigator) {
        navigator.vibrate(50);
      }
    }

    lastDragMinutesRef.current = null;
    setIsDragging(false);
    setDragStart(null);
    setDragProgress(0);
    setHasMovedEnough(false);
  }, [isDragging, hasMovedEnough, dragStart, dragProgress, onBlockCreated]);

  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.addEventListener('touchmove', handleMouseMove, { passive: false });
      document.addEventListener('touchend', handleMouseUp);

      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
        document.removeEventListener('touchmove', handleMouseMove);
        document.removeEventListener('touchend', handleMouseUp);
      };
    }
  }, [isDragging, handleMouseMove, handleMouseUp]);

  const renderHourLabels = () => {
    const labels = [];
    const totalHours = Math.floor(totalMinutes / 60);
    const step = isMobile ? Math.ceil(totalHours / 4) : Math.ceil(totalHours / 8);

    for (let i = 0; i <= totalHours; i += step) {
      const minutes = startMinutes + i * 60;
      const angle = minutesToAngle(minutes);
      const angleRad = ((angle - 90) * Math.PI) / 180;
      const labelRadius = radius + labelRadiusOffset;
      const x = center + labelRadius * Math.cos(angleRad);
      const y = center + labelRadius * Math.sin(angleRad);

      const displayHour = (minutes / 60) % 24;

      labels.push(
        <text
          key={`hour-${i}`}
          x={x}
          y={y}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="var(--chart-label)"
          fontSize="12"
          fontWeight="600"
        >
          {formatHourTo12Hour(Math.floor(displayHour))}
        </text>
      );
    }

    return labels;
  };

  const getTextColor = (_hexColor: string): string => {
    return '#ffffff';
  };

  const renderHourTicks = () => {
    const ticks = [];
    const totalHours = Math.floor(totalMinutes / 60);
    for (let i = 0; i <= totalHours; i++) {
      const angle = (i / totalHours) * 360;
      const angleRad = ((angle - 90) * Math.PI) / 180;
      const x1 = center + (radius + tickInnerOffset) * Math.cos(angleRad);
      const y1 = center + (radius + tickInnerOffset) * Math.sin(angleRad);
      const x2 = center + (radius + tickOuterOffset) * Math.cos(angleRad);
      const y2 = center + (radius + tickOuterOffset) * Math.sin(angleRad);

      ticks.push(
        <line
          key={`tick-${i}`}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="var(--chart-tick)"
          strokeWidth="2"
        />
      );
    }
    return ticks;
  };

  const renderHourSegments = () => {
    const segments = [];
    const totalHours = Math.floor(totalMinutes / 60);
    for (let hour = 0; hour < totalHours; hour++) {
      const startAngle = (hour / totalHours) * 360;
      const endAngle = ((hour + 1) / totalHours) * 360;
      const startAngleRad = ((startAngle - 90) * Math.PI) / 180;
      const endAngleRad = ((endAngle - 90) * Math.PI) / 180;

      const x1 = center + innerRadius * Math.cos(startAngleRad);
      const y1 = center + innerRadius * Math.sin(startAngleRad);
      const x2 = center + radius * Math.cos(startAngleRad);
      const y2 = center + radius * Math.sin(startAngleRad);
      const x3 = center + radius * Math.cos(endAngleRad);
      const y3 = center + radius * Math.sin(endAngleRad);
      const x4 = center + innerRadius * Math.cos(endAngleRad);
      const y4 = center + innerRadius * Math.sin(endAngleRad);

      const path = `
        M ${x1} ${y1}
        L ${x2} ${y2}
        A ${radius} ${radius} 0 0 1 ${x3} ${y3}
        L ${x4} ${y4}
        A ${innerRadius} ${innerRadius} 0 0 0 ${x1} ${y1}
        Z
      `;

      segments.push(
        <path
          key={`segment-${hour}`}
          d={path}
          fill="var(--chart-segment)"
          stroke="none"
        />
      );
    }
    return segments;
  };

  const renderHourDividers = () => {
    const dividers = [];
    const totalHours = Math.floor(totalMinutes / 60);
    for (let i = 0; i <= totalHours; i++) {
      const angle = (i / totalHours) * 360;
      const angleRad = ((angle - 90) * Math.PI) / 180;
      const x1 = center + innerRadius * Math.cos(angleRad);
      const y1 = center + innerRadius * Math.sin(angleRad);
      const x2 = center + radius * Math.cos(angleRad);
      const y2 = center + radius * Math.sin(angleRad);

      dividers.push(
        <line
          key={`divider-${i}`}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="var(--chart-divider)"
          strokeWidth="1.5"
        />
      );
    }
    return dividers;
  };

  const renderTimeBlocks = () => {
    return timeBlocks.map((block) => {
      const startMinutesBlock = timeStringToMinutes(block.startTime);
      const duration = calculateDuration(block.startTime, block.endTime);

      const startAngle = minutesToAngle(startMinutesBlock);
      const endAngle = startAngle + (duration / totalMinutes) * 360;

      const startAngleRad = ((startAngle - 90) * Math.PI) / 180;
      const endAngleRad = ((endAngle - 90) * Math.PI) / 180;

      const largeArc = endAngle - startAngle > 180 ? 1 : 0;

      const x1 = center + innerRadius * Math.cos(startAngleRad);
      const y1 = center + innerRadius * Math.sin(startAngleRad);
      const x2 = center + radius * Math.cos(startAngleRad);
      const y2 = center + radius * Math.sin(startAngleRad);
      const x3 = center + radius * Math.cos(endAngleRad);
      const y3 = center + radius * Math.sin(endAngleRad);
      const x4 = center + innerRadius * Math.cos(endAngleRad);
      const y4 = center + innerRadius * Math.sin(endAngleRad);

      const path = `
        M ${x1} ${y1}
        L ${x2} ${y2}
        A ${radius} ${radius} 0 ${largeArc} 1 ${x3} ${y3}
        L ${x4} ${y4}
        A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${x1} ${y1}
        Z
      `;

      const midAngle = (startAngle + endAngle) / 2;
      const midAngleRad = ((midAngle - 90) * Math.PI) / 180;
      const labelRadius = (radius + innerRadius) / 2;
      const labelX = center + labelRadius * Math.cos(midAngleRad);
      const labelY = center + labelRadius * Math.sin(midAngleRad);

      const arcSpanDeg = endAngle - startAngle;
      const arcLength = (arcSpanDeg / 360) * 2 * Math.PI * labelRadius;
      const radialWidth = radius - innerRadius;

      const charWidthLarge = 7;
      const charWidthSmall = 5.5;
      const availableWidth = Math.min(arcLength * 0.85, radialWidth * 1.2);

      let fontSize: number;
      let displayLabel: string;

      if (duration < 20) {
        fontSize = 0;
        displayLabel = '';
      } else if (availableWidth < charWidthSmall * 2) {
        fontSize = 0;
        displayLabel = '';
      } else if (availableWidth < charWidthLarge * block.label.length) {
        fontSize = 10;
        const maxChars = Math.floor(availableWidth / charWidthSmall);
        if (maxChars < 3) {
          fontSize = 0;
          displayLabel = '';
        } else if (maxChars < block.label.length) {
          displayLabel = block.label.slice(0, maxChars - 1) + '\u2026';
        } else {
          displayLabel = block.label;
        }
      } else {
        fontSize = 12;
        displayLabel = block.label;
      }

      const rotationAngle = midAngle;
      const adjustedRotation =
        rotationAngle > 90 && rotationAngle < 270 ? rotationAngle + 180 : rotationAngle;

      const textColor = getTextColor(block.color);
      const isHovered = hoveredBlock?.id === block.id || activeBlock?.id === block.id;

      return (
        <g key={block.id}>
          <path
            d={path}
            fill={block.color}
            stroke="var(--chart-segment)"
            strokeWidth="2"
            className="cursor-pointer transition-opacity"
            opacity={isHovered ? 0.85 : 1}
            onClick={() => onBlockClick(block)}
            onMouseEnter={() => setHoveredBlock(block)}
            onMouseLeave={() => setHoveredBlock(null)}
          />
          {fontSize > 0 && displayLabel && (
            <text
              x={labelX}
              y={labelY}
              textAnchor="middle"
              dominantBaseline="middle"
              transform={`rotate(${adjustedRotation}, ${labelX}, ${labelY})`}
              fill={textColor}
              fontWeight="600"
              pointerEvents="none"
              style={{ fontSize: `${fontSize}px` }}
            >
              {displayLabel}
            </text>
          )}
        </g>
      );
    });
  };

  const renderDragPreview = () => {
    if (!isDragging || !hasMovedEnough || dragStart === null || dragProgress < 5) return null;

    const startMinutes = dragStart;
    const duration = dragProgress;
    const endMinutesAbsolute = dragStart + duration;

    const startAngle = minutesToAngle(startMinutes);
    const endAngle = minutesToAngle(endMinutesAbsolute);

    const startAngleRad = ((startAngle - 90) * Math.PI) / 180;
    const endAngleRad = ((endAngle - 90) * Math.PI) / 180;

    const largeArc = dragProgress > totalMinutes / 2 ? 1 : 0;

    const x1 = center + innerRadius * Math.cos(startAngleRad);
    const y1 = center + innerRadius * Math.sin(startAngleRad);
    const x2 = center + radius * Math.cos(startAngleRad);
    const y2 = center + radius * Math.sin(startAngleRad);
    const x3 = center + radius * Math.cos(endAngleRad);
    const y3 = center + radius * Math.sin(endAngleRad);
    const x4 = center + innerRadius * Math.cos(endAngleRad);
    const y4 = center + innerRadius * Math.sin(endAngleRad);

    const path = `
      M ${x1} ${y1}
      L ${x2} ${y2}
      A ${radius} ${radius} 0 ${largeArc} 1 ${x3} ${y3}
      L ${x4} ${y4}
      A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${x1} ${y1}
      Z
    `;

    return (
      <g className="pointer-events-none">
        <defs>
          <linearGradient id="dragGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#DBEAFE" />
            <stop offset="100%" stopColor="#E9D5FF" />
          </linearGradient>
        </defs>
        <path
          d={path}
          fill="url(#dragGradient)"
          opacity="0.7"
          stroke="#9CA3AF"
          strokeWidth="2"
          strokeDasharray="5,5"
        />
      </g>
    );
  };

  // Center display: drag state > activeBlock/hoveredBlock > resting total > empty
  const renderCenterDisplay = () => {
    const totalScheduledMinutes = timeBlocks.reduce(
      (sum, b) => sum + calculateDuration(b.startTime, b.endTime),
      0
    );

    const formatTotalTime = (mins: number) => {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      if (h === 0) return `${m}m`;
      if (m === 0) return `${h}h`;
      return `${h}h ${m}m`;
    };

    // Drag in progress
    if (isDragging && hasMovedEnough && dragStart !== null && dragProgress >= 5) {
      const startLabel = formatTo12Hour(minutesToTimeString(dragStart));
      const endLabel = formatTo12Hour(
        minutesToTimeString((dragStart + dragProgress) % (24 * 60))
      );
      const durationLabel = formatDuration(dragProgress);
      const timeFontSize = isMobile ? 12 : 14;
      const durationFontSize = isMobile ? 10 : 11;
      return (
        <g pointerEvents="none">
          <text
            x={center}
            y={center - 9}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="#93c5fd"
            fontWeight="600"
            fontSize={timeFontSize}
          >
            {startLabel} → {endLabel}
          </text>
          <text
            x={center}
            y={center + 9}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="var(--chart-tick)"
            fontSize={durationFontSize}
          >
            {durationLabel}
          </text>
        </g>
      );
    }

    // Hovered/active block (segment hover or list hover)
    const displayBlock = activeBlock ?? hoveredBlock;
    if (displayBlock) {
      const duration = calculateDuration(displayBlock.startTime, displayBlock.endTime);
      const nameFontSize = isMobile ? 13 : 15;
      const detailFontSize = isMobile ? 10 : 11;
      return (
        <g pointerEvents="none">
          <text
            x={center}
            y={center - 14}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="var(--chart-label)"
            fontWeight="600"
            fontSize={nameFontSize}
          >
            {displayBlock.label}
          </text>
          <text
            x={center}
            y={center + 3}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="var(--chart-tick)"
            fontSize={detailFontSize}
          >
            {formatTo12Hour(displayBlock.startTime)} – {formatTo12Hour(displayBlock.endTime)}
          </text>
          <text
            x={center}
            y={center + 17}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="var(--chart-tick)"
            fontSize={detailFontSize}
            opacity="0.7"
          >
            {formatDuration(duration)}
          </text>
        </g>
      );
    }

    // Resting: total scheduled time
    if (totalScheduledMinutes > 0) {
      const bigFontSize = isMobile ? 20 : 26;
      const smallFontSize = isMobile ? 10 : 12;
      return (
        <g pointerEvents="none">
          <text
            x={center}
            y={center - 9}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="var(--chart-label)"
            fontWeight="700"
            fontSize={bigFontSize}
          >
            {formatTotalTime(totalScheduledMinutes)}
          </text>
          <text
            x={center}
            y={center + bigFontSize * 0.65}
            textAnchor="middle"
            dominantBaseline="middle"
            fill="var(--chart-tick)"
            fontSize={smallFontSize}
            opacity="0.7"
          >
            scheduled today
          </text>
        </g>
      );
    }

    return null;
  };

  return (
    <div className="flex-1 flex items-center justify-center overflow-hidden select-none">
      <svg
        ref={svgRef}
        width={canvasSize}
        height={canvasSize}
        className="cursor-crosshair block"
        style={{
          maxWidth: '100%',
          height: 'auto',
          maxHeight: '100vh',
          margin: '0 auto',
          touchAction: isMobile ? 'none' : 'auto',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {/* Background circles */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--chart-ring)"
          strokeWidth="2"
        />
        <circle
          cx={center}
          cy={center}
          r={innerRadius}
          fill="none"
          stroke="var(--chart-inner-ring)"
          strokeWidth="2"
        />

        {renderHourSegments()}
        {renderHourDividers()}
        {renderHourTicks()}
        {renderTimeBlocks()}
        {renderDragPreview()}
        {renderHourLabels()}

        {/* Empty state affordance */}
        {timeBlocks.length === 0 && !isDragging && (
          <g>
            <text
              x={center}
              y={center - 12}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="var(--chart-label)"
              fontSize={isMobile ? '13' : '15'}
              fontWeight="500"
              opacity="0.7"
            >
              {isMobile ? 'Drag on ring' : 'Click & drag on the ring'}
            </text>
            <text
              x={center}
              y={center + 12}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="var(--chart-tick)"
              fontSize={isMobile ? '11' : '12'}
              opacity="0.6"
            >
              to add time blocks
            </text>
          </g>
        )}

        {renderCenterDisplay()}
      </svg>
    </div>
  );
}

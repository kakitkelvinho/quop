"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type WheelEvent,
} from "react";
import { Scatter } from "react-chartjs-2";
import {
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Title,
  Tooltip,
  type ChartConfiguration,
  type Plugin,
} from "chart.js";

import {
  AxisLabelsIcon,
  DotsAndLineIcon,
  DotsOnlyIcon,
  FitFigureIcon,
  GridIcon,
  PencilIcon,
  FontIcon,
  JoinDotsIcon,
  LegendIcon,
  LineOnlyIcon,
  ResetZoomIcon,
  SaveIcon,
  ScrollIcon,
  StyleIcon,
  ThemeIcon,
  TickAxesIcon,
  TitleIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/plotters/chart-icons";
import { CHART_STYLE_FONTS, MATPLOTLIB_FONT_FAMILY, PDF_FONT, SVG_FONT_ALIASES } from "@/components/plotters/chart-fonts";
import {
  CHART_STYLE_PALETTES,
  CLASSIC_FONT_FAMILY,
  setChartStyle,
  useChartStyle,
} from "@/components/plotters/chart-style";
import {
  applySeriesStyles,
  figureData,
  figureOptions,
  figurePresentation,
  type Bounds,
  type FigureState,
  type FigureTarget,
  type LegendMarker,
  type Series,
  type SeriesStyle,
  type XFormat,
} from "@/components/plotters/figure-spec";
import { axisLabelBounds, axisTickBounds, scaleAnnotationBounds, chartTitleBounds, matplotlibFrame } from "@/components/plotters/matplotlib-skin";
import { automaticScaleExponent } from "./axis-scaling";
import { autoscaleYBounds } from "./series-autoscale";
import { InlineChartText } from "./inline-chart-text";
import { AxisScaleEditor } from "./axis-scale-editor";
import { EXPORT_FORMATS, exportOptions, type ExportFormat } from "./export-format";
import { ChartFeatures, ChartZoomMenu, type ChartFeature } from "./chart-features";
import { renderChartPdf } from "@/components/plotters/pdf-export";
import { renderChartSvg } from "@/components/plotters/svg-export";
import { useCoarsePointer } from "@/components/use-coarse-pointer";
import { fingerSizedBoxes, TOUCH_TARGET_PX, type LegendBox } from "./legend-targets";
import { useZoomMode } from "./use-zoom-mode";
import { boxZoomAxes, zoomAxes } from "@/components/plotters/box-zoom";
import { FontGrip } from "@/components/plotters/font-grip";
import { LegendEditor } from "@/components/plotters/legend-editor";
import { SignIcon } from "@/components/sign-icon";

ChartJS.register(
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
);

const FONT_OPTIONS = [
  { label: "Computer Modern", value: MATPLOTLIB_FONT_FAMILY },
  { label: "Trebuchet MS", value: CLASSIC_FONT_FAMILY },
  { label: "Times New Roman", value: '"Times New Roman", Times, serif' },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Garamond", value: 'Garamond, "Times New Roman", serif' },
  { label: "Palatino", value: 'Palatino, "Palatino Linotype", serif' },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Courier New", value: '"Courier New", Courier, monospace' },
];

/** The plot's dots and lines: both, the dots alone, or the line alone. */
type PlotMode = "both" | "points" | "line";

const PLOT_MODES: { mode: PlotMode; label: string; icon: ReactNode }[] = [
  { mode: "both", label: "Dots and line", icon: <DotsAndLineIcon /> },
  { mode: "points", label: "Dots only", icon: <DotsOnlyIcon /> },
  { mode: "line", label: "Line only", icon: <LineOnlyIcon /> },
];

/** The least a drag of the figure's corner leaves it, in CSS pixels; there is no most. */
const MIN_FIGURE = { width: 280, height: 220 };
/** Where a blank label's editor opens: under the x ticks, beside the y ticks. */
const BLANK_LABEL_BOUNDS = {
  x: { left: "30%", top: "calc(100% - 34px)", width: "40%", height: "28px" },
  y: { left: "2px", top: "30%", width: "28px", height: "40%" },
};

const FIGURE_NUDGE_PX = 20;

type FigureSize = { width: number; height: number };

function downloadUrl(href: string, fileName: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  link.click();
}

type DragSelection =
  | {
      /** a box dragged across the plot, to zoom in on what it holds */
      axis: "box";
      chartAreaBottom: number;
      chartAreaLeft: number;
      chartAreaRight: number;
      chartAreaTop: number;
      chartHeight: number;
      chartWidth: number;
      currentX: number;
      currentY: number;
      control: boolean;
      startX: number;
      startY: number;
    }
  | {
      axis: "pan-y";
      currentY: number;
    }
  | {
      axis: "pan-x";
      currentX: number;
    };

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

function getDocumentColorMode(): "light" | "dark" {
  if (typeof document === "undefined") {
    return "light";
  }

  return document.documentElement.dataset.mode === "dark" ? "dark" : "light";
}

function parseIntegerDraft(
  draft: string,
  fallback: number,
  minimum?: number,
  maximum?: number,
) {
  const parsed = Number.parseInt(draft, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  if (minimum !== undefined && parsed < minimum) {
    return minimum;
  }

  if (maximum !== undefined && parsed > maximum) {
    return maximum;
  }

  return parsed;
}

function extractFinitePoints(series: Series[]) {
  const points: Array<{ x: number; y: number }> = [];

  for (const { points: entries } of series) {
    for (const entry of entries) {
      const x = Number(entry.x);
      const y = Number(entry.y);

      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        continue;
      }

      points.push({ x, y });
    }
  }

  return points;
}

function buildBaseBounds(series: Series[]): Bounds {
  const points = extractFinitePoints(series);

  if (points.length === 0) {
    return { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
  }

  let xMin = Number.POSITIVE_INFINITY;
  let xMax = Number.NEGATIVE_INFINITY;
  let yMin = Number.POSITIVE_INFINITY;
  let yMax = Number.NEGATIVE_INFINITY;

  for (const point of points) {
    xMin = Math.min(xMin, point.x);
    xMax = Math.max(xMax, point.x);
    yMin = Math.min(yMin, point.y);
    yMax = Math.max(yMax, point.y);
  }

  const xRange = xMax - xMin || Math.max(Math.abs(xMax), 1);
  const yRange = yMax - yMin || Math.max(Math.abs(yMax), 1);

  return {
    xMin: xMin - xRange * 0.02,
    xMax: xMax + xRange * 0.02,
    yMin: yMin - yRange * 0.08,
    yMax: yMax + yRange * 0.08,
  };
}

function buildDataSignature(series: Series[]) {
  const points = extractFinitePoints(series);
  const baseBounds = buildBaseBounds(series);
  const datasetSummary = series
    .map(({ label, points: entries }, index) => {
      const first = entries[0];
      const last = entries[entries.length - 1];

      return [
        index,
        label,
        entries.length,
        first ? `${Number(first.x)}:${Number(first.y)}` : "",
        last ? `${Number(last.x)}:${Number(last.y)}` : "",
      ].join("|");
    })
    .join("||");

  return [
    points.length,
    baseBounds.xMin,
    baseBounds.xMax,
    baseBounds.yMin,
    baseBounds.yMax,
    datasetSummary,
  ].join("::");
}

function normalizeXBounds(base: Bounds, nextMin: number, nextMax: number) {
  const baseRange = base.xMax - base.xMin || 1;
  const minimumRange = Math.max(baseRange * 0.002, 1e-12);
  let xMin = nextMin;
  let xMax = nextMax;

  if (xMax - xMin < minimumRange) {
    const center = (xMin + xMax) / 2;
    xMin = center - minimumRange / 2;
    xMax = center + minimumRange / 2;
  }

  const nextRange = xMax - xMin;

  if (nextRange >= baseRange) {
    return { xMin: base.xMin, xMax: base.xMax };
  }

  if (xMin < base.xMin) {
    xMax += base.xMin - xMin;
    xMin = base.xMin;
  }

  if (xMax > base.xMax) {
    xMin -= xMax - base.xMax;
    xMax = base.xMax;
  }

  return { xMin, xMax };
}

function normalizeYBounds(base: Bounds, nextMin: number, nextMax: number) {
  const baseRange = base.yMax - base.yMin || 1;
  const minimumRange = Math.max(baseRange * 0.002, 1e-12);
  let yMin = nextMin;
  let yMax = nextMax;

  if (yMax - yMin < minimumRange) {
    const center = (yMin + yMax) / 2;
    yMin = center - minimumRange / 2;
    yMax = center + minimumRange / 2;
  }

  const nextRange = yMax - yMin;

  if (nextRange >= baseRange) {
    return { yMin: base.yMin, yMax: base.yMax };
  }

  if (yMin < base.yMin) {
    yMax += base.yMin - yMin;
    yMin = base.yMin;
  }

  if (yMax > base.yMax) {
    yMin -= yMax - base.yMax;
    yMax = base.yMax;
  }

  return { yMin, yMax };
}

function getCanvasPoint(
  chart: ChartJS<"scatter">,
  clientX: number,
  clientY: number,
) {
  const rect = chart.canvas.getBoundingClientRect();

  return {
    x: ((clientX - rect.left) / rect.width) * chart.width,
    y: ((clientY - rect.top) / rect.height) * chart.height,
  };
}

export type InteractiveScatterChartProps = {
  series: Series[];
  /** the axis labels it starts with; the toolbar can change them */
  xLabel: string;
  yLabel?: string;
  /** omitted: no legend */
  legend?: LegendMarker;
  /** the title it starts with; omitted, none */
  title?: string;
  /** writes the x axis as something other than plain numbers (a Clock column) */
  xFormat?: XFormat;
  /** the point size it starts with */
  pointSize?: number;
  /** false: never animate, for a chart redrawn as a slider moves or too big to animate */
  animate?: boolean;
};

function InteractiveScatterChartInner({
  series,
  xLabel: initialXAxisLabel,
  yLabel: yLabelOverride,
  onYLabelChange: setYAxisLabel,
  legend,
  title: initialChartTitle = "",
  xFormat,
  pointSize: initialPointSize = 3,
  animate = true,
}: InteractiveScatterChartProps & { onYLabelChange: (value: string | undefined) => void }) {
  const chartRef = useRef<ChartJS<"scatter"> | null>(null);
  const [inlineEditing, setInlineEditing] = useState<{ kind: "x" | "y" | "title"; original: string; yLabelOverride?: string; bounds: NonNullable<ReturnType<typeof axisLabelBounds>> } | null>(null);
  const [titleArea, setTitleArea] = useState<ReturnType<typeof chartTitleBounds>>(null);
  const tickTargetsRef = useRef<Partial<Record<"x" | "y", HTMLButtonElement | null>>>({});
  const panStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [scaleEditorAxis, setScaleEditorAxis] = useState<"x" | "y" | null>(null);
  const [tickAreas, setTickAreas] = useState<Record<"x" | "y", ReturnType<typeof axisTickBounds>>>({ x: null, y: null });
  const [scaleAreas, setScaleAreas] = useState<Record<"x" | "y", ReturnType<typeof scaleAnnotationBounds>>>({ x: null, y: null });
  const [axisLabelAreas, setAxisLabelAreas] = useState<{
    x: ReturnType<typeof axisLabelBounds>;
    y: ReturnType<typeof axisLabelBounds>;
  }>({ x: null, y: null });
  const axisLabelTargets = useMemo<Plugin<"scatter">>(() => ({
    id: "axisLabelTargets",
    afterLayout(chart) {
      const next = { x: axisLabelBounds(chart, "x"), y: axisLabelBounds(chart, "y") };
      setAxisLabelAreas((current) =>
        JSON.stringify(current) === JSON.stringify(next) ? current : next,
      );
      const ticks = { x: axisTickBounds(chart, "x"), y: axisTickBounds(chart, "y") };
      const annotations = { x: scaleAnnotationBounds(chart, "x"), y: scaleAnnotationBounds(chart, "y") };
      setTickAreas((current) => JSON.stringify(current) === JSON.stringify(ticks) ? current : ticks);
      setScaleAreas((current) => JSON.stringify(current) === JSON.stringify(annotations) ? current : annotations);
      const title = chartTitleBounds(chart);
      setTitleArea((current) => JSON.stringify(current) === JSON.stringify(title) ? current : title);
    },
  }), []);
  const [dragSelection, setDragSelection] = useState<DragSelection | null>(
    null,
  );
  const touch = useCoarsePointer();
  const [zoomMode, setZoomMode] = useZoomMode();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDragSelection(null);
      if (event.key === "Control") setDragSelection((current) => current?.axis === "box" ? { ...current, control: event.type === "keydown" } : current);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); };
  }, []);
  const [scrollZoomEnabled, setScrollZoomEnabled] = useState(false);
  const [colorMode, setColorMode] = useState<"light" | "dark">("light");
  const chartStyle = useChartStyle();
  const isMatplotlib = chartStyle === "matplotlib";

  useEffect(() => {
    const root = document.documentElement;
    const syncColorMode = () => {
      setColorMode(getDocumentColorMode());
    };

    syncColorMode();

    const observer = new MutationObserver(syncColorMode);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-mode"],
    });

    return () => {
      observer.disconnect();
    };
  }, []);
  // The canvas draws with whatever font is ready; once Computer Modern has
  // loaded, draw again so the first paint's fallback serif doesn't stick.
  useEffect(() => {
    let cancelled = false;
    document.fonts
      ?.load(`16px ${MATPLOTLIB_FONT_FAMILY}`)
      .then(() => {
        if (!cancelled) chartRef.current?.update("none");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const [plotMode, setPlotMode] = useState<PlotMode>("both");
  const joinedPoints = plotMode !== "points";
  const showPoints = plotMode !== "line";
  const stageRef = useRef<HTMLDivElement>(null);
  const resizeStartRef = useRef<({ x: number; y: number } & FigureSize) | null>(null);
  const resizeHandleRef = useRef<HTMLButtonElement>(null);
  // null: the size the page gives it; dragging the corner sets one
  const [figureSize, setFigureSize] = useState<FigureSize | null>(null);
  // the user's legend labels and line colours, by series index
  const [seriesStyles, setSeriesStyles] = useState<Record<number, SeriesStyle>>({});
  // the toolbar's choice is for every series, so it overrides any one's own
  function chooseAll(mode: PlotMode) {
    setPlotMode(mode);
    setSeriesStyles((current) => {
      const next: Record<number, SeriesStyle> = {};
      for (const [index, style] of Object.entries(current)) {
        next[Number(index)] = { label: style.label, color: style.color };
      }
      return next;
    });
  }
  const styledSeries = useMemo(() => applySeriesStyles(series, seriesStyles), [series, seriesStyles]);
  const [fontControlsOpen, setFontControlsOpen] = useState(false);
  // a font picked here wins over the style's, in either style
  const [pickedFontFamily, setPickedFontFamily] = useState<string | undefined>(undefined);
  const fontFamily = pickedFontFamily ?? CHART_STYLE_FONTS[chartStyle];
  const [pointSizeControlsOpen, setPointSizeControlsOpen] = useState(false);
  const [pointSize, setPointSize] = useState(initialPointSize);
  const [titleControlsOpen, setTitleControlsOpen] = useState(false);
  const [chartTitle, setChartTitle] = useState(initialChartTitle);
  const [chartTitleFontSize, setChartTitleFontSize] = useState(18);
  const [axisControlsOpen, setAxisControlsOpen] = useState(false);
  function editAxisLabel(axis: "x" | "y") {
    // a blank label has no drawn bounds yet; once typing draws it, its own bounds take over
    const bounds = axisLabelAreas[axis] ?? BLANK_LABEL_BOUNDS[axis];
    setInlineEditing({ kind: axis, original: axis === "x" ? xAxisLabel : yAxisLabel, yLabelOverride, bounds });
  }
  function editTitle() {
    setInlineEditing({ kind: "title", original: chartTitle, bounds: titleArea ?? { left: "25%", top: "4px", width: "50%", height: "28px" } });
  }
  const [xAxisLabel, setXAxisLabel] = useState(initialXAxisLabel);
  const presentation = figurePresentation(styledSeries, yLabelOverride, legend);
  const yAxisLabel = presentation.yLabel;
  const [axisLabelFontSize, setAxisLabelFontSize] = useState(14);
  // which series' legend entry is open for editing, and where each entry is on the plot
  const [editingSeries, setEditingSeries] = useState<number | null>(null);
  const [legendBoxes, setLegendBoxes] = useState<LegendBox[]>([]);
  const legendTargets = useMemo<Plugin<"scatter">>(() => ({
    id: "legendTargets",
    afterDraw(chart) {
      // legendHitBoxes is Chart.js's own bookkeeping, laid out before every draw
      const hitBoxes = (chart.legend as unknown as { legendHitBoxes?: LegendBox[] } | undefined)?.legendHitBoxes ?? [];
      const next = chart.legend?.options.display
        ? hitBoxes.map(({ left, top, width, height }) => ({ left, top, width, height }))
        : [];
      setLegendBoxes((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    },
  }), []);
  const [legendFontSize, setLegendFontSize] = useState(12);
  // null: the chart style's own grid
  const [gridlines, setGridlines] = useState<boolean | null>(null);
  const [tickControlsOpen, setTickControlsOpen] = useState(false);
  const [xTickExponent, setXTickExponent] = useState(0);
  const [yTickExponent, setYTickExponent] = useState(0);
  const [xScaleAutomatic, setXScaleAutomatic] = useState(false);
  const [yScaleAutomatic, setYScaleAutomatic] = useState(false);
  // null: automatic, from the ticks on the axis
  const [xTickDecimalPlaces, setXTickDecimalPlaces] = useState<number | null>(null);
  const [yTickDecimalPlaces, setYTickDecimalPlaces] = useState<number | null>(null);
  const [xTickDecimalPlacesDraft, setXTickDecimalPlacesDraft] = useState("");
  const [yTickDecimalPlacesDraft, setYTickDecimalPlacesDraft] = useState("");
  const [xTickFontSize, setXTickFontSize] = useState(12);
  const [yTickFontSize, setYTickFontSize] = useState(12);
  const [saveFormat, setSaveFormat] = useState<ExportFormat>("png");
  const [saveControlsOpen, setSaveControlsOpen] = useState(false);
  const [saveHighQuality, setSaveHighQuality] = useState(true);
  const [saveWhiteBackground, setSaveWhiteBackground] = useState(true);
  const baseBounds = useMemo(() => buildBaseBounds(series), [series]);
  const scaleSamples = useMemo(() => {
    const samples = { x: 0, y: 0 };
    for (const entry of series) for (const point of entry.points) {
      if (Math.abs(point.x) > Math.abs(samples.x)) samples.x = point.x;
      if (Math.abs(point.y) > Math.abs(samples.y)) samples.y = point.y;
    }
    return samples;
  }, [series]);
  const [manualViewport, setViewport] = useState<Bounds>(baseBounds);
  const [autoscaleSeries, setAutoscaleSeries] = useState<number | null>(null);
  const [autoscaleControlsOpen, setAutoscaleControlsOpen] = useState(false);
  const [autoscalePaddingPercent, setAutoscalePaddingPercent] = useState(8);
  const viewport = useMemo(() => {
    if (autoscaleSeries === null) return manualViewport;
    const bounds = autoscaleYBounds(series[autoscaleSeries], manualViewport, autoscalePaddingPercent);
    return bounds ? { ...manualViewport, ...bounds } : manualViewport;
  }, [manualViewport, autoscaleSeries, autoscalePaddingPercent, series]);

  function stopAutoscale() {
    setViewport(viewport);
    setAutoscaleSeries(null);
  }
  const xScaleExponent = xFormat?.kind === "clock" ? 0 : xScaleAutomatic ? automaticScaleExponent(viewport.xMin, viewport.xMax) : xTickExponent;
  const yScaleExponent = yScaleAutomatic ? automaticScaleExponent(viewport.yMin, viewport.yMax) : yTickExponent;
  const xTickMultiplier = 10 ** -xScaleExponent;
  const yTickMultiplier = 10 ** -yScaleExponent;

  function editAxisScale(axis: "x" | "y") {
    if (axis === "x" && xFormat?.kind === "clock") return;
    setScaleEditorAxis(axis);
  }

  function closeScaleEditor() {
    setScaleEditorAxis(null);
    if (scaleEditorAxis) tickTargetsRef.current[scaleEditorAxis]?.focus({ preventScroll: true });
  }

  function zoomY(factor: number, anchor?: number) {
    setAutoscaleSeries(null);
    setViewport(() => {
      const current = viewport;
      const center = anchor ?? (current.yMin + current.yMax) / 2;
      const next = normalizeYBounds(
        baseBounds,
        center - (center - current.yMin) * factor,
        center + (current.yMax - center) * factor,
      );

      return { ...current, ...next };
    });
  }

  function zoomStep(factor: number) {
    const axes = zoomAxes(zoomMode, false);
    if (axes.y && !axes.x) { zoomY(factor); return; }
    setViewport((current) => {
      const xCenter = (current.xMin + current.xMax) / 2;
      const yCenter = (current.yMin + current.yMax) / 2;
      const nextX = normalizeXBounds(
        baseBounds,
        xCenter - (xCenter - current.xMin) * factor,
        xCenter + (current.xMax - xCenter) * factor,
      );
      const nextY = normalizeYBounds(
        baseBounds,
        yCenter - (yCenter - current.yMin) * factor,
        yCenter + (current.yMax - yCenter) * factor,
      );

      return { ...current, ...(axes.x ? nextX : {}), ...(axes.y && autoscaleSeries === null ? nextY : {}) };
    });
  }

  function panX(previousPixel: number, nextPixel: number, chart: ChartJS<"scatter">) {
    const xScale = chart.scales.x;
    const previousValue = xScale.getValueForPixel(previousPixel);
    const nextValue = xScale.getValueForPixel(nextPixel);

    if (previousValue === undefined || nextValue === undefined) {
      return;
    }

    const shift = previousValue - nextValue;
    setViewport((current) => {
      const next = normalizeXBounds(
        baseBounds,
        current.xMin + shift,
        current.xMax + shift,
      );

      return { ...current, ...next };
    });
  }

  function resetZoom() {
    setAutoscaleSeries(null);
    setViewport(baseBounds);
    clearDragSelection();
  }

  function clearDragSelection() {
    setDragSelection(null);
    panStartRef.current = null;
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    const chart = chartRef.current;

    if (!chart || event.button !== 0) {
      return;
    }

    const point = getCanvasPoint(chart, event.clientX, event.clientY);
    const chartArea = chart.chartArea;
    const isWithinPlot =
      point.x >= chartArea.left &&
      point.x <= chartArea.right &&
      point.y >= chartArea.top &&
      point.y <= chartArea.bottom;
    const isWithinYAxis =
      point.x >= 0 &&
      point.x < chartArea.left &&
      point.y >= chartArea.top &&
      point.y <= chartArea.bottom;
    const isWithinXAxis =
      point.x >= chartArea.left &&
      point.x <= chartArea.right &&
      point.y > chartArea.bottom &&
      point.y <= chart.height;

    if (!isWithinPlot && !isWithinYAxis && !isWithinXAxis) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    panStartRef.current = { x: point.x, y: point.y, moved: false };

    if (isWithinYAxis) {
      setDragSelection({
        axis: "pan-y",
        currentY: clamp(point.y, chartArea.top, chartArea.bottom),
      });
      return;
    }

    if (isWithinXAxis) {
      setDragSelection({
        axis: "pan-x",
        currentX: clamp(point.x, chartArea.left, chartArea.right),
      });
      return;
    }

    setDragSelection({
      axis: "box",
      chartAreaBottom: chartArea.bottom,
      chartAreaLeft: chartArea.left,
      chartAreaRight: chartArea.right,
      chartAreaTop: chartArea.top,
      chartHeight: chart.height,
      chartWidth: chart.width,
      currentX: point.x,
      currentY: point.y,
      control: event.ctrlKey,
      startX: point.x,
      startY: point.y,
    });
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const chart = chartRef.current;

    if (!chart || !dragSelection) {
      return;
    }

    const point = getCanvasPoint(chart, event.clientX, event.clientY);
    const chartArea = chart.chartArea;

    if (panStartRef.current) {
      const start = panStartRef.current;
      if (Math.hypot(point.x - start.x, point.y - start.y) > 4) start.moved = true;
      if (!start.moved && (dragSelection.axis === "pan-x" || dragSelection.axis === "pan-y")) return;
    }

    if (dragSelection.axis === "pan-y") {
      const nextY = clamp(point.y, chartArea.top, chartArea.bottom);
      const yScale = chart.scales.y;
      const previousValue = yScale.getValueForPixel(dragSelection.currentY);
      const nextValue = yScale.getValueForPixel(nextY);

      if (previousValue !== undefined && nextValue !== undefined) {
        const shift = previousValue - nextValue;
        setAutoscaleSeries(null);
        setViewport(() => {
          const current = viewport;
          const next = normalizeYBounds(
            baseBounds,
            current.yMin + shift,
            current.yMax + shift,
          );

          return { ...current, ...next };
        });
      }

      setDragSelection({
        ...dragSelection,
        currentY: nextY,
      });
      return;
    }

    if (dragSelection.axis === "pan-x") {
      const nextX = clamp(point.x, chartArea.left, chartArea.right);
      panX(dragSelection.currentX, nextX, chart);
      setDragSelection({
        ...dragSelection,
        currentX: nextX,
      });
      return;
    }

    setDragSelection({
      ...dragSelection,
      currentX: clamp(point.x, chartArea.left, chartArea.right),
      currentY: clamp(point.y, chartArea.top, chartArea.bottom),
      control: event.ctrlKey,
    });
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const chart = chartRef.current;

    if (!chart || !dragSelection) {
      return;
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const activeSelection = dragSelection;
    setDragSelection(null);

    if (activeSelection.axis === "pan-y" || activeSelection.axis === "pan-x") {
      if (panStartRef.current && !panStartRef.current.moved) editAxisScale(activeSelection.axis === "pan-x" ? "x" : "y");
      panStartRef.current = null;
      return;
    }

    const { x: wide, y: tall } = boxZoomAxes(
      activeSelection.currentX - activeSelection.startX,
      activeSelection.currentY - activeSelection.startY,
      zoomMode,
      event.ctrlKey,
    );

    if (!wide && !tall) {
      return;
    }

    const xScale = chart.scales.x;
    const yScale = chart.scales.y;
    const leftValue = xScale.getValueForPixel(Math.min(activeSelection.startX, activeSelection.currentX));
    const rightValue = xScale.getValueForPixel(Math.max(activeSelection.startX, activeSelection.currentX));
    const topValue = yScale.getValueForPixel(Math.min(activeSelection.startY, activeSelection.currentY));
    const bottomValue = yScale.getValueForPixel(Math.max(activeSelection.startY, activeSelection.currentY));

    if (tall && !wide) setAutoscaleSeries(null);
    setViewport(() => ({
      ...viewport,
      ...(wide && leftValue !== undefined && rightValue !== undefined
        ? normalizeXBounds(baseBounds, leftValue, rightValue)
        : {}),
      ...(tall && (!wide || autoscaleSeries === null) && topValue !== undefined && bottomValue !== undefined
        ? normalizeYBounds(baseBounds, Math.min(topValue, bottomValue), Math.max(topValue, bottomValue))
        : {}),
    }));
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    const chart = chartRef.current;

    if (!chart || !scrollZoomEnabled) {
      return;
    }

    const point = getCanvasPoint(chart, event.clientX, event.clientY);
    const chartArea = chart.chartArea;

    if (
      point.x < chartArea.left ||
      point.x > chartArea.right ||
      point.y < chartArea.top ||
      point.y > chartArea.bottom
    ) {
      return;
    }

    event.preventDefault();
    const yScale = chart.scales.y;
    const anchor = yScale.getValueForPixel(point.y);
    zoomY(event.deltaY < 0 ? 0.85 : 1.18, anchor);
  }

  function handleTickDecimalPlacesChange(axis: "x" | "y", draft: string) {
    if (axis === "x") {
      setXTickDecimalPlacesDraft(draft);
      // an empty field goes back to automatic
      setXTickDecimalPlaces(
        draft.trim() === "" ? null : parseIntegerDraft(draft, xTickDecimalPlaces ?? 2, 0, 12),
      );
      return;
    }

    setYTickDecimalPlacesDraft(draft);
    setYTickDecimalPlaces(
      draft.trim() === "" ? null : parseIntegerDraft(draft, yTickDecimalPlaces ?? 2, 0, 12),
    );
  }

  function getExportFileName() {
    const baseName = (chartTitle || xAxisLabel || yAxisLabel || "scatter-chart")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");

    return baseName || "scatter-chart";
  }

  /** The chart as an export draws it, every pixel measure times `scaleFactor`. */
  function buildExportConfig(scaleFactor: number): ChartConfiguration<"scatter"> {
    const target: FigureTarget = { kind: "export", scale: scaleFactor };
    const exportPlugins = saveWhiteBackground
      ? [
          matplotlibFrame,
          {
            id: "exportBackground",
            beforeDraw(exportChart: ChartJS<"scatter">) {
              const { ctx, width, height } = exportChart;
              ctx.save();
              ctx.globalCompositeOperation = "destination-over";
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, width, height);
              ctx.restore();
            },
          },
        ]
      : [matplotlibFrame];

    return {
      type: "scatter",
      data: figureData(styledSeries, figureState, target),
      options: figureOptions(figureState, target),
      plugins: exportPlugins,
    };
  }

  function setSeriesStyle(index: number, change: SeriesStyle) {
    setSeriesStyles((current) => ({ ...current, [index]: { ...current[index], ...change } }));
  }

  function resetSeriesStyle(index: number) {
    setSeriesStyles((current) => {
      const rest = { ...current };
      delete rest[index];
      return rest;
    });
  }

  function currentStageSize(): FigureSize {
    const box = stageRef.current?.getBoundingClientRect();
    return { width: box?.width ?? MIN_FIGURE.width, height: box?.height ?? MIN_FIGURE.height };
  }

  /** The figure at `from` plus a pointer's travel. */
  function resizeFigure(dx: number, dy: number, from: FigureSize) {
    setFigureSize({
      width: Math.max(MIN_FIGURE.width, Math.round(from.width + dx)),
      height: Math.max(MIN_FIGURE.height, Math.round(from.height + dy)),
    });
  }

  function handleSave() {
    const chart = chartRef.current;

    if (!chart) {
      return;
    }

    const scaleFactor = saveHighQuality ? 3 : 1;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = Math.max(1, Math.round(chart.width * scaleFactor));
    exportCanvas.height = Math.max(1, Math.round(chart.height * scaleFactor));
    const exportChart = new ChartJS(exportCanvas, buildExportConfig(scaleFactor));

    try {
      const imageUrl = exportChart.toBase64Image("image/png", 1);

      if (!imageUrl) {
        return;
      }

      downloadUrl(imageUrl, `${getExportFileName()}${saveHighQuality ? "-hq" : ""}.png`);
    } finally {
      exportChart.destroy();
    }
  }

  async function handleSaveSvg() {
    const chart = chartRef.current;

    if (!chart) {
      return;
    }

    const svg = await renderChartSvg(buildExportConfig(1), chart.width, chart.height, SVG_FONT_ALIASES);
    downloadUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, `${getExportFileName()}.svg`);
  }

  async function handleSavePdf() {
    const chart = chartRef.current;

    if (!chart) {
      return;
    }

    const svg = await renderChartSvg(buildExportConfig(1), chart.width, chart.height, SVG_FONT_ALIASES);
    downloadUrl(await renderChartPdf(svg, chart.width, chart.height, PDF_FONT), `${getExportFileName()}.pdf`);
  }

  // a box thin in one direction is drawn across the whole plot that way, so
  // it reads as the sweep it is
  const selectionStyle =
    dragSelection?.axis === "box"
      ? (() => {
          const d = dragSelection;
          const { x: wide, y: tall } = boxZoomAxes(d.currentX - d.startX, d.currentY - d.startY, zoomMode, d.control);
          const left = wide ? Math.min(d.startX, d.currentX) : d.chartAreaLeft;
          const right = wide ? Math.max(d.startX, d.currentX) : d.chartAreaRight;
          const top = tall ? Math.min(d.startY, d.currentY) : d.chartAreaTop;
          const bottom = tall ? Math.max(d.startY, d.currentY) : d.chartAreaBottom;
          return {
            left: `${(left / d.chartWidth) * 100}%`,
            width: `${((right - left) / d.chartWidth) * 100}%`,
            top: `${(top / d.chartHeight) * 100}%`,
            height: `${((bottom - top) / d.chartHeight) * 100}%`,
          };
        })()
      : null;

  const animateChart = animate && dragSelection?.axis !== "pan-y" && dragSelection?.axis !== "pan-x";
  const figureState = useMemo<FigureState>(() => ({
    style: chartStyle,
    fontFamily,
    pointSize,
    showPoints,
    joinedPoints,
    title: chartTitle,
    titleFontSize: chartTitleFontSize,
    xLabel: xAxisLabel,
    yLabel: yAxisLabel,
    axisLabelFontSize,
    legend: presentation.legend,
    legendFontSize,
    ...(gridlines === null ? {} : { gridlines }),
    xTicks: { multiplier: xTickMultiplier, decimalPlaces: xTickDecimalPlaces, fontSize: xTickFontSize },
    yTicks: { multiplier: yTickMultiplier, decimalPlaces: yTickDecimalPlaces, fontSize: yTickFontSize },
    xFormat,
    viewport,
    // panning redraws on every move: animating each would lag behind the pointer
    animate: animateChart,
  }), [
    chartStyle, fontFamily, pointSize, showPoints, joinedPoints, chartTitle,
    chartTitleFontSize, xAxisLabel, yAxisLabel, axisLabelFontSize, presentation.legend,
    legendFontSize, gridlines, xTickMultiplier, xTickDecimalPlaces, xTickFontSize,
    yTickMultiplier, yTickDecimalPlaces, yTickFontSize, xFormat, viewport, animateChart,
  ]);
  const chartData = useMemo(
    () => figureData(styledSeries, { style: chartStyle, pointSize, joinedPoints, showPoints }, { kind: "screen" }),
    [chartStyle, styledSeries, joinedPoints, showPoints, pointSize],
  );
  // UI overlays must not trigger a Chart.js update for every React render.
  const chartOptions = useMemo(
    () => figureOptions(figureState, { kind: "screen", theme: colorMode }),
    [figureState, colorMode],
  );
  const features: ChartFeature[] = [
    { label: "Reset zoom", description: "Restore the full x and y range", icon: <ResetZoomIcon />, run: resetZoom },
    { label: "Zoom in", description: "Narrow the axes chosen in Zoom mode", icon: <ZoomInIcon />, run: () => zoomStep(0.8) },
    { label: "Zoom out", description: "Widen the axes chosen in Zoom mode", icon: <ZoomOutIcon />, run: () => zoomStep(1.25) },
    { label: "Autoscale y", description: "Fit a selected series in the visible x range with padding", icon: <FitFigureIcon />, active: autoscaleSeries !== null, run: () => setAutoscaleControlsOpen((current) => !current) },
    { label: "Scroll zoom", description: "Use the mouse wheel to zoom vertically", icon: <ScrollIcon />, active: scrollZoomEnabled, run: () => setScrollZoomEnabled((current) => !current) },
    { label: "Points and lines", description: "Dot size, and whether the line joins them", icon: <JoinDotsIcon />, active: pointSizeControlsOpen, run: () => setPointSizeControlsOpen((current) => !current) },
    { label: "x-axis scale", description: xFormat?.kind === "clock" ? "Clock column uses times of day" : "Multiply by a power of ten · exponent · Auto", icon: <TickAxesIcon />, disabled: xFormat?.kind === "clock", run: () => editAxisScale("x") },
    { label: "y-axis scale", description: "Multiply by a power of ten · exponent · Auto", icon: <TickAxesIcon />, run: () => editAxisScale("y") },
    { label: "Title", description: "Edit chart title in place", icon: <TitleIcon />, run: editTitle },
    { label: "Title font size", description: "Adjust the title's font size", icon: <TitleIcon />, active: titleControlsOpen, run: () => setTitleControlsOpen((current) => !current) },
    { label: "Axis labels", description: "Edit x and y labels and their font size", icon: <AxisLabelsIcon />, active: axisControlsOpen, run: () => setAxisControlsOpen((current) => !current) },
    { label: "Legend", description: "Rename a series, pick its colour, show its dots or line", icon: <LegendIcon />, disabled: !presentation.legend, run: () => setEditingSeries(0) },
    { label: "Font", description: "Choose the chart font family", icon: <FontIcon />, active: fontControlsOpen, run: () => setFontControlsOpen((current) => !current) },
    { label: "Figure size", description: "Drag the corner, or use the arrow keys on it", icon: <ScrollIcon />, run: () => resizeHandleRef.current?.focus() },
    { label: "Reset figure size", description: "Back to the size the page gives it", icon: <FitFigureIcon />, disabled: !figureSize, run: () => setFigureSize(null) },
    { label: "Gridlines", description: "Draw or hide lines across the plot at each tick", icon: <GridIcon />, active: gridlines ?? !isMatplotlib, run: () => setGridlines((current) => !(current ?? !isMatplotlib)) },
    { label: "Ticks", description: "Set decimal places and tick font sizes", icon: <TickAxesIcon />, active: tickControlsOpen, run: () => setTickControlsOpen((current) => !current) },
    { label: isMatplotlib ? "Switch all charts to the Chart.js style" : "Switch all charts to the matplotlib style", description: "Change the shared chart style", icon: <StyleIcon />, run: () => setChartStyle(isMatplotlib ? "chartjs" : "matplotlib") },
    { label: colorMode === "dark" ? "Switch this chart to bright mode" : "Switch this chart to dark mode", description: "Change this chart's lighting", icon: <ThemeIcon />, run: () => setColorMode((current) => current === "dark" ? "light" : "dark") },
    { label: "Save…", description: "Download as PNG, SVG or PDF", icon: <SaveIcon />, active: saveControlsOpen, run: () => setSaveControlsOpen((current) => !current) },
  ];

  const addText = !chartTitle || !xAxisLabel || !yAxisLabel ? (
    <div className="chartAddText" onPointerDown={(event) => event.stopPropagation()}>
      {chartTitle ? null : <button type="button" aria-label="Add chart title" onClick={editTitle}>Add title</button>}
      {xAxisLabel ? null : <button type="button" aria-label="Add x-axis label" onClick={() => editAxisLabel("x")}>Add x label</button>}
      {yAxisLabel ? null : <button type="button" aria-label="Add y-axis label" onClick={() => editAxisLabel("y")}>Add y label</button>}
    </div>
  ) : null;

  return (
    <div
      className={`interactiveChart interactiveChart--${colorMode} interactiveChart--${chartStyle}${figureSize ? " interactiveChart--sized" : ""}`}
    >
      <div
        className="interactiveChart__stage"
        ref={stageRef}
        // on the plot itself, not on a label or legend entry laid over it; the
        // stage holds the pointer during a press, so it can be the target
        onDoubleClick={(event) => { if (event.target instanceof HTMLCanvasElement || event.target === event.currentTarget) resetZoom(); }}
        style={figureSize ? { width: figureSize.width, height: figureSize.height } : undefined}
        onPointerDown={handlePointerDown}
        onPointerCancel={clearDragSelection}
        onPointerLeave={clearDragSelection}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
      >
        <Scatter
          data={chartData}
          options={chartOptions}
          plugins={[matplotlibFrame, axisLabelTargets, legendTargets]}
          ref={chartRef}
        />
        {chartTitle ? (
          <button type="button" aria-label="Edit chart title" className="interactiveChart__axisLabelTarget" style={titleArea ?? undefined} onPointerDown={(event) => event.stopPropagation()} onClick={editTitle} />
        ) : null}
        {touch ? null : addText}
        {(["x", "y"] as const).map((axis) => tickAreas[axis] && !(axis === "x" && xFormat?.kind === "clock") ? (
          <button
            key={`ticks-${axis}`}
            ref={(element) => { tickTargetsRef.current[axis] = element; }}
            type="button"
            aria-label={`Edit ${axis}-axis scale`}
            title="Click to scale · drag to pan"
            className="interactiveChart__tickTarget"
            style={tickAreas[axis]}
            onClick={(event) => { if (event.detail === 0) editAxisScale(axis); }}
          />
        ) : null)}
        {(["x", "y"] as const).map((axis) => axisLabelAreas[axis] ? (
          <button
            key={axis}
            type="button"
            className="interactiveChart__axisLabelTarget"
            aria-label={`Edit ${axis}-axis label`}
            title={`Edit ${axis}-axis label`}
            style={axisLabelAreas[axis]}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => editAxisLabel(axis)}
          />
        ) : null)}
        {(["x", "y"] as const).map((axis) => scaleAreas[axis] ? (
          <button key={`scale-${axis}`} type="button" aria-label={`Edit ${axis}-axis scale factor`} title={`×10^${axis === "x" ? xScaleExponent : yScaleExponent}`} className="interactiveChart__axisLabelTarget" style={scaleAreas[axis]} onPointerDown={(event) => event.stopPropagation()} onClick={() => editAxisScale(axis)} />
        ) : null)}
        {inlineEditing ? (
          <InlineChartText
            key={inlineEditing.kind}
            kind={inlineEditing.kind}
            value={inlineEditing.kind === "title" ? chartTitle : inlineEditing.kind === "x" ? xAxisLabel : yAxisLabel}
            bounds={(inlineEditing.kind === "title" ? titleArea : axisLabelAreas[inlineEditing.kind]) ?? inlineEditing.bounds}
            fontFamily={fontFamily}
            fontSize={inlineEditing.kind === "title" ? chartTitleFontSize : axisLabelFontSize}
            onChange={(value) => { if (inlineEditing.kind === "title") setChartTitle(value); else if (inlineEditing.kind === "x") setXAxisLabel(value); else setYAxisLabel(value); }}
            onFontSize={inlineEditing.kind === "title" ? setChartTitleFontSize : setAxisLabelFontSize}
            onFinish={() => setInlineEditing(null)}
            onCancel={() => { if (inlineEditing.kind === "title") setChartTitle(inlineEditing.original); else if (inlineEditing.kind === "x") setXAxisLabel(inlineEditing.original); else setYAxisLabel(inlineEditing.yLabelOverride); setInlineEditing(null); }}
          />
        ) : null}
        {(touch ? fingerSizedBoxes(legendBoxes, TOUCH_TARGET_PX) : legendBoxes).map((box, index) => styledSeries[index] ? (
          // laid over where Chart.js drew the entry; none of it is in an exported figure
          <div
            key={`legend-${index}`}
            className="interactiveChart__legendEntry"
            style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="interactiveChart__legendTarget"
              // a pencil has no room beside a name on a phone, so there the entry opens the editor, which can also hide the series
              {...(touch
                ? {
                    "aria-label": `Edit ${styledSeries[index].label} in the legend`,
                    onClick: () => setEditingSeries(index),
                  }
                : {
                    "aria-label": `${styledSeries[index].hidden ? "Show" : "Hide"} ${styledSeries[index].label}`,
                    "aria-pressed": !styledSeries[index].hidden,
                    title: "Click to hide or show this series",
                    onClick: () => setSeriesStyle(index, { hidden: !styledSeries[index].hidden }),
                  })}
            />
            {touch ? null : (
              <button
                type="button"
                className="interactiveChart__legendPencil"
                aria-label={`Edit ${styledSeries[index].label} in the legend`}
                title="Rename, recolour or restyle this series"
                onClick={() => setEditingSeries(index)}
              >
                <SignIcon><PencilIcon /></SignIcon>
              </button>
            )}
          </div>
        ) : null)}
        {editingSeries !== null && legendBoxes[editingSeries] && series[editingSeries] ? (
          (() => {
            const box = legendBoxes[editingSeries];
            const palette = CHART_STYLE_PALETTES[chartStyle];
            const style = seriesStyles[editingSeries];
            const entry = series[editingSeries];
            return (
              <LegendEditor
                key={editingSeries}
                // on a phone the editor is nearly as wide as the plot, so it starts at the plot's edge
                anchor={{ left: touch ? 4 : Math.max(4, box.left), top: box.top + box.height + 4 }}
                label={style?.label ?? entry.label}
                color={style?.color ?? entry.color ?? palette[editingSeries % palette.length]}
                showPoints={style?.showPoints ?? entry.showPoints ?? showPoints}
                showLine={style?.showLine ?? entry.showLine ?? joinedPoints}
                fontSize={legendFontSize}
                changed={style !== undefined}
                onLabel={(label) => setSeriesStyle(editingSeries, { label })}
                onColor={(color) => setSeriesStyle(editingSeries, { color })}
                onShowPoints={(on) => setSeriesStyle(editingSeries, { showPoints: on })}
                onShowLine={(on) => setSeriesStyle(editingSeries, { showLine: on })}
                hidden={styledSeries[editingSeries]?.hidden ?? false}
                onHidden={(hidden) => setSeriesStyle(editingSeries, { hidden })}
                onFontSize={setLegendFontSize}
                onReset={() => resetSeriesStyle(editingSeries)}
                onClose={() => setEditingSeries(null)}
              />
            );
          })()
        ) : null}
        {selectionStyle ? (
          <div
            className={`interactiveChart__selection interactiveChart__selection--${dragSelection?.axis}`}
            style={selectionStyle}
          />
        ) : null}
        {/* while an axis's numbers are open for scaling, a grip on their frame sizes their text */}
        {scaleEditorAxis && tickAreas[scaleEditorAxis] ? (
          <div className="interactiveChart__tickBox" style={tickAreas[scaleEditorAxis]}>
            <FontGrip
              label={`${scaleEditorAxis} tick`}
              size={scaleEditorAxis === "x" ? xTickFontSize : yTickFontSize}
              onSize={scaleEditorAxis === "x" ? setXTickFontSize : setYTickFontSize}
            />
          </div>
        ) : null}
        {scaleEditorAxis ? (
          <AxisScaleEditor
            key={scaleEditorAxis}
            axis={scaleEditorAxis}
            exponent={scaleEditorAxis === "x" ? xScaleExponent : yScaleExponent}
            automatic={scaleEditorAxis === "x" ? xScaleAutomatic : yScaleAutomatic}
            sample={scaleSamples[scaleEditorAxis]}
            onChange={(exponent) => {
              if (scaleEditorAxis === "x") { setXScaleAutomatic(exponent === null); if (exponent !== null) setXTickExponent(exponent); }
              else { setYScaleAutomatic(exponent === null); if (exponent !== null) setYTickExponent(exponent); }
            }}
            onClose={closeScaleEditor}
          />
        ) : null}
        <button
          ref={resizeHandleRef}
          type="button"
          aria-label="Resize the figure"
          title="Drag to resize · double-click to reset"
          className="interactiveChart__resize"
          onDoubleClick={() => setFigureSize(null)}
          onKeyDown={(event) => {
            const step = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key];
            if (!step) return;
            event.preventDefault();
            resizeFigure(step[0] * FIGURE_NUDGE_PX, step[1] * FIGURE_NUDGE_PX, figureSize ?? currentStageSize());
          }}
          onPointerDown={(event) => {
            event.stopPropagation();
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            resizeStartRef.current = { x: event.clientX, y: event.clientY, ...currentStageSize() };
          }}
          onPointerMove={(event) => {
            const start = resizeStartRef.current;
            if (start) resizeFigure(event.clientX - start.x, event.clientY - start.y, start);
          }}
          onPointerUp={(event) => {
            resizeStartRef.current = null;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          }}
        />
      </div>
      {touch ? addText : null}

      <div className="interactiveChart__footer">
        <div className="interactiveChart__footerStart">
          <ChartZoomMenu mode={zoomMode} onModeChange={(mode) => { setZoomMode(mode); clearDragSelection(); }} zoomOut={() => zoomStep(1.25)} zoomIn={() => zoomStep(0.8)} resetZoom={resetZoom} />
          <button
            type="button"
            className={`interactiveChart__iconButton${pointSizeControlsOpen ? " is-open" : ""}`}
            aria-label="Points"
            title="Dots and line"
            aria-expanded={pointSizeControlsOpen}
            onClick={() => setPointSizeControlsOpen((current) => !current)}
          >
            <SignIcon><JoinDotsIcon /></SignIcon>
          </button>
          {figureSize ? (
            <button
              type="button"
              className="interactiveChart__iconButton interactiveChart__labelledButton"
              aria-label="Fit, reset figure size"
              title="Back to the page's size"
              onClick={() => setFigureSize(null)}
            >
              <SignIcon><FitFigureIcon /></SignIcon><span aria-hidden="true">Fit</span>
            </button>
          ) : null}
          <ChartFeatures features={features} />
        </div>
        <div className="interactiveChart__footerEnd">
          <button
            type="button"
            className={`interactiveChart__iconButton interactiveChart__labelledButton${saveControlsOpen ? " is-open" : ""}`}
            aria-label="Export figure"
            title="Save as PNG, SVG or PDF"
            aria-expanded={saveControlsOpen}
            onClick={() => setSaveControlsOpen((current) => !current)}
          >
            <SignIcon><SaveIcon /></SignIcon><span aria-hidden="true">Export</span>
          </button>
        </div>
      </div>

      {autoscaleControlsOpen ? (
        <div className="interactiveChart__editorBar" role="group" aria-label="Autoscale y">
          <label className="interactiveChart__fieldRow">
            <span>Autoscale y</span>
            <select
              aria-label="Autoscale series"
              className="interactiveChart__select"
              value={autoscaleSeries ?? "off"}
              onChange={(event) => {
                if (event.target.value === "off") stopAutoscale();
                else setAutoscaleSeries(Number(event.target.value));
              }}
            >
              <option value="off">Off</option>
              {styledSeries.map((entry, index) => (
                <option key={index} value={index}>{entry.label || `Series ${index + 1}`}</option>
              ))}
            </select>
          </label>
          <label className="interactiveChart__sliderLabel">
            <span>Padding</span>
            <strong>{autoscalePaddingPercent}%</strong>
          </label>
          <input
            aria-label="Autoscale padding percent"
            className="interactiveChart__slider"
            type="range"
            min="0"
            max="50"
            step="1"
            value={autoscalePaddingPercent}
            onChange={(event) => setAutoscalePaddingPercent(Number(event.target.value))}
          />
          <span>Fits the visible x range; gaps use the full series.</span>
        </div>
      ) : null}

      {pointSizeControlsOpen ? (
        <div className="interactiveChart__editorBar interactiveChart__pointsBar">
          <div className="interactiveChart__segmented" role="group" aria-label="Draw every series as">
            {PLOT_MODES.map(({ mode, label, icon }) => (
              <button
                key={mode}
                type="button"
                aria-label={label}
                aria-pressed={plotMode === mode}
                className={plotMode === mode ? "is-active" : ""}
                title={label}
                onClick={() => chooseAll(mode)}
              >
                <SignIcon>{icon}</SignIcon>
              </button>
            ))}
          </div>
          <span aria-hidden="true" className="interactiveChart__dotSample interactiveChart__dotSample--small" />
          <input
            aria-label="Point size"
            className="interactiveChart__slider"
            disabled={!showPoints}
            max="5"
            min="0.05"
            onChange={(event) => setPointSize(Number(event.target.value))}
            step="0.05"
            title={`Dot size ${pointSize.toFixed(2)}`}
            type="range"
            value={pointSize}
          />
          <span aria-hidden="true" className="interactiveChart__dotSample interactiveChart__dotSample--large" />
        </div>
      ) : null}

      {fontControlsOpen ? (
        <div className="interactiveChart__editorBar">
          <label className="interactiveChart__fieldRow">
            <span>Font</span>
            <select
              className="interactiveChart__select"
              onChange={(event) => setPickedFontFamily(event.target.value)}
              value={fontFamily}
            >
              {FONT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      {titleControlsOpen ? (
        <div className="interactiveChart__editorBar">
          <label className="interactiveChart__fieldRow">
            <span>Title</span>
            <input
              className="interactiveChart__textInput"
              onChange={(event) => setChartTitle(event.target.value)}
              placeholder="Chart title"
              type="text"
              value={chartTitle}
            />
          </label>
          <label className="interactiveChart__sliderLabel">
            <span>Title font size</span>
            <strong>{chartTitleFontSize.toFixed(0)}</strong>
          </label>
          <input
            aria-label="Title font size"
            className="interactiveChart__slider"
            max="72"
            min="10"
            onChange={(event) =>
              setChartTitleFontSize(Number(event.target.value))
            }
            step="1"
            type="range"
            value={chartTitleFontSize}
          />
        </div>
      ) : null}

      {axisControlsOpen ? (
        <div className="interactiveChart__editorBar">
          <label className="interactiveChart__fieldRow">
            <span>x:</span>
            <input
              className="interactiveChart__textInput"
              onChange={(event) => setXAxisLabel(event.target.value)}
              aria-label="x-axis label"
              placeholder="λ_0 (nm)"
              title="^ sup · _ sub · {} group"
              type="text"
              value={xAxisLabel}
            />
          </label>
          <label className="interactiveChart__fieldRow">
            <span>y:</span>
            <input
              className="interactiveChart__textInput"
              onChange={(event) => setYAxisLabel(event.target.value)}
              aria-label="y-axis label"
              placeholder="|E|^2 (a.u.)"
              title="^ sup · _ sub · {} group"
              type="text"
              value={yAxisLabel}
            />
          </label>
          <label className="interactiveChart__sliderLabel">
            <span>Axis font size</span>
            <strong>{axisLabelFontSize.toFixed(0)}</strong>
          </label>
          <input
            aria-label="Axis label font size"
            className="interactiveChart__slider"
            max="48"
            min="8"
            onChange={(event) =>
              setAxisLabelFontSize(Number(event.target.value))
            }
            step="1"
            type="range"
            value={axisLabelFontSize}
          />
        </div>
      ) : null}

      {tickControlsOpen ? (
        <div className="interactiveChart__editorBar">
          <button type="button" className="interactiveChart__applyButton" disabled={xFormat?.kind === "clock"} onClick={() => editAxisScale("x")}>
            x-axis scale
          </button>
          <label className="interactiveChart__fieldRow">
            <span>
              <i>x</i> decimals
            </span>
            <input
              className="interactiveChart__textInput interactiveChart__textInput--mono"
              inputMode="numeric"
              onChange={(event) =>
                handleTickDecimalPlacesChange("x", event.target.value)
              }
              placeholder="auto"
              step="1"
              type="number"
              value={xTickDecimalPlacesDraft}
            />
          </label>
          <label className="interactiveChart__sliderLabel">
            <span>
              <i>x</i> tick font size
            </span>
            <strong>{xTickFontSize.toFixed(0)}</strong>
          </label>
          <input
            aria-label="X tick font size"
            className="interactiveChart__slider"
            max="24"
            min="8"
            onChange={(event) => setXTickFontSize(Number(event.target.value))}
            step="1"
            type="range"
            value={xTickFontSize}
          />
          <button type="button" className="interactiveChart__applyButton" disabled={false} onClick={() => editAxisScale("y")}>
            y-axis scale
          </button>
          <label className="interactiveChart__fieldRow">
            <span>
              <i>y</i> decimals
            </span>
            <input
              className="interactiveChart__textInput interactiveChart__textInput--mono"
              inputMode="numeric"
              onChange={(event) =>
                handleTickDecimalPlacesChange("y", event.target.value)
              }
              placeholder="auto"
              step="1"
              type="number"
              value={yTickDecimalPlacesDraft}
            />
          </label>
          <label className="interactiveChart__sliderLabel">
            <span>
              <i>y</i> tick font size
            </span>
            <strong>{yTickFontSize.toFixed(0)}</strong>
          </label>
          <input
            aria-label="Y tick font size"
            className="interactiveChart__slider"
            max="24"
            min="8"
            onChange={(event) => setYTickFontSize(Number(event.target.value))}
            step="1"
            type="range"
            value={yTickFontSize}
          />
        </div>
      ) : null}

      {saveControlsOpen ? (
        <div className="interactiveChart__editorBar" role="group" aria-label="Save">
          <fieldset className="interactiveChart__formatChoice">
            <legend>Format</legend>
            {EXPORT_FORMATS.map((format) => (
              <label className="interactiveChart__checkboxRow" key={format}>
                <input checked={saveFormat === format} name="chart-save-format" onChange={() => setSaveFormat(format)} type="radio" value={format} />
                <span>{format.toUpperCase()}</span>
              </label>
            ))}
          </fieldset>
          {exportOptions(saveFormat).highQuality ? (
            <label className="interactiveChart__checkboxRow">
              <input checked={saveHighQuality} onChange={(event) => setSaveHighQuality(event.target.checked)} type="checkbox" />
              <span>High quality</span>
            </label>
          ) : null}
          {exportOptions(saveFormat).whiteBackground ? (
            <label className="interactiveChart__checkboxRow">
              <input checked={saveWhiteBackground} onChange={(event) => setSaveWhiteBackground(event.target.checked)} type="checkbox" />
              <span>White background</span>
            </label>
          ) : null}
          <button
            className="interactiveChart__applyButton"
            onClick={() => { if (saveFormat === "png") handleSave(); else if (saveFormat === "svg") void handleSaveSvg(); else void handleSavePdf(); }}
            type="button"
          >
            Save {saveFormat.toUpperCase()}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default function InteractiveScatterChart(props: InteractiveScatterChartProps) {
  const chartKey = useMemo(() => buildDataSignature(props.series), [props.series]);
  // Data changes reset zoom and series controls, while an authored label survives.
  const [yLabel, setYLabel] = useState(props.yLabel);

  return <InteractiveScatterChartInner key={chartKey} {...props} yLabel={yLabel} onYLabelChange={setYLabel} />;
}

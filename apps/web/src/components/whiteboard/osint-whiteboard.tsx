'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { safeAppOrHttpUrl, safeHttpUrl } from '@/lib/utils';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Pointer,
  Move,
  Type,
  Map as MapIcon,
  StickyNote,
  MapPin,
  Pin,
  Sparkles,
  Link2,
  ExternalLink,
  Copy,
  Check,
  Maximize2,
  ShieldAlert,
  Info,
  CircleAlert,
  ZoomIn,
  ZoomOut,
  Search,
  Clock,
  FileUp,
  RefreshCw,
  LayoutGrid,
  LayoutPanelLeft,
  Trash2,
  X,
  Globe,
  Server,
  Mail,
  Hash,
  User,
  Phone,
  Wallet,
  AtSign,
  Building2,
  Share2,
  Link as LinkIcon,
  Loader2,
  Download,
  Pencil,
  Undo2,
  Redo2,
  ClipboardPaste,
  Layers,
  Eraser,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  EyeOff,
  MessageSquare,
  Signal,
  Boxes,
  Database,
  FileText,
  BookOpen,
  GitBranch,
  History,
  Compass,
  Network,
  Box,
  FileDown,
  Focus,
  ClipboardList,
  Bot,
  Radar,
  Filter,
  Magnet,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
} from 'lucide-react';
import {
  computeAlignOrDistribute,
  computeSmartSnap,
  type AlignMode,
  type AlignmentGuide,
  type SnapRect,
  type SpacingGuide,
} from './whiteboard-snap';
import { findPotentialEntityDuplicates, findRepeatedResultFields, suggestBoardLinks } from './board-link-suggestions';
import { Whiteboard3DModal } from './whiteboard-3d';
import { GeoMapCard } from './geo-map-card';
import { GlobalGeoMapModal } from './global-geo-map';
import { CaseBriefingModal } from './case-briefing';
import { PlaybookModal } from './playbook-modal';
import { CryptoTraceModal } from './crypto-trace-modal';
import { EntityInspectorDrawer } from './entity-inspector-drawer';
import { SiteFavicon, extractSiteMeta } from './site-favicon';
import { SmartCleanupModal } from './smart-cleanup-modal';
import { AiAnalystModal, GeminiStarIcon, type PinnedChatItem } from './ai-analyst-modal';
import { CryptoLogo, CryptoNetworkPill, resolveNodeCryptoNetworks } from './crypto-badge';
import { useBoardLiveUpdates, type AiProgressEvent } from '@/lib/realtime';
import { buildMarkdownReport, buildPrintableHtmlReport, buildStix21Bundle } from './whiteboard-export';
import {
  api,
  detectEntityKind,
  type BoardCluster,
  type BoardMapCard,
  type BoardNote,
  type BoardSavedSnapshot,
  type BoardStroke,
  type EntityKind,
  type Evidence,
  type GraphEdge,
  type GraphNode,
  type Investigation,
  type InvestigationGraph,
  type Provider,
  type ProviderResult,
  type TimelineEvent,
} from '@/lib/api';
import { CaseTimeline } from '@/components/dashboard/case-timeline';
import {
  CARD_DIMS,
  addUniqueEdge,
  bestAnchors,
  bezierPath,
  buildOsintQueries,
  computeCascadeTreeLayout,
  computeClusterLayout,
  computeDegreeCentrality,
  computeRadialLayout,
  computeSmoothBezierEdges,
  computeTidyLayout,
  draftBezierFromHandle,
  extractCoords,
  extractIocsFromText,
  findFreeSpot,
  findShortestPath,
  flattenEntries,
  hitTestCard,
  rectsIntersect,
  resolvePositionsWithoutOverlap,
  strokeToSvgPath,
  type CardGeometry,
  type ExtractedIoc,
  type HandleSide,
} from './whiteboard-geometry';
import {
  extractEntityIntel,
  shortProviderName,
  type EntityIntelSummary,
} from './osint-result-summary';
import { extractEntityFactBlocks } from './osint-fact-blocks';
import { extractTechStackFromResults, type TechStackItem } from './tech-stack-data';
import { TechStackGrid } from './tech-stack-badge';
import { intelChipClasses, renderAiReportMarkdown } from './whiteboard-markdown';
import { UnifiedReportCard } from './unified-report-card';

interface Props {
  investigation: Investigation;
  graph: InvestigationGraph;
  evidence: Evidence[];
  timeline: TimelineEvent[];
  timelineLoading: boolean;
  timelineError: Error | null;
  providers?: Provider[];
  onRefresh: () => void;
}

type ToolMode = 'select' | 'pan' | 'connect' | 'draw';

interface BoardSnapshot {
  positions: Record<string, { x: number; y: number }>;
  notes: BoardNote[];
  maps: BoardMapCard[];
  manualEdges: GraphEdge[];
  hiddenIds: string[];
  cardColors: Record<string, string>;
  cardConfidence: Record<string, number>;
  clusters: BoardCluster[];
  strokes: BoardStroke[];
  pinnedIds?: string[];
  dismissedLinkKeys?: string[];
}

interface ContextMenuState {
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
  targetType: 'canvas' | 'card' | 'edge';
  targetId?: string;
}

interface DragConnectState {
  sourceId: string;
  side: HandleSide;
  worldX: number;
  worldY: number;
  hoverTargetId: string | null;
}

interface DropSpawnMenu {
  sourceId: string;
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
}

const ENTITY_KINDS: EntityKind[] = [
  'IP', 'DOMAIN', 'EMAIL', 'URL', 'USERNAME', 'PHONE', 'HASH', 'CRYPTO_WALLET', 'ASN', 'COMPANY', 'PERSON', 'SOCIAL_PROFILE',
];

const ACCENT_COLORS: Array<{ id: string; label: string; dot: string; border: string }> = [
  { id: 'none', label: 'Без цвета', dot: '#71717a', border: '' },
  { id: 'blue', label: 'Синий', dot: '#5b8def', border: 'border-t-2 border-t-[#5b8def]' },
  { id: 'emerald', label: 'Изумруд', dot: '#34d399', border: 'border-t-2 border-t-emerald-400' },
  { id: 'amber', label: 'Янтарный', dot: '#fbbf24', border: 'border-t-2 border-t-amber-400' },
  { id: 'rose', label: 'Красный', dot: '#fb7185', border: 'border-t-2 border-t-rose-400' },
  { id: 'violet', label: 'Фиолетовый', dot: '#a78bfa', border: 'border-t-2 border-t-violet-400' },
];

const PEN_COLORS = ['#5b8def', '#fb7185', '#fbbf24', '#34d399', '#e4e4e7'];

const CLUSTER_COLORS = ['#6e85b7', '#529b82', '#c79a4b', '#c46666', '#8d7ab5', '#5b9bb5', '#a1a1aa'];

const CONFIDENCE_LEVELS = [
  { value: 100, label: 'Подтверждено (100%)', color: 'text-emerald-400' },
  { value: 80, label: 'Высокая (80%)', color: 'text-[#98aee2]' },
  { value: 50, label: 'Средняя (50%)', color: 'text-amber-400' },
  { value: 25, label: 'Низкая (25%)', color: 'text-rose-400' },
];

function kindIcon(kind: EntityKind) {
  switch (kind) {
    case 'IP': return Server;
    case 'ASN': return Network;
    case 'DOMAIN': return Globe;
    case 'EMAIL': return Mail;
    case 'USERNAME': return AtSign;
    case 'HASH': return Hash;
    case 'PHONE': return Phone;
    case 'CRYPTO_WALLET': return Wallet;
    case 'URL': return LinkIcon;
    case 'COMPANY': return Building2;
    case 'SOCIAL_PROFILE': return Share2;
    case 'PERSON':
    default:
      return User;
  }
}

const ENTITY_PICKER_META: Record<
  EntityKind,
  { label: string; placeholder: string; iconColor: string }
> = {
  DOMAIN: { label: 'Домен', placeholder: 'example.com', iconColor: 'text-sky-400' },
  IP: { label: 'IP-адрес', placeholder: '153.75.81.200', iconColor: 'text-blue-400' },
  EMAIL: { label: 'Email', placeholder: 'target@gmail.com', iconColor: 'text-violet-400' },
  USERNAME: { label: 'Ник / TG', placeholder: '@durov или nickname', iconColor: 'text-fuchsia-400' },
  PHONE: { label: 'Телефон', placeholder: '+380671234567', iconColor: 'text-emerald-400' },
  CRYPTO_WALLET: { label: 'Крипто', placeholder: '0x…, bc1…, T…, EQ… или vitalik.eth', iconColor: 'text-teal-400' },
  URL: { label: 'URL', placeholder: 'https://example.com/path', iconColor: 'text-cyan-400' },
  HASH: { label: 'Хэш', placeholder: 'MD5 / SHA-1 / SHA-256 хэш файла', iconColor: 'text-rose-400' },
  ASN: { label: 'ASN', placeholder: 'AS14956', iconColor: 'text-indigo-400' },
  COMPANY: { label: 'Компания', placeholder: 'Название компании или LEI', iconColor: 'text-amber-400' },
  PERSON: { label: 'Персона', placeholder: 'Имя Фамилия', iconColor: 'text-orange-400' },
  SOCIAL_PROFILE: { label: 'Соцсеть', placeholder: 'https://t.me/username или ссылка', iconColor: 'text-pink-400' },
};

export function OsintWhiteboard({
  investigation,
  graph,
  evidence,
  timeline,
  timelineLoading,
  timelineError,
  providers = [],
  onRefresh,
}: Props) {
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);

  // Viewport transform
  const [zoom, setZoom] = useState<number>(() => (typeof graph.zoom === 'number' && graph.zoom >= 0.25 && graph.zoom <= 2.2 ? graph.zoom : 1));
  const [pan, setPan] = useState<{ x: number; y: number }>(() => (graph.pan && typeof graph.pan.x === 'number' ? graph.pan : { x: 140, y: 110 }));

  // Persistent board overlay state
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>(() => graph.positions ?? {});
  const [notes, setNotes] = useState<BoardNote[]>(() => graph.notes ?? []);
  const [editingNoteIds, setEditingNoteIds] = useState<string[]>([]);
  const [aiLiveProgress, setAiLiveProgress] = useState<AiProgressEvent[]>([]);
  const clearAiLiveProgress = useCallback(
    () => setAiLiveProgress((prev) => (prev.length === 0 ? prev : [])),
    [],
  );
  const [maps, setMaps] = useState<BoardMapCard[]>(() => graph.maps ?? []);
  const [manualEdges, setManualEdges] = useState<GraphEdge[]>(() => graph.manualEdges ?? []);
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => graph.hiddenIds ?? []);
  const [cardColors, setCardColors] = useState<Record<string, string>>(() => graph.cardColors ?? {});
  const [cardConfidence, setCardConfidence] = useState<Record<string, number>>(() => graph.cardConfidence ?? {});
  const [clusters, setClusters] = useState<BoardCluster[]>(() => graph.clusters ?? []);
  const [strokes, setStrokes] = useState<BoardStroke[]>(() => graph.strokes ?? []);
  const boardSettings = graph as InvestigationGraph & { pinnedIds?: string[]; dismissedLinkKeys?: string[] };
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => boardSettings.pinnedIds ?? []);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<string[]>(() => boardSettings.dismissedLinkKeys ?? []);
  const [ctxConfidenceOpen, setCtxConfidenceOpen] = useState(false);
  const [ctxClusterOpen, setCtxClusterOpen] = useState(false);
  const [ctxQueriesOpen, setCtxQueriesOpen] = useState(false);
  const [clusterNameDraft, setClusterNameDraft] = useState('Кластер 1');
  const [clusterColorDraft, setClusterColorDraft] = useState(CLUSTER_COLORS[0]);
  const [iocModalOpen, setIocModalOpen] = useState(false);
  const [iocRawText, setIocRawText] = useState('');
  const [iocBusy, setIocBusy] = useState(false);
  const fileIntelInputRef = useRef<HTMLInputElement>(null);
  const [fileIntelTargetPos, setFileIntelTargetPos] = useState<{ x: number; y: number } | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);

  // Analytics, Snapshots & Correlations
  const [savedSnapshots, setSavedSnapshots] = useState<BoardSavedSnapshot[]>(() => graph.snapshots ?? []);
  const [snapshotsModalOpen, setSnapshotsModalOpen] = useState(false);
  const [snapshotNameDraft, setSnapshotNameDraft] = useState('');
  const [hubMode, setHubMode] = useState(false);
  const [highlightedPath, setHighlightedPath] = useState<{ nodeIds: string[]; edgeIds: string[] } | null>(null);
  const [pivotBusyId, setPivotBusyId] = useState<string | null>(null);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [activeLayoutMode, setActiveLayoutMode] = useState<'tree-down' | 'cascade' | 'tidy' | 'radial' | 'cluster'>('tree-down');
  const [appliedLayoutFlow, setAppliedLayoutFlow] = useState<'auto' | 'horizontal' | 'vertical'>('auto');
  const [view3DOpen, setView3DOpen] = useState(false);
  const [globalMapOpen, setGlobalMapOpen] = useState(false);
  const [seenMapKeys, setSeenMapKeys] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(`osint:seen-maps:${investigation.id}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [seenSuggestionKeys, setSeenSuggestionKeys] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(`osint:seen-suggestions:${investigation.id}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPinnedItems, setAiPinnedItems] = useState<PinnedChatItem[]>([]);
  const [playbookEntity, setPlaybookEntity] = useState<GraphNode | null>(null);
  const [cryptoTraceEntity, setCryptoTraceEntity] = useState<GraphNode | null>(null);
  const [inspectEntityId, setInspectEntityId] = useState<string | null>(null);
  const [quickTracingId, setQuickTracingId] = useState<string | null>(null);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [correlatingHidden, setCorrelatingHidden] = useState(false);

  const pinToAiChat = useCallback((items: PinnedChatItem[]) => {
    setAiPinnedItems((prev) => {
      const next = [...prev];
      for (const item of items) {
        if (!next.some((x) => x.kind === item.kind && x.id === item.id)) {
          next.push(item);
        }
      }
      return next;
    });
    setAiOpen(true);
  }, []);
  const [focusMode, setFocusMode] = useState(false);
  const [kindFilter, setKindFilter] = useState<'ALL' | 'IP' | 'DOMAIN' | 'USERNAME' | 'CRYPTO_WALLET' | 'EMAIL' | 'RISK'>('ALL');
  const [filterBarOpen, setFilterBarOpen] = useState(false);
  const [hiddenMenuOpen, setHiddenMenuOpen] = useState(false);
  // Clean Graph Mode by default: keep bulky report cards folded into entity intel chips until expanded
  const [showAllReports, setShowAllReports] = useState(false);
  const [showAllEdgeLabels, setShowAllEdgeLabels] = useState(false);
  const [expandedReportNodes, setExpandedReportNodes] = useState<Record<string, boolean>>({});
  const [activeReportTabs, setActiveReportTabs] = useState<Record<string, string>>({});
  const [collapsedReportCards, setCollapsedReportCards] = useState<Record<string, boolean>>({});
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [livePeers, setLivePeers] = useState(1);
  const bcRef = useRef<{ ch: BroadcastChannel; peerId: string } | null>(null);

  // Realtime cross-tab / collaborator sync via BroadcastChannel
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(`osint-board-${investigation.id}`);
    const peerId = crypto.randomUUID();
    bcRef.current = { ch, peerId };
    const peers = new Set<string>([peerId]);
    ch.postMessage({ type: 'join', peerId });
    ch.onmessage = (ev) => {
      const msg = ev.data as { type?: string; peerId?: string };
      if (!msg?.peerId || msg.peerId === peerId) return;
      if (msg.type === 'join') {
        peers.add(msg.peerId);
        setLivePeers(peers.size);
        ch.postMessage({ type: 'ack', peerId });
      } else if (msg.type === 'ack') {
        peers.add(msg.peerId);
        setLivePeers(peers.size);
      } else if (msg.type === 'leave') {
        peers.delete(msg.peerId);
        setLivePeers(Math.max(1, peers.size));
      } else if (msg.type === 'updated') {
        onRefresh();
      }
    };
    return () => {
      bcRef.current = null;
      ch.postMessage({ type: 'leave', peerId });
      ch.close();
    };
  }, [investigation.id, onRefresh]);

  const correlationsQuery = useQuery({
    queryKey: ['correlations', investigation.id],
    queryFn: () => api.correlations(investigation.id),
    staleTime: 60_000,
  });
  const correlationsMap = correlationsQuery.data?.correlations ?? {};

  const watchlistsQuery = useQuery({
    queryKey: ['watchlists'],
    queryFn: () => api.watchlists(),
    staleTime: 60_000,
  });
  const trackedWalletSet = useMemo(() => {
    const s = new Set<string>();
    for (const w of watchlistsQuery.data ?? []) {
      if (!w.isActive) continue;
      const pat = (w.pattern ?? {}) as Record<string, unknown>;
      const val = String(pat.value ?? pat.contains ?? pat.pattern ?? '').trim().toLowerCase();
      if (val) s.add(val);
    }
    return s;
  }, [watchlistsQuery.data]);

  const aiCreatedSet = useMemo(() => new Set(graph.aiCreatedIds ?? []), [graph.aiCreatedIds]);

  async function quickBranchWallet(node: GraphNode) {
    if (quickTracingId) return;
    setQuickTracingId(node.id);
    const loadingId = pushNotification(`Трассировка переводов: ${node.label.slice(0, 12)}…`, 'loading', 0);
    try {
      const res = await api.traceCryptoWallet(investigation.id, {
        entityId: node.id,
        chain: 'auto',
        direction: 'out',
        depth: 1,
        limit: 10,
        stopOnKnownExchanges: true,
      });
      dismissNotification(loadingId);
      if (res.counterparties.length > 0) {
        pushNotification(
          `${res.chain}: найдено ${res.counterparties.length} контрагентов (+${res.nodesAdded} кошельков, +${res.edgesAdded} переводов)`,
          'success',
          4200,
        );
      } else {
        pushNotification(
          `${res.chain}: исходящих переводов не найдено — откройте «Трек / Потоки» для выбора другой сети или входящих`,
          'info',
          4200,
        );
      }
      onRefresh();
    } catch (err) {
      dismissNotification(loadingId);
      pushNotification(err instanceof Error ? err.message : 'Ошибка трассировки кошелька', 'error', 4200);
    } finally {
      setQuickTracingId(null);
    }
  }

  // Undo / Redo stacks
  const [past, setPast] = useState<BoardSnapshot[]>([]);
  const [future, setFuture] = useState<BoardSnapshot[]>([]);

  // Interaction state
  const [tool, setTool] = useState<ToolMode>('select');
  const [spacePressed, setSpacePressed] = useState(false);
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [dragConnect, setDragConnect] = useState<DragConnectState | null>(null);
  const [dropSpawnMenu, setDropSpawnMenu] = useState<DropSpawnMenu | null>(null);
  const [mouseWorld, setMouseWorld] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [activeStroke, setActiveStroke] = useState<BoardStroke | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [providersMenuOpen, setProvidersMenuOpen] = useState(false);
  const [enrichingIds, setEnrichingIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [notifications, setNotifications] = useState<Array<{ id: string; text: string; tone: 'info' | 'loading' | 'success' | 'error'; leaving?: boolean }>>([]);
  const notificationTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const activeResizeCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const timers = notificationTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
      activeResizeCleanupRef.current?.();
      activeResizeCleanupRef.current = null;
    };
  }, []);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [draggingCardIds, setDraggingCardIds] = useState<string[]>([]);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [activeSnapGuides, setActiveSnapGuides] = useState<{
    guides: AlignmentGuide[];
    spacingGuides: SpacingGuide[];
  } | null>(null);
  const [alignMenuOpen, setAlignMenuOpen] = useState<boolean>(false);
  const [rawJsonCards, setRawJsonCards] = useState<Record<string, boolean>>({});
  const [showMinimap, setShowMinimap] = useState<boolean>(true);
  const [editingTitle, setEditingTitle] = useState<boolean>(false);
  const [titleDraft, setTitleDraft] = useState<string>(investigation.title);
  const [editingEdgeLabel, setEditingEdgeLabel] = useState<string>('');

  // Modals & drawers
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTargetPos, setAddTargetPos] = useState<{ x: number; y: number } | null>(null);
  const [connectNewFromId, setConnectNewFromId] = useState<string | null>(null);
  const [newValue, setNewValue] = useState('');
  const [newKind, setNewKind] = useState<EntityKind>('DOMAIN');
  const [drawerTab, setDrawerTab] = useState<'none' | 'evidence' | 'timeline'>('none');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Dragging refs
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; button: number; moved: boolean } | null>(null);
  const groupDragRef = useRef<{
    startX: number;
    startY: number;
    origins: Record<string, { x: number; y: number }>;
    groupBounds: { x: number; y: number; w: number; h: number };
    staticRects: SnapRect[];
    latestPositions: Record<string, { x: number; y: number }> | null;
    moved: boolean;
  } | null>(null);
  const marqueeRef = useRef<{ startX: number; startY: number; additive: boolean; baseSelection: string[] } | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const flushSaveRef = useRef<() => void>(() => {});
  const saveVersionRef = useRef(0);
  const pendingSaveRef = useRef<(BoardSnapshot & { snapshots: BoardSavedSnapshot[]; zoom: number; pan: { x: number; y: number } }) | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        flushSaveRef.current();
      }
    };
  }, []);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const primarySelectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const effectiveTool: ToolMode = spacePressed ? 'pan' : tool;

  const pushNotification = useCallback(
    (text: string, tone: 'info' | 'loading' | 'success' | 'error' = 'info', durationMs = 3200): string => {
      const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setNotifications((prev) => [...prev.slice(-2), { id, text, tone }]);
      if (tone !== 'loading' && durationMs > 0) {
        const timer = setTimeout(() => {
          notificationTimers.current.delete(id);
          setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, leaving: true } : n));
        }, durationMs);
        notificationTimers.current.set(id, timer);
      }
      return id;
    },
    [],
  );

  const dismissNotification = useCallback((id: string) => {
    const timer = notificationTimers.current.get(id);
    if (timer) clearTimeout(timer);
    notificationTimers.current.delete(id);
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, leaving: true } : n));
  }, []);

  const showToast = useCallback(
    (msg: string, tone: 'info' | 'success' | 'error' = 'info') => {
      pushNotification(msg, tone, 3000);
    },
    [pushNotification],
  );

  // Live WebSocket updates for all entities on the board + investigation alerts + real-time AI/board mutations
  const boardEntityIds = useMemo(() => graph.nodes.map((n) => n.id), [graph.nodes]);
  const liveRefreshTimerRef = useRef<number | null>(null);
  const boardSyncTimerRef = useRef<number | null>(null);
  const lastLocalSaveAtRef = useRef<number>(0);
  const knownNodeIdsRef = useRef<Set<string>>(new Set(graph.nodes.map((n) => n.id)));
  useEffect(() => {
    knownNodeIdsRef.current = new Set(graph.nodes.map((n) => n.id));
  }, [graph.nodes]);

  const pullFreshGraphFromServer = useCallback(
    async (opts?: { silent?: boolean }) => {
      try {
        const fresh = await api.graph(investigation.id);
        const prevKnown = knownNodeIdsRef.current;
        const addedNodes = fresh.nodes.filter((n) => !prevKnown.has(n.id));
        syncOverlayFromServer(fresh);
        queryClient.setQueryData(['graph', investigation.id], fresh);
        queryClient.invalidateQueries({ queryKey: ['investigation', investigation.id] });
        if (addedNodes.length > 0) {
          showToast(`На доске появилось новых блоков: +${addedNodes.length}`, 'success');
        } else if (!opts?.silent) {
          showToast('Доска синхронизирована с AI-ассистентом', 'success');
        }
      } catch {
        onRefresh();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [investigation.id, queryClient, onRefresh, showToast],
  );

  const handleAiBoardMutated = useCallback(() => {
    void pullFreshGraphFromServer({ silent: false });
  }, [pullFreshGraphFromServer]);

  const handleAiLiveSync = useCallback(() => {
    void pullFreshGraphFromServer({ silent: true });
  }, [pullFreshGraphFromServer]);

  useBoardLiveUpdates(investigation.id, boardEntityIds, {
    onProviderCompleted: () => {
      if (liveRefreshTimerRef.current) window.clearTimeout(liveRefreshTimerRef.current);
      liveRefreshTimerRef.current = window.setTimeout(() => {
        onRefresh();
      }, 450);
    },
    onEnrichmentCompleted: () => {
      onRefresh();
    },
    onAlertCreated: (ev) => {
      showToast(`Новый алерт (${ev.severity}): ${ev.title}`, 'info');
    },
    onBoardUpdated: (ev) => {
      // Ignore echoes of our own recent drag/save events, but always accept entity.attached or remote/AI graph saves
      if (ev.reason === 'graph.saved' && Date.now() - lastLocalSaveAtRef.current < 1600) {
        return;
      }
      if (boardSyncTimerRef.current) window.clearTimeout(boardSyncTimerRef.current);
      boardSyncTimerRef.current = window.setTimeout(() => {
        void pullFreshGraphFromServer({ silent: true });
      }, 220);
    },
    onAiProgress: (ev) => {
      setAiLiveProgress((prev) => [...prev.slice(-24), ev]);
    },
  });

  async function runCorrelateHidden() {
    if (correlatingHidden) return;
    setCorrelatingHidden(true);
    try {
      const res = await api.correlateHidden(investigation.id);
      if (res.discovered > 0) {
        showToast(`Найдено скрытых связей: ${res.discovered}`, 'success');
        onRefresh();
      } else {
        showToast('Новых скрытых совпадений (трекеры, SSL, Favicon, ASN, PGP) не обнаружено', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка поиска скрытых связей', 'error');
    } finally {
      setCorrelatingHidden(false);
    }
  }

  const currentSnapshot = useCallback((): BoardSnapshot => ({
    positions,
    notes,
    maps,
    manualEdges,
    hiddenIds,
    cardColors,
    cardConfidence,
    clusters,
    strokes,
    pinnedIds,
    dismissedLinkKeys: dismissedSuggestions,
  }), [positions, notes, maps, manualEdges, hiddenIds, cardColors, cardConfidence, clusters, strokes, pinnedIds, dismissedSuggestions]);

  const pushHistory = useCallback(() => {
    setPast((prev) => [...prev.slice(-39), currentSnapshot()]);
    setFuture([]);
  }, [currentSnapshot]);

  const queueSave = useCallback((payload: BoardSnapshot & { snapshots: BoardSavedSnapshot[]; zoom: number; pan: { x: number; y: number } }, version: number) => {
    const save = saveChainRef.current.catch(() => {}).then(async () => {
      lastLocalSaveAtRef.current = Date.now();
      await api.saveGraph(investigation.id, payload as unknown as Record<string, unknown>);
      lastLocalSaveAtRef.current = Date.now();
      bcRef.current?.ch.postMessage({ type: 'updated', peerId: bcRef.current.peerId });
      if (saveVersionRef.current === version) {
        pendingSaveRef.current = null;
        setSaveStatus('saved');
      }
    });
    saveChainRef.current = save.catch(() => {
      if (saveVersionRef.current === version) {
        setSaveStatus('idle');
        showToast('Не удалось сохранить доску. Проверьте соединение.', 'error');
      }
    });
    return saveChainRef.current;
  }, [investigation.id, showToast]);

  flushSaveRef.current = () => {
    if (pendingSaveRef.current) void queueSave(pendingSaveRef.current, saveVersionRef.current);
  };

  const prepareSave = useCallback((next: Partial<BoardSnapshot> & { snapshots?: BoardSavedSnapshot[]; zoom?: number; pan?: { x: number; y: number } }) => {
    const current = pendingSaveRef.current ?? {
      positions, notes, maps, manualEdges, hiddenIds, cardColors, cardConfidence, clusters, strokes,
      pinnedIds, dismissedLinkKeys: dismissedSuggestions, snapshots: savedSnapshots, zoom, pan,
    };
    const payload = { ...current, ...next };
    pendingSaveRef.current = payload;
    saveVersionRef.current += 1;
    setSaveStatus('saving');
    return { payload, version: saveVersionRef.current };
  }, [positions, notes, maps, manualEdges, hiddenIds, cardColors, cardConfidence, clusters, strokes, pinnedIds, dismissedSuggestions, savedSnapshots, zoom, pan]);

  const scheduleSave = useCallback((next: Partial<BoardSnapshot> & { snapshots?: BoardSavedSnapshot[]; zoom?: number; pan?: { x: number; y: number } }) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const pending = prepareSave(next);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void queueSave(pending.payload, pending.version);
    }, 650);
  }, [prepareSave, queueSave]);

  const saveImmediately = useCallback((next: Partial<BoardSnapshot> & { snapshots?: BoardSavedSnapshot[]; zoom?: number; pan?: { x: number; y: number } }) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    const pending = prepareSave(next);
    return queueSave(pending.payload, pending.version);
  }, [prepareSave, queueSave]);

  const applySnapshot = useCallback((snap: BoardSnapshot) => {
    setPositions(snap.positions);
    setNotes(snap.notes);
    setMaps(snap.maps);
    setManualEdges(snap.manualEdges);
    setHiddenIds(snap.hiddenIds);
    setCardColors(snap.cardColors);
    setCardConfidence(snap.cardConfidence ?? {});
    setClusters(snap.clusters ?? []);
    setStrokes(snap.strokes);
    setPinnedIds(snap.pinnedIds ?? []);
    setDismissedSuggestions(snap.dismissedLinkKeys ?? []);
    scheduleSave(snap);
  }, [scheduleSave]);

  // Sync server-mutated overlay (e.g. notes, clusters, manualEdges, positions created by AI agent)
  // while preserving any unsaved local edits sitting in pendingSaveRef.
  const syncOverlayFromServer = useCallback((fresh: InvestigationGraph) => {
    const pending = pendingSaveRef.current;
    const hadPending = Boolean(pending && Object.keys(pending).length > 0);
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingSaveRef.current = null;
    const extra = fresh as InvestigationGraph & { pinnedIds?: string[]; dismissedLinkKeys?: string[] };

    const mergedPositions = { ...(fresh.positions ?? {}), ...(pending?.positions ?? {}) };
    setPositions((prev) => ({ ...prev, ...mergedPositions }));

    const serverNotes = fresh.notes ?? [];
    let mergedNotes = serverNotes;
    if (pending?.notes && pending.notes.length > 0) {
      const localById = new Map(pending.notes.map((n) => [n.id, n]));
      mergedNotes = serverNotes.map((sn) => {
        const local = localById.get(sn.id);
        if (!local) return sn;
        return local.kind === 'analyst-pad' || local.kind === 'text-block' ? local : sn;
      });
      for (const [id, ln] of Array.from(localById.entries())) {
        if (!mergedNotes.some((m) => m.id === id)) mergedNotes.push(ln);
      }
    }
    setNotes(mergedNotes);

    setMaps(pending?.maps ?? fresh.maps ?? []);
    if (pending?.manualEdges) {
      const serverEdges = fresh.manualEdges ?? [];
      const seenEdgeIds = new Set(serverEdges.map((e) => e.id));
      const mergedEdges = [...serverEdges, ...pending.manualEdges.filter((e) => !seenEdgeIds.has(e.id))];
      setManualEdges(mergedEdges);
    } else {
      setManualEdges(fresh.manualEdges ?? []);
    }
    setHiddenIds(pending?.hiddenIds ?? fresh.hiddenIds ?? []);
    setCardColors({ ...(fresh.cardColors ?? {}), ...(pending?.cardColors ?? {}) });
    setCardConfidence({ ...(fresh.cardConfidence ?? {}), ...(pending?.cardConfidence ?? {}) });
    if (pending?.clusters) {
      const serverClusters = fresh.clusters ?? [];
      const seenClusterIds = new Set(serverClusters.map((c) => c.id));
      setClusters([...serverClusters, ...pending.clusters.filter((c) => !seenClusterIds.has(c.id))]);
    } else {
      setClusters(fresh.clusters ?? []);
    }
    setStrokes(pending?.strokes ?? fresh.strokes ?? []);
    if (extra.pinnedIds) setPinnedIds(extra.pinnedIds);
    if (extra.dismissedLinkKeys) setDismissedSuggestions(extra.dismissedLinkKeys);
    if (fresh.snapshots) setSavedSnapshots(fresh.snapshots);

    if (hadPending && pending) {
      scheduleSave(pending);
    }
  }, [scheduleSave]);

  useEffect(() => {
    return () => {
      if (liveRefreshTimerRef.current) clearTimeout(liveRefreshTimerRef.current);
      if (boardSyncTimerRef.current) clearTimeout(boardSyncTimerRef.current);
    };
  }, []);

  const undo = useCallback(() => {
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    setFuture((f) => [currentSnapshot(), ...f.slice(0, 39)]);
    setPast((p) => p.slice(0, -1));
    applySnapshot(prev);
    showToast('Отменено');
  }, [past, currentSnapshot, applySnapshot, showToast]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setPast((p) => [...p.slice(-39), currentSnapshot()]);
    setFuture((f) => f.slice(1));
    applySnapshot(next);
    showToast('Повторено');
  }, [future, currentSnapshot, applySnapshot, showToast]);

  // Derived unified provider report hubs (1 tabbed card per entity) + per-entity smart intel summary + auto-extracted map cards.
  // Default Clean Graph Mode (showAllReports = false): bulky report cards stay hidden behind compact intel chips on each entity card until expanded.
  const { resultCards, entityIntelMap, totalResultCount, autoMaps } = useMemo(() => {
    const rCards: Array<{
      id: string;
      entityId: string;
      entityValue: string;
      results: ProviderResult[];
      result: ProviderResult;
      summary: EntityIntelSummary;
    }> = [];
    const intelMap: Record<string, EntityIntelSummary> = {};
    const aMaps: BoardMapCard[] = [];
    let totalRes = 0;
    for (const node of graph.nodes) {
      if (hiddenIds.includes(node.id)) continue;
      const visibleResults = (node.results ?? []).filter((res) => !hiddenIds.includes(`res-${res.id}`));
      totalRes += visibleResults.length;
      const summary = extractEntityIntel(visibleResults);
      intelMap[node.id] = summary;

      const reportsExpanded =
        visibleResults.length > 0 &&
        (showAllReports ? expandedReportNodes[node.id] !== false : Boolean(expandedReportNodes[node.id]));

      const bundleId = `res-bundle-${node.id}`;
      if (reportsExpanded) {
        rCards.push({
          id: bundleId,
          entityId: node.id,
          entityValue: node.label,
          results: visibleResults,
          result: visibleResults[0],
          summary,
        });
      }

      for (const res of visibleResults) {
        const coords = extractCoords(res.data);
        if (coords) {
          const mid = `map-${res.id}`;
          if (!hiddenIds.includes(mid)) {
            aMaps.push({
              id: mid,
              label: coords.label || node.label,
              lat: coords.lat,
              lon: coords.lon,
              x: 0,
              y: 0,
              sourceNodeId: reportsExpanded ? bundleId : node.id,
            });
          }
        }
      }
    }
    return { resultCards: rCards, entityIntelMap: intelMap, totalResultCount: totalRes, autoMaps: aMaps };
  }, [graph.nodes, hiddenIds, showAllReports, expandedReportNodes]);

  const allMaps = useMemo(() => [...autoMaps, ...maps.filter((m) => !hiddenIds.includes(m.id))], [autoMaps, maps, hiddenIds]);

  const currentMapKeys = useMemo(
    () => allMaps.map((m) => `${m.id}:${m.lat.toFixed(4)}:${m.lon.toFixed(4)}`),
    [allMaps],
  );
  const unseenMapCount = useMemo(() => {
    if (currentMapKeys.length === 0) return 0;
    const seen = new Set(seenMapKeys);
    return currentMapKeys.filter((k) => !seen.has(k)).length;
  }, [currentMapKeys, seenMapKeys]);

  const markMapsSeen = useCallback(() => {
    if (currentMapKeys.length === 0) return;
    setSeenMapKeys((prev) => {
      const next = Array.from(new Set([...prev, ...currentMapKeys]));
      if (next.length === prev.length) return prev;
      try {
        window.localStorage.setItem(`osint:seen-maps:${investigation.id}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, [currentMapKeys, investigation.id]);

  const openGlobalMap = useCallback(() => {
    markMapsSeen();
    setGlobalMapOpen(true);
  }, [markMapsSeen]);

  useEffect(() => {
    if (globalMapOpen && unseenMapCount > 0) {
      markMapsSeen();
    }
  }, [globalMapOpen, unseenMapCount, markMapsSeen]);

  const repeatedFieldsByEntity = useMemo(() => {
    const repeated = new Map<string, ReturnType<typeof findRepeatedResultFields>>();
    for (const node of graph.nodes) {
      repeated.set(node.id, findRepeatedResultFields((node.results ?? []).filter((result) => result.status === 'OK').map((result) => ({ provider: result.provider, fields: flattenEntries(result.data) }))));
    }
    return repeated;
  }, [graph.nodes]);

  // Collision-free layout resolver: preserves user-placed/tidied cards & places new blocks cleanly
  const resolvedPositions = useMemo(() => {
    return resolvePositionsWithoutOverlap({
      savedPositions: positions,
      nodes: graph.nodes,
      edges: [...graph.edges, ...manualEdges],
      resultCards,
      allMaps,
      notes,
      hiddenIds,
    });
  }, [positions, graph.nodes, graph.edges, manualEdges, hiddenIds, resultCards, allMaps, notes]);

  // Live exact DOM dimensions of every [data-board-card-id] card (world-space offsetWidth/offsetHeight,
  // independent of CSS zoom/pan) so arrows & hit-tests ALWAYS anchor flush to the exact card border.
  const [measuredCardDims, setMeasuredCardDims] = useState<Record<string, { w: number; h: number }>>({});

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    let rafId: number | null = null;
    const syncDims = () => {
      rafId = null;
      const elements = root.querySelectorAll<HTMLElement>('[data-board-card-id]');
      if (elements.length === 0) return;
      setMeasuredCardDims((prev) => {
        let changed = false;
        const next = { ...prev };
        elements.forEach((el) => {
          const id = el.dataset.boardCardId;
          if (!id) return;
          const w = Math.round(el.offsetWidth);
          const h = Math.round(el.offsetHeight);
          if (w <= 0 || h <= 0) return;
          const existing = prev[id];
          if (!existing || existing.w !== w || existing.h !== h) {
            next[id] = { w, h };
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncDims);
    };

    syncDims();

    if (typeof ResizeObserver === 'undefined') {
      return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    }

    const observer = new ResizeObserver(scheduleSync);
    root.querySelectorAll<HTMLElement>('[data-board-card-id]').forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [graph.nodes, resultCards, allMaps, notes, hiddenIds, collapsedReportCards, editingNoteIds, selectedIds]);

  // Geometry map for Bezier anchors, hit-testing & marquee (uses live measured DOM dimensions with safe fallbacks)
  const geometries = useMemo(() => {
    const map: Record<string, CardGeometry> = {};
    for (const n of graph.nodes) {
      if (hiddenIds.includes(n.id)) continue;
      const p = resolvedPositions[n.id] ?? { x: 100, y: 100 };
      const fallbackH = n.kind === 'CRYPTO_WALLET' || n.kind === 'HASH' || n.kind === 'URL' ? 138 : 112;
      const m = measuredCardDims[n.id];
      map[n.id] = { id: n.id, x: p.x, y: p.y, w: m?.w ?? CARD_DIMS.entity.w, h: m?.h ?? fallbackH };
    }
    for (const r of resultCards) {
      const p = resolvedPositions[r.id] ?? { x: 440, y: 100 };
      const isCollapsed = Boolean(collapsedReportCards[r.id]);
      const m = measuredCardDims[r.id];
      map[r.id] = { id: r.id, x: p.x, y: p.y, w: m?.w ?? 344, h: m?.h ?? (isCollapsed ? 46 : CARD_DIMS.result.h) };
    }
    for (const mCard of allMaps) {
      const p = resolvedPositions[mCard.id] ?? { x: 820, y: 160 };
      const m = measuredCardDims[mCard.id];
      map[mCard.id] = { id: mCard.id, x: p.x, y: p.y, w: m?.w ?? CARD_DIMS.map.w, h: m?.h ?? CARD_DIMS.map.h };
    }
    for (const n of notes) {
      if (hiddenIds.includes(n.id)) continue;
      const p = resolvedPositions[n.id] ?? { x: n.x, y: n.y };
      const isInfoFact = n.kind === 'info-fact';
      const isAnalystPad = n.kind === 'analyst-pad';
      const isTextBlock = n.kind === 'text-block';
      const isAiReport =
        !isInfoFact &&
        !isAnalystPad &&
        !isTextBlock &&
        (n.kind === 'ai-report' || (!n.kind && aiCreatedSet.has(n.id)));
      const isWorkspace = isAiReport || isAnalystPad || isTextBlock;
      const defaultW = isInfoFact ? 282 : isAnalystPad ? 520 : isTextBlock ? 460 : isAiReport ? 580 : CARD_DIMS.note.w;
      const defaultH = isInfoFact ? 150 : isTextBlock ? 320 : isWorkspace ? 420 : CARD_DIMS.note.h;
      const fallbackW =
        isInfoFact && Array.isArray(n.techStack) && n.techStack.length > 0
          ? Math.max(n.w ?? 282, 312)
          : (n.w ?? defaultW);
      const fallbackH = n.collapsed ? 44 : (n.h ?? defaultH);
      const m = measuredCardDims[n.id];
      map[n.id] = { id: n.id, x: p.x, y: p.y, w: m?.w ?? fallbackW, h: m?.h ?? fallbackH };
    }
    return map;
  }, [graph.nodes, hiddenIds, resultCards, allMaps, notes, resolvedPositions, aiCreatedSet, collapsedReportCards, measuredCardDims]);

  // All edges — схлопываем дубликаты и встречные рёбра (A↔B) в одну чистую однонаправленную стрелку
  const allEdges = useMemo(() => {
    type RawEdge = { id: string; source: string; target: string; label?: string; manual?: boolean; sourceName?: string; fixedDir?: boolean };
    const raw: RawEdge[] = [];
    for (const e of graph.edges) {
      if (geometries[e.source] && geometries[e.target] && e.source !== e.target) {
        raw.push({ id: e.id || `${e.source}-${e.target}`, source: e.source, target: e.target, label: e.relation.replaceAll('_', ' '), sourceName: e.sourceName });
      }
    }
    for (const r of resultCards) {
      if (geometries[r.entityId] && geometries[r.id]) {
        raw.push({ id: `edge-${r.id}`, source: r.entityId, target: r.id, fixedDir: true });
      }
    }
    for (const m of allMaps) {
      if (m.sourceNodeId && geometries[m.sourceNodeId] && geometries[m.id]) {
        raw.push({ id: `edge-${m.id}`, source: m.sourceNodeId, target: m.id, fixedDir: true });
      }
    }
    for (const e of manualEdges) {
      if (geometries[e.source] && geometries[e.target] && e.source !== e.target) {
        raw.push({ id: e.id || `m-${e.source}-${e.target}`, source: e.source, target: e.target, label: e.relation, manual: true, sourceName: e.sourceName });
      }
    }

    const byPair = new Map<string, RawEdge[]>();
    for (const e of raw) {
      const pairKey = e.source < e.target ? `${e.source}::${e.target}` : `${e.target}::${e.source}`;
      const bucket = byPair.get(pairKey);
      if (bucket) bucket.push(e);
      else byPair.set(pairKey, [e]);
    }

    const list: Array<{ id: string; source: string; target: string; label?: string; manual?: boolean; sourceName?: string }> = [];
    for (const group of Array.from(byPair.values())) {
      const first = group[0];
      let source = first.source;
      let target = first.target;

      // Ориентируем единую стрелку строго в одном направлении по геометрии раскладки (слева→направо или сверху→вниз)
      if (!group.some((g) => g.fixedDir)) {
        const ga = geometries[source];
        const gb = geometries[target];
        if (ga && gb) {
          const acx = ga.x + ga.w / 2;
          const acy = ga.y + ga.h / 2;
          const bcx = gb.x + gb.w / 2;
          const bcy = gb.y + gb.h / 2;
          const horizGap = Math.max(gb.x - (ga.x + ga.w), ga.x - (gb.x + gb.w));
          const vertGap = Math.max(gb.y - (ga.y + ga.h), ga.y - (gb.y + gb.h));

          let swap = false;
          if (appliedLayoutFlow === 'vertical' && vertGap >= 32) {
            swap = acy > bcy;
          } else if (appliedLayoutFlow === 'horizontal' && horizGap >= 32) {
            swap = acx > bcx;
          } else if (horizGap >= 32 && vertGap < 32) {
            swap = acx > bcx;
          } else if (vertGap >= 32 && horizGap < 32) {
            swap = acy > bcy;
          } else if (Math.abs(bcx - acx) >= Math.abs(bcy - acy)) {
            swap = acx > bcx;
          } else {
            swap = acy > bcy;
          }
          if (swap) {
            const tmp = source;
            source = target;
            target = tmp;
          }
        }
      }

      const labels = Array.from(
        new Set(
          group
            .map((g) => g.label?.trim())
            .filter((lbl): lbl is string => Boolean(lbl)),
        ),
      );
      const mergedLabel =
        labels.length === 0
          ? undefined
          : labels.length <= 2
            ? labels.join(' · ')
            : `${labels[0]} · ${labels[1]} +${labels.length - 2}`;

      const hasManual = group.some((g) => g.manual);
      const allCorrelator = group.every((g) => g.sourceName === 'correlator');
      const primary = group.find((g) => g.manual) ?? first;

      list.push({
        id: primary.id,
        source,
        target,
        label: mergedLabel,
        manual: hasManual || undefined,
        sourceName: allCorrelator ? 'correlator' : group.find((g) => g.sourceName && g.sourceName !== 'correlator')?.sourceName,
      });
    }
    return list;
  }, [graph.edges, resultCards, allMaps, manualEdges, geometries, appliedLayoutFlow]);

  // Keep orthogonal A* routes rock-solid on clicks & panning; only bypass A* for edges attached to actively dragged cards
  const smoothEdges = useMemo(
    () => computeSmoothBezierEdges(allEdges, geometries, appliedLayoutFlow),
    [allEdges, geometries, appliedLayoutFlow],
  );

  // Mutations
  const addEntityMut = useMutation({
    mutationFn: async (override?: { value: string; kind: EntityKind; pos?: { x: number; y: number }; fromId?: string | null }) => {
      const trimmed = (override?.value ?? newValue).trim();
      const kind = override?.kind ?? newKind;
      if (!trimmed) throw new Error('Введите значение индикатора');
      const created = await api.addEntity(investigation.id, { kind, value: trimmed });
      return {
        created,
        pos: override?.pos ?? addTargetPos,
        fromId: override?.fromId !== undefined ? override.fromId : connectNewFromId,
      };
    },
    onSuccess: ({ created, pos, fromId }) => {
      pushHistory();
      const rect = containerRef.current?.getBoundingClientRect();
      const fromGeom = fromId ? geometries[fromId] : undefined;
      const newCardH = created.entity.kind === 'CRYPTO_WALLET' || created.entity.kind === 'HASH' || created.entity.kind === 'URL' ? 138 : 112;
      const desiredX = pos
        ? pos.x - 122
        : fromGeom
          ? fromGeom.x + fromGeom.w + 148
          : rect
            ? (rect.width / 2 - pan.x) / zoom - 122
            : 260;
      const desiredY = pos
        ? pos.y - Math.round(newCardH / 2)
        : fromGeom
          ? Math.round(fromGeom.y + fromGeom.h / 2 - newCardH / 2)
          : rect
            ? (rect.height / 2 - pan.y) / zoom - Math.round(newCardH / 2)
            : 200;
      const spot = pos
        ? { x: desiredX, y: desiredY }
        : findFreeSpot({ x: desiredX, y: desiredY }, CARD_DIMS.entity.w, newCardH, Object.values(geometries), 32, 6, 'vertical-centered');

      const nextPos = { ...resolvedPositions, [created.entity.id]: spot };
      const nextEdges = fromId ? addUniqueEdge(manualEdges, fromId, created.entity.id, 'linked') : manualEdges;
      const nextHidden = hiddenIds.filter((id) => id !== created.entity.id);
      setPositions(nextPos);
      setManualEdges(nextEdges);
      if (nextHidden.length !== hiddenIds.length) {
        setHiddenIds(nextHidden);
      }
      if (kindFilter !== 'ALL' && kindFilter !== 'RISK' && kindFilter !== created.entity.kind) {
        setKindFilter('ALL');
      }
      setSelectedIds([created.entity.id]);
      scheduleSave({ positions: nextPos, manualEdges: nextEdges, hiddenIds: nextHidden });

      // Optimistically insert the new node into the cached graph so it appears immediately
      queryClient.setQueryData<InvestigationGraph>(['graph', investigation.id], (old) => {
        const base = old ?? { nodes: [], edges: [] };
        if (base.nodes.some((n) => n.id === created.entity.id)) return base;
        const optimisticNode: GraphNode = {
          id: created.entity.id,
          kind: created.entity.kind,
          label: created.entity.value,
          riskScore: created.entity.riskScore ?? 0,
          results: [],
          findings: [],
        };
        return {
          ...base,
          nodes: [...base.nodes, optimisticNode],
        };
      });

      pushNotification(`Добавлена карточка ${created.entity.kind}: ${created.entity.value}`, 'success', 2800);
      setNewValue('');
      setAddTargetPos(null);
      setConnectNewFromId(null);
      setAddModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['graph', investigation.id] });
      queryClient.invalidateQueries({ queryKey: ['case-entities', investigation.id] });
      queryClient.invalidateQueries({ queryKey: ['timeline', investigation.id] });
      onRefresh();
    },
    onError: (err) => {
      pushNotification(err instanceof Error ? err.message : 'Не удалось добавить индикатор', 'error', 4000);
    },
  });

  const uploadMut = useMutation({
    mutationFn: (file: File) => api.uploadEvidence(investigation.id, file),
    onSuccess: () => {
      setUploadFile(null);
      queryClient.invalidateQueries({ queryKey: ['evidence', investigation.id] });
      queryClient.invalidateQueries({ queryKey: ['timeline', investigation.id] });
      showToast('Файл загружен и отправлен на анализ');
    },
    onError: (err) => {
      pushNotification(err instanceof Error ? err.message : 'Не удалось загрузить файл', 'error', 4000);
    },
  });

  const pluralRu = (n: number, one: string, few: string, many: string) => {
    const abs = Math.abs(n) % 100;
    const mod10 = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (mod10 === 1) return one;
    if (mod10 >= 2 && mod10 <= 4) return few;
    return many;
  };

  const triggerEnrich = useCallback(async (entityIds: string[], specificProviders?: string[]) => {
    const valid = entityIds.filter((id) => graph.nodes.some((n) => n.id === id));
    if (valid.length === 0) return;
    setEnrichingIds((prev) => {
      const next = { ...prev };
      valid.forEach((id) => { next[id] = true; });
      return next;
    });

    // Snapshot counts before enrichment to report exact delta
    const beforeResMap = new Map<string, string>();
    for (const n of graph.nodes) {
      for (const r of n.results ?? []) {
        beforeResMap.set(r.id, r.fetchedAt ?? '');
      }
    }
    const beforeNodeIds = new Set(graph.nodes.map((n) => n.id));
    const beforeEdgeCount = graph.edges.length;

    const label = specificProviders?.length ? specificProviders.join(', ') : `все провайдеры (${valid.length})`;
    const loadingId = pushNotification(`Проверка: ${label}…`, 'loading', 0);
    try {
      const jobs = await Promise.all(
        valid.map((id) => api.enrich(id, specificProviders).catch(() => null)),
      );
      const jobIds = jobs.map((j) => j?.jobId).filter((v): v is string => Boolean(v));

      // Poll real BullMQ job completion up to 28s
      const pending = new Set(jobIds);
      let anyFailed = false;
      for (let attempt = 0; attempt < 30 && pending.size > 0; attempt++) {
        await new Promise((r) => setTimeout(r, 900));
        await Promise.all(
          Array.from(pending).map(async (jid) => {
            try {
              const st = await api.enrichmentStatus(jid);
              if (st.state === 'completed') pending.delete(jid);
              else if (st.state === 'failed') {
                pending.delete(jid);
                anyFailed = true;
              }
            } catch {
              pending.delete(jid);
            }
          }),
        );
      }

      // Fetch fresh graph to compute exact discovered records, fields, nodes & edges
      let fresh: InvestigationGraph | null = null;
      try {
        fresh = await api.graph(investigation.id);
        queryClient.setQueryData(['graph', investigation.id], fresh);
      } catch {
        // fallback to standard invalidation
      }
      onRefresh();
      dismissNotification(loadingId);

      if (fresh) {
        const touchedResults: ProviderResult[] = [];
        for (const n of fresh.nodes) {
          for (const r of n.results ?? []) {
            const prevTs = beforeResMap.get(r.id);
            if (prevTs === undefined || (r.fetchedAt && r.fetchedAt !== prevTs)) {
              touchedResults.push(r);
            }
          }
        }
        const okResults = touchedResults.filter((r) => {
          if (r.status !== 'OK') return false;
          const d = (r.data ?? {}) as Record<string, unknown>;
          if (d.found === false || d.foundCount === 0 || d.totalFound === 0 || d.listedCount === 0) return false;
          return flattenEntries(d).length > 0;
        });
        const totalFields = okResults.reduce((sum, r) => sum + flattenEntries(r.data).length, 0);
        const newNodesCount = fresh.nodes.filter((n) => !beforeNodeIds.has(n.id)).length;
        const newEdgesCount = Math.max(0, fresh.edges.length - beforeEdgeCount);

        if (okResults.length === 0 && newNodesCount === 0) {
          pushNotification(
            anyFailed
              ? `«${label}»: завершено с ошибками, данных не найдено (0)`
              : `«${label}»: ничего не найдено (0 записей)`,
            anyFailed ? 'error' : 'info',
            4500,
          );
        } else {
          const parts: string[] = [];
          if (okResults.length > 0) {
            parts.push(`найдено ${okResults.length} ${pluralRu(okResults.length, 'запись', 'записи', 'записей')} (${totalFields} ${pluralRu(totalFields, 'поле', 'поля', 'полей')})`);
          }
          if (newNodesCount > 0) {
            parts.push(`+${newNodesCount} ${pluralRu(newNodesCount, 'карточка', 'карточки', 'карточек')}`);
          }
          if (newEdgesCount > 0) {
            parts.push(`+${newEdgesCount} ${pluralRu(newEdgesCount, 'связь', 'связи', 'связей')}`);
          }
          pushNotification(
            `«${label}»: ${parts.join(', ')}`,
            anyFailed ? 'info' : 'success',
            4800,
          );
        }
      } else {
        pushNotification(
          anyFailed
            ? `Проверка (${label}) завершена с предупреждениями`
            : `Готово: ${label} — результаты обновлены на доске`,
          anyFailed ? 'error' : 'success',
          3800,
        );
      }
    } catch {
      dismissNotification(loadingId);
      pushNotification(`Ошибка запуска проверки (${label})`, 'error', 4000);
    } finally {
      setEnrichingIds((prev) => {
        const next = { ...prev };
        valid.forEach((id) => { next[id] = false; });
        return next;
      });
    }
  }, [graph.nodes, graph.edges.length, investigation.id, queryClient, onRefresh, pushNotification, dismissNotification]);

  const setConfidenceForCards = useCallback((ids: string[], level: number) => {
    if (ids.length === 0) return;
    pushHistory();
    const next = { ...cardConfidence };
    for (const id of ids) next[id] = level;
    setCardConfidence(next);
    void saveImmediately({ cardConfidence: next });
    showToast(`Уверенность: ${level}%`);
  }, [pushHistory, cardConfidence, saveImmediately, showToast]);

  const createCluster = useCallback((ids: string[], name: string, color: string) => {
    if (ids.length === 0) return;
    pushHistory();
    const cluster: BoardCluster = {
      id: `cl-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim() || `Кластер ${clusters.length + 1}`,
      color,
      cardIds: Array.from(new Set(ids)),
    };
    const next = [...clusters, cluster];
    setClusters(next);
    void saveImmediately({ clusters: next });
    showToast(`Создан кластер «${cluster.name}»`);
  }, [pushHistory, clusters, saveImmediately, showToast]);

  const removeCluster = useCallback((clusterId: string) => {
    pushHistory();
    const next = clusters.filter((c) => c.id !== clusterId);
    setClusters(next);
    void saveImmediately({ clusters: next });
  }, [pushHistory, clusters, saveImmediately]);

  const addNoteCard = useCallback((nearId?: string, atPos?: { x: number; y: number }) => {
    pushHistory();
    const id = `txt-${crypto.randomUUID().slice(0, 8)}`;
    const nearGeom = nearId ? geometries[nearId] : undefined;
    const rect = containerRef.current?.getBoundingClientRect();
    const blockW = 420;
    const blockH = 260;
    const desiredX = atPos ? atPos.x - blockW / 2 : nearGeom ? nearGeom.x + nearGeom.w + 90 : rect ? (rect.width / 2 - pan.x) / zoom - blockW / 2 : 320;
    const desiredY = atPos ? atPos.y - 30 : nearGeom ? nearGeom.y - 10 : rect ? (rect.height / 2 - pan.y) / zoom - blockH / 2 : 220;
    const { x, y } = atPos
      ? { x: desiredX, y: desiredY }
      : findFreeSpot({ x: desiredX, y: desiredY }, blockW, blockH, Object.values(geometries), 36, 4, 'vertical');
    const note: BoardNote = { id, title: 'Инфо-блок', body: '', x, y, w: blockW, h: blockH, kind: 'text-block', category: 'Справка' };
    setEditingNoteIds((prev) => [...prev, id]);
    const nextNotes = [...notes, note];
    const nextPos = { ...resolvedPositions, [id]: { x, y } };
    const nextEdges = nearId ? addUniqueEdge(manualEdges, nearId, id, 'note') : manualEdges;
    setNotes(nextNotes);
    setPositions(nextPos);
    setManualEdges(nextEdges);
    setSelectedIds([id]);
    scheduleSave({ notes: nextNotes, positions: nextPos, manualEdges: nextEdges });
  }, [pushHistory, geometries, resolvedPositions, pan, zoom, notes, manualEdges, scheduleSave]);

  const spawnFactBlocksForEntity = useCallback((entityId: string) => {
    const node = graph.nodes.find((n) => n.id === entityId);
    if (!node) return;

    // Collect normalized labels of all already-connected entities on the board to prevent duplicates
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
    const connectedValues = new Set<string>();
    const addNorm = (v?: string) => {
      const clean = (v ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
      if (clean) connectedValues.add(clean);
    };
    addNorm(node.label);
    for (const e of [...graph.edges, ...manualEdges]) {
      if (e.source === entityId && nodeById.has(e.target)) {
        addNorm(nodeById.get(e.target)!.label);
      } else if (e.target === entityId && nodeById.has(e.source)) {
        addNorm(nodeById.get(e.source)!.label);
      }
    }

    const blocks = extractEntityFactBlocks(node, connectedValues);
    if (blocks.length === 0) {
      showToast('Уникальных фактов для вынесения не найдено — все связи уже на графе');
      return;
    }

    pushHistory();
    const baseGeom = geometries[entityId];
    const basePos = resolvedPositions[entityId] ?? { x: baseGeom?.x ?? 200, y: baseGeom?.y ?? 200 };
    const baseW = baseGeom?.w ?? 244;
    const baseH = baseGeom?.h ?? 112;
    const parentCenterY = basePos.y + baseH / 2;
    const occupied = Object.values(geometries);
    const nextNotes = [...notes];
    let nextEdges = [...manualEdges];
    const nextPositions = { ...resolvedPositions };
    let createdCount = 0;
    let updatedCount = 0;

    // Pre-compute total height of newly created INFO fact cards so they fan out symmetrically around parentCenterY
    const FACT_GAP_Y = 24;
    const FACT_GUTTER_X = 148;
    const nodeTechStack = extractTechStackFromResults(node.results ?? []);
    const newBlockHeights = blocks
      .filter((blk) => !nextNotes.some((n) => n.id === `note-fact-${entityId}-${blk.categoryKey}`))
      .map((blk) => {
        const extra =
          blk.categoryKey === 'stack' && nodeTechStack.length > 0
            ? Math.min(180, 48 + Math.ceil(nodeTechStack.length / 2) * 28)
            : 0;
        return Math.min(360, Math.max(112, 54 + blk.items.length * 40 + extra));
      });
    const totalNewH =
      newBlockHeights.reduce((sum, h) => sum + h, 0) + Math.max(0, newBlockHeights.length - 1) * FACT_GAP_Y;
    let cursorY = Math.round(parentCenterY - totalNewH / 2);

    blocks.forEach((blk) => {
      const factId = `note-fact-${entityId}-${blk.categoryKey}`;
      const bodyText = blk.items.map((it) => `${it.label}: ${it.href ? `${it.value} (${it.href})` : it.value}`).join('\n');
      const blockTechStack = blk.categoryKey === 'stack' ? extractTechStackFromResults(node.results ?? []) : [];
      const cardW = blockTechStack.length > 0 ? 312 : 282;
      const techExtraH = blockTechStack.length > 0 ? Math.min(180, 48 + Math.ceil(blockTechStack.length / 2) * 28) : 0;
      const cardH = Math.min(360, Math.max(112, 54 + blk.items.length * 40 + techExtraH));
      const existingIdx = nextNotes.findIndex((n) => n.id === factId);

      if (existingIdx >= 0) {
        nextNotes[existingIdx] = {
          ...nextNotes[existingIdx],
          title: blk.title,
          category: blk.category,
          body: bodyText,
          color: blk.color,
          kind: 'info-fact',
          factItems: blk.items,
          techStack: blockTechStack.length > 0 ? blockTechStack : undefined,
          sourceEntityId: entityId,
          w: cardW,
          h: cardH,
          collapsed: false,
        };
        updatedCount++;
      } else {
        const desired = {
          x: basePos.x + baseW + FACT_GUTTER_X,
          y: cursorY,
        };
        const spot = findFreeSpot(desired, cardW, cardH, occupied, FACT_GAP_Y, 6, 'vertical-centered');
        occupied.push({ id: factId, x: spot.x, y: spot.y, w: cardW, h: cardH });
        cursorY = spot.y + cardH + FACT_GAP_Y;
        nextNotes.push({
          id: factId,
          title: blk.title,
          category: blk.category,
          body: bodyText,
          x: spot.x,
          y: spot.y,
          w: cardW,
          h: cardH,
          color: blk.color,
          kind: 'info-fact',
          factItems: blk.items,
          techStack: blockTechStack.length > 0 ? blockTechStack : undefined,
          sourceEntityId: entityId,
          collapsed: false,
        });
        nextPositions[factId] = spot;
        createdCount++;
      }

      nextEdges = addUniqueEdge(nextEdges, entityId, factId, blk.relation);
    });

    const factIdSet = new Set(blocks.map((b) => `note-fact-${entityId}-${b.categoryKey}`));
    const nextHidden = hiddenIds.filter((id) => !factIdSet.has(id));
    setNotes(nextNotes);
    setManualEdges(nextEdges);
    setPositions(nextPositions);
    setHiddenIds(nextHidden);
    scheduleSave({ notes: nextNotes, manualEdges: nextEdges, positions: nextPositions, hiddenIds: nextHidden });
    showToast(
      createdCount > 0
        ? `Вынесено на граф: ${createdCount} инфо-блок(а)${updatedCount > 0 ? `, обновлено: ${updatedCount}` : ''}`
        : `Обновлено инфо-блоков: ${updatedCount}`,
    );
  }, [graph.nodes, graph.edges, manualEdges, hiddenIds, pushHistory, geometries, resolvedPositions, notes, scheduleSave, showToast]);

  const addMapCard = useCallback((nearId?: string, atPos?: { x: number; y: number }) => {
    pushHistory();
    const id = `umap-${crypto.randomUUID().slice(0, 8)}`;
    const nearGeom = nearId ? geometries[nearId] : undefined;
    const rect = containerRef.current?.getBoundingClientRect();
    const desiredX = atPos ? atPos.x - 150 : nearGeom ? nearGeom.x + nearGeom.w + 132 : rect ? (rect.width / 2 - pan.x) / zoom - 150 : 420;
    const desiredY = atPos ? atPos.y - 40 : nearGeom ? Math.round(nearGeom.y + nearGeom.h / 2 - CARD_DIMS.map.h / 2) : rect ? (rect.height / 2 - pan.y) / zoom - 91 : 260;
    const { x, y } = atPos
      ? { x: desiredX, y: desiredY }
      : findFreeSpot({ x: desiredX, y: desiredY }, CARD_DIMS.map.w, CARD_DIMS.map.h, Object.values(geometries), 32, 4, 'vertical-centered');
    const mapCard: BoardMapCard = { id, label: 'Amsterdam, Netherlands', lat: 52.3676, lon: 4.9041, x, y, sourceNodeId: nearId };
    const nextMaps = [...maps, mapCard];
    const nextPos = { ...resolvedPositions, [id]: { x, y } };
    setMaps(nextMaps);
    setPositions(nextPos);
    setSelectedIds([id]);
    scheduleSave({ maps: nextMaps, positions: nextPos });
  }, [pushHistory, geometries, resolvedPositions, pan, zoom, maps, scheduleSave]);

  const setColorForCards = useCallback((ids: string[], colorId: string) => {
    if (ids.length === 0) return;
    pushHistory();
    const nextColors = { ...cardColors };
    for (const id of ids) {
      if (colorId === 'none') delete nextColors[id];
      else nextColors[id] = colorId;
    }
    setCardColors(nextColors);
    scheduleSave({ cardColors: nextColors });
  }, [pushHistory, cardColors, scheduleSave]);

  const removeCards = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    pushHistory();
    const idSet = new Set(ids);
    const nextNotes = notes.filter((n) => !idSet.has(n.id));
    const nextMaps = maps.filter((m) => !idSet.has(m.id));
    const nextEdges = manualEdges.filter((e) => !idSet.has(e.source) && !idSet.has(e.target));
    const entityIdsToDetach = ids.filter((id) => graph.nodes.some((n) => n.id === id));
    const expandedToHide: string[] = [];
    for (const id of ids) {
      if (id.startsWith('note-') || id.startsWith('umap-')) continue;
      if (id.startsWith('res-bundle-')) {
        const eid = id.slice('res-bundle-'.length);
        const targetNode = graph.nodes.find((n) => n.id === eid);
        for (const r of targetNode?.results ?? []) {
          expandedToHide.push(`res-${r.id}`);
        }
        continue;
      }
      expandedToHide.push(id);
    }
    const nextHidden = Array.from(new Set([...hiddenIds, ...expandedToHide]));
    setNotes(nextNotes);
    setMaps(nextMaps);
    setManualEdges(nextEdges);
    setHiddenIds(nextHidden);
    setSelectedIds([]);
    void saveImmediately({ notes: nextNotes, maps: nextMaps, manualEdges: nextEdges, hiddenIds: nextHidden });
    if (entityIdsToDetach.length > 0) {
      void Promise.all(entityIdsToDetach.map((eid) => api.detachEntity(investigation.id, eid).catch(() => null))).then(() => {
        queryClient.invalidateQueries({ queryKey: ['graph', investigation.id] });
        queryClient.invalidateQueries({ queryKey: ['investigations'] });
      });
    }
  }, [pushHistory, notes, maps, manualEdges, hiddenIds, graph.nodes, saveImmediately, investigation.id, queryClient]);

  // Reversible hide on board (used by Delete/Backspace — fully undoable via Ctrl+Z & Hidden menu)
  const hideCardsOnBoard = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    pushHistory();
    const idSet = new Set(ids);
    const nextNotes = notes.filter((n) => !idSet.has(n.id));
    const nextMaps = maps.filter((m) => !idSet.has(m.id));
    const nextEdges = manualEdges.filter((e) => !idSet.has(e.source) && !idSet.has(e.target));
    const expandedToHide: string[] = [];
    for (const id of ids) {
      if (id.startsWith('note-') || id.startsWith('umap-')) continue;
      if (id.startsWith('res-bundle-')) {
        const eid = id.slice('res-bundle-'.length);
        const targetNode = graph.nodes.find((n) => n.id === eid);
        for (const r of targetNode?.results ?? []) {
          expandedToHide.push(`res-${r.id}`);
        }
        continue;
      }
      expandedToHide.push(id);
    }
    const nextHidden = Array.from(new Set([...hiddenIds, ...expandedToHide]));
    setNotes(nextNotes);
    setMaps(nextMaps);
    setManualEdges(nextEdges);
    setHiddenIds(nextHidden);
    setSelectedIds([]);
    scheduleSave({ notes: nextNotes, maps: nextMaps, manualEdges: nextEdges, hiddenIds: nextHidden });
    showToast(expandedToHide.length > 0 ? `Скрыто с доски (${ids.length}) · Ctrl+Z для отмены` : `Удалено (${ids.length}) · Ctrl+Z`);
  }, [pushHistory, notes, maps, manualEdges, hiddenIds, graph.nodes, scheduleSave, showToast]);

  const removeManualEdge = useCallback((edgeId: string) => {
    pushHistory();
    const nextEdges = manualEdges.filter((e) => (e.id || `m-${e.source}-${e.target}`) !== edgeId);
    setManualEdges(nextEdges);
    setSelectedEdgeId(null);
    scheduleSave({ manualEdges: nextEdges });
  }, [pushHistory, manualEdges, scheduleSave]);

  const duplicateSelectedNotes = useCallback(() => {
    const targetNotes = notes.filter((n) => selectedSet.has(n.id));
    if (targetNotes.length === 0) return;
    pushHistory();
    const createdNotes: BoardNote[] = [];
    const nextPos = { ...resolvedPositions };
    for (const n of targetNotes) {
      const id = `note-${crypto.randomUUID().slice(0, 8)}`;
      const cur = resolvedPositions[n.id] ?? { x: n.x, y: n.y };
      createdNotes.push({ ...n, id, x: cur.x + 36, y: cur.y + 36 });
      nextPos[id] = { x: cur.x + 36, y: cur.y + 36 };
    }
    const nextNotes = [...notes, ...createdNotes];
    setNotes(nextNotes);
    setPositions(nextPos);
    setSelectedIds(createdNotes.map((n) => n.id));
    scheduleSave({ notes: nextNotes, positions: nextPos });
    showToast('Дублировано');
  }, [notes, selectedSet, pushHistory, resolvedPositions, scheduleSave, showToast]);

  const pasteFromClipboard = useCallback(async (atPos?: { x: number; y: number }) => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return;
      const detected = detectEntityKind(text);
      if (detected) {
        addEntityMut.mutate({ value: text, kind: detected, pos: atPos, fromId: primarySelectedId });
        showToast(`Вставлен ${detected}: ${text}`);
      } else {
        pushHistory();
        const id = `note-${crypto.randomUUID().slice(0, 8)}`;
        const rect = containerRef.current?.getBoundingClientRect();
        const x = atPos ? atPos.x : rect ? (rect.width / 2 - pan.x) / zoom - 128 : 300;
        const y = atPos ? atPos.y : rect ? (rect.height / 2 - pan.y) / zoom - 74 : 200;
        const note: BoardNote = { id, title: 'Из буфера', body: text, x, y };
        const nextNotes = [...notes, note];
        const nextPos = { ...resolvedPositions, [id]: { x, y } };
        setNotes(nextNotes);
        setPositions(nextPos);
        setSelectedIds([id]);
        scheduleSave({ notes: nextNotes, positions: nextPos });
        showToast('Вставлена заметка из буфера');
      }
    } catch {
      showToast('Нет доступа к буферу обмена');
    }
  }, [addEntityMut, primarySelectedId, pushHistory, pan, zoom, notes, resolvedPositions, scheduleSave, showToast]);

  useEffect(() => {
    if (selectedIds.length < 2 && alignMenuOpen) {
      setAlignMenuOpen(false);
    }
  }, [selectedIds.length, alignMenuOpen]);

  useEffect(() => {
    const clearGuides = () => setActiveSnapGuides(null);
    window.addEventListener('blur', clearGuides);
    return () => window.removeEventListener('blur', clearGuides);
  }, []);

  const alignSelectedGrid = useCallback(() => {
    if (selectedIds.length < 2) return;
    pushHistory();
    const cards = selectedIds.map((id) => geometries[id]).filter(Boolean);
    const startX = Math.min(...cards.map((c) => c.x));
    const startY = Math.min(...cards.map((c) => c.y));
    const cols = Math.ceil(Math.sqrt(cards.length));
    const nextPos = { ...resolvedPositions };
    cards.forEach((c, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      nextPos[c.id] = { x: startX + col * (CARD_DIMS.result.w + 52), y: startY + row * (CARD_DIMS.result.h + 40) };
    });
    setPositions(nextPos);
    setAlignMenuOpen(false);
    scheduleSave({ positions: nextPos });
    showToast('Выровнено по сетке');
  }, [selectedIds, geometries, pushHistory, resolvedPositions, scheduleSave, showToast]);

  const applyAlignMode = useCallback(
    (mode: AlignMode) => {
      const rects: SnapRect[] = selectedIds
        .map((id) => geometries[id])
        .filter((g): g is NonNullable<typeof g> => Boolean(g))
        .map((g) => ({ id: g.id, x: g.x, y: g.y, w: g.w, h: g.h }));
      const minNeeded = mode === 'distribute-x' || mode === 'distribute-y' ? 3 : 2;
      if (rects.length < minNeeded) return;
      const updated = computeAlignOrDistribute(rects, mode);
      if (Object.keys(updated).length === 0) return;
      pushHistory();
      const nextPos = { ...resolvedPositions, ...updated };
      setPositions(nextPos);
      setAlignMenuOpen(false);
      scheduleSave({ positions: nextPos });
      const labels: Record<AlignMode, string> = {
        left: 'Выровнено по левому краю',
        'center-x': 'Выровнено по центру X',
        right: 'Выровнено по правому краю',
        top: 'Выровнено по верхнему краю',
        'center-y': 'Выровнено по центру Y',
        bottom: 'Выровнено по нижнему краю',
        'distribute-x': 'Распределено равномерно по горизонтали',
        'distribute-y': 'Распределено равномерно по вертикали',
      };
      showToast(labels[mode]);
    },
    [selectedIds, geometries, pushHistory, resolvedPositions, scheduleSave, showToast],
  );

  const fitToView = useCallback((onlySelected = false) => {
    const cards = onlySelected && selectedIds.length > 0
      ? selectedIds.map((id) => geometries[id]).filter(Boolean)
      : Object.values(geometries);
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || cards.length === 0) {
      setZoom(1);
      setPan({ x: 140, y: 110 });
      return;
    }
    const minX = Math.min(...cards.map((c) => c.x));
    const minY = Math.min(...cards.map((c) => c.y));
    const maxX = Math.max(...cards.map((c) => c.x + c.w));
    const maxY = Math.max(...cards.map((c) => c.y + c.h));
    const w = Math.max(300, maxX - minX + 180);
    const h = Math.max(240, maxY - minY + 180);
    const nextZoom = Math.max(0.35, Math.min(1.15, Math.min(rect.width / w, rect.height / h)));
    const nextPan = {
      x: rect.width / 2 - ((minX + maxX) / 2) * nextZoom,
      y: rect.height / 2 - ((minY + maxY) / 2) * nextZoom,
    };
    setZoom(nextZoom);
    setPan(nextPan);
    scheduleSave({ zoom: nextZoom, pan: nextPan });
  }, [geometries, selectedIds, scheduleSave]);

  function copyText(id: string, text: string) {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    showToast('Скопировано');
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1400);
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify({ investigation, graph: { ...graph, positions }, notes, maps, manualEdges, strokes, hiddenIds, cardColors, cardConfidence, clusters, pinnedIds, zoom, pan }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `osint-board-${investigation.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportSvg() {
    const cards = Object.values(geometries);
    if (cards.length === 0) return;
    const minX = Math.min(...cards.map((c) => c.x)) - 60;
    const minY = Math.min(...cards.map((c) => c.y)) - 60;
    const maxX = Math.max(...cards.map((c) => c.x + c.w)) + 60;
    const maxY = Math.max(...cards.map((c) => c.y + c.h)) + 60;
    const w = Math.max(400, maxX - minX);
    const h = Math.max(300, maxY - minY);
    const edgePaths = allEdges
      .map((edge) => {
        const a = geometries[edge.source];
        const b = geometries[edge.target];
        if (!a || !b) return '';
        const { x1, y1, x2, y2, axis } = bestAnchors(a, b, 3, appliedLayoutFlow);
        const path = smoothEdges[edge.id]?.path ?? bezierPath(x1, y1, x2, y2, axis);
        return `<path d="${path}" fill="none" stroke="#98aee2" stroke-opacity="0.55" stroke-width="1.6"/>`;
      })
      .join('');
    const cardRects = cards
      .map((c) => {
        const node = graph.nodes.find((n) => n.id === c.id);
        const label = (node?.label ?? notes.find((n) => n.id === c.id)?.title ?? c.id).replace(/[<>&"]/g, '');
        return `<g><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="12" fill="#18181b" stroke="rgba(255,255,255,0.16)"/><text x="${c.x + 14}" y="${c.y + 36}" fill="#ececef" font-family="monospace" font-size="13">${label.slice(0, 28)}</text></g>`;
      })
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${w} ${h}" width="${w}" height="${h}"><rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="#141416"/>${edgePaths}${cardRects}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `osint-board-${investigation.id.slice(0, 8)}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('SVG экспортирован');
  }

  async function saveBoardTitle() {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (!trimmed || trimmed === investigation.title) return;
    try {
      await api.updateInvestigation(investigation.id, { title: trimmed });
      queryClient.invalidateQueries({ queryKey: ['investigation', investigation.id] });
      queryClient.invalidateQueries({ queryKey: ['investigations'] });
      showToast('Название доски обновлено');
    } catch (err) {
      setTitleDraft(investigation.title);
      pushNotification(err instanceof Error ? err.message : 'Не удалось переименовать доску', 'error', 3500);
    }
  }

  function updateManualEdgeLabel(edgeId: string, label: string) {
    pushHistory();
    const next = manualEdges.map((e) => ((e.id || `m-${e.source}-${e.target}`) === edgeId ? { ...e, relation: label.trim() || 'linked' } : e));
    setManualEdges(next);
    void saveImmediately({ manualEdges: next });
    setSelectedEdgeId(null);
    showToast('Подпись связи обновлена');
  }

  // Figma-grade Mac trackpad + mouse wheel + Safari pinch gesture navigation
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function zoomAtPoint(clientX: number, clientY: number, scaleFactor: number) {
      const rect = el!.getBoundingClientRect();
      const clampedFactor = Math.max(0.5, Math.min(2.0, scaleFactor));
      setZoom((prevZoom) => {
        const nextZoom = Math.max(0.2, Math.min(2.5, prevZoom * clampedFactor));
        const mx = clientX - rect.left;
        const my = clientY - rect.top;
        setPan((prevPan) => ({
          x: mx - ((mx - prevPan.x) / prevZoom) * nextZoom,
          y: my - ((my - prevPan.y) / prevZoom) * nextZoom,
        }));
        return nextZoom;
      });
    }

    function handleWheel(e: WheelEvent) {
      if ((e.target as HTMLElement | null)?.closest('.wb-scroll')) return;
      e.preventDefault();

      // Pinch-to-zoom on Mac/precision trackpad sets ctrlKey=true; Cmd+scroll also zooms
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const factor = Math.exp(-delta * 0.01);
        zoomAtPoint(e.clientX, e.clientY, factor);
        return;
      }

      // Classic discrete line-mode mouse wheel zooms around cursor
      if (e.deltaMode !== 0) {
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        zoomAtPoint(e.clientX, e.clientY, factor);
        return;
      }

      // Shift + 2-finger trackpad scroll pans smoothly
      if (e.shiftKey) {
        setPan((prevPan) => ({
          x: prevPan.x - e.deltaX,
          y: prevPan.y - e.deltaY,
        }));
        return;
      }

      // Default Mac trackpad 2-finger vertical scroll: smooth zoom around cursor
      if (Math.abs(e.deltaY) > 0.01) {
        const factor = Math.max(0.86, Math.min(1.16, Math.exp(-e.deltaY * 0.0045)));
        zoomAtPoint(e.clientX, e.clientY, factor);
      }
    }

    // Native Safari trackpad pinch gesture events (prevents full-page browser zoom)
    let lastGestureScale = 1;
    function handleGestureStart(e: Event) {
      e.preventDefault();
      lastGestureScale = (e as unknown as { scale?: number }).scale || 1;
    }
    function handleGestureChange(e: Event) {
      e.preventDefault();
      const ge = e as unknown as { scale?: number; clientX?: number; clientY?: number };
      const scale = ge.scale || 1;
      const ratio = scale / (lastGestureScale || 1);
      lastGestureScale = scale;
      const rect = el!.getBoundingClientRect();
      const cx = typeof ge.clientX === 'number' && ge.clientX > 0 ? ge.clientX : rect.left + rect.width / 2;
      const cy = typeof ge.clientY === 'number' && ge.clientY > 0 ? ge.clientY : rect.top + rect.height / 2;
      zoomAtPoint(cx, cy, ratio);
    }
    function handleGestureEnd(e: Event) {
      e.preventDefault();
      lastGestureScale = 1;
    }

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('gesturestart', handleGestureStart, { passive: false } as AddEventListenerOptions);
    el.addEventListener('gesturechange', handleGestureChange, { passive: false } as AddEventListenerOptions);
    el.addEventListener('gestureend', handleGestureEnd, { passive: false } as AddEventListenerOptions);
    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('gesturestart', handleGestureStart);
      el.removeEventListener('gesturechange', handleGestureChange);
      el.removeEventListener('gestureend', handleGestureEnd);
    };
  }, []);
  // Global keyboard shortcuts
  useEffect(() => {
    function isTyping(target: EventTarget | null): boolean {
      const el = target as HTMLElement | null;
      if (!el) return false;
      if (el.isContentEditable) return true;
      if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
      if (el.tagName === 'INPUT') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color'].includes(type);
      }
      return false;
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.code === 'Space' && !isTyping(e.target)) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      if (e.key === 'Escape') {
        if (isTyping(e.target)) return;
        // Single-layer Escape stack: close only the topmost active layer
        if (contextMenu || dropSpawnMenu || dragConnect || connectingFrom) {
          setContextMenu(null);
          setDropSpawnMenu(null);
          setDragConnect(null);
          setConnectingFrom(null);
          return;
        }
        if (layoutMenuOpen || hiddenMenuOpen || filterBarOpen || suggestionsOpen || searchOpen) {
          setLayoutMenuOpen(false);
          setHiddenMenuOpen(false);
          setFilterBarOpen(false);
          setSuggestionsOpen(false);
          setSearchOpen(false);
          return;
        }
        if (cleanupModalOpen) { setCleanupModalOpen(false); return; }
        if (cryptoTraceEntity) { setCryptoTraceEntity(null); return; }
        if (playbookEntity) { setPlaybookEntity(null); return; }
        if (addModalOpen) { setAddModalOpen(false); return; }
        if (iocModalOpen) { setIocModalOpen(false); return; }
        if (snapshotsModalOpen) { setSnapshotsModalOpen(false); return; }
        if (exportModalOpen) { setExportModalOpen(false); return; }
        if (view3DOpen) { setView3DOpen(false); return; }
        if (globalMapOpen) { setGlobalMapOpen(false); return; }
        if (briefingOpen) { setBriefingOpen(false); return; }
        if (inspectEntityId) { setInspectEntityId(null); return; }
        if (drawerTab !== 'none') { setDrawerTab('none'); return; }
        if (highlightedPath) { setHighlightedPath(null); return; }
        if (selectedIds.length > 0 || selectedEdgeId || tool !== 'select') {
          setSelectedIds([]);
          setSelectedEdgeId(null);
          setTool('select');
        }
        return;
      }
      if (isTyping(e.target) || isTyping(document.activeElement)) return;

      const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
      if (mod && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.code === 'KeyY') { e.preventDefault(); redo(); return; }
      if (mod && (e.code === 'KeyA' || e.key.toLowerCase() === 'a' || e.key.toLowerCase() === 'ф')) {
        e.preventDefault();
        e.stopPropagation();
        window.getSelection()?.removeAllRanges();
        const allIds = Object.keys(geometries);
        setSelectedIds(allIds);
        setSelectedEdgeId(null);
        if (allIds.length > 0) showToast(`Выделено блоков: ${allIds.length}`);
        return;
      }
      if (mod && e.code === 'KeyD') { e.preventDefault(); duplicateSelectedNotes(); return; }
      if (mod && e.code === 'KeyC' && selectedIds.length > 0) {
        const labels = selectedIds
          .map((id) => graph.nodes.find((n) => n.id === id)?.label ?? notes.find((n) => n.id === id)?.body)
          .filter(Boolean);
        if (labels.length > 0) {
          void navigator.clipboard?.writeText(labels.join('\n'));
          showToast(`Скопировано (${labels.length})`);
        }
        return;
      }
      if (mod && e.code === 'KeyV') { e.preventDefault(); void pasteFromClipboard(); return; }
      if (mod && e.code === 'KeyK') { e.preventDefault(); setSearchOpen((v) => !v); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) { e.preventDefault(); hideCardsOnBoard(selectedIds); }
        else if (selectedEdgeId) { e.preventDefault(); removeManualEdge(selectedEdgeId); }
        return;
      }
      if (mod || e.altKey) return;
      if (e.code === 'KeyV') setTool('select');
      else if (e.code === 'KeyH') setTool('pan');
      else if (e.code === 'KeyC') setTool('connect');
      else if (e.code === 'KeyP') setTool('draw');
      else if (e.code === 'KeyN') addNoteCard(primarySelectedId ?? undefined);
      else if (e.code === 'KeyM') setShowMinimap((v) => !v);
      else if (e.code === 'KeyF') fitToView(selectedIds.length > 0);
      else if (e.key === '=' || e.key === '+') setZoom((z) => Math.min(2.2, z * 1.15));
      else if (e.key === '-') setZoom((z) => Math.max(0.25, z * 0.85));
      else if (e.key === '0') { setZoom(1); setPan({ x: 140, y: 110 }); }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === 'Space') setSpacePressed(false);
    }
    function onWindowBlur() {
      setSpacePressed(false);
    }
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [undo, redo, geometries, duplicateSelectedNotes, selectedIds, selectedEdgeId, primarySelectedId, graph.nodes, notes, pasteFromClipboard, removeCards, removeManualEdge, addNoteCard, fitToView, showToast]);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom };
  }, [pan, zoom]);

  // Canvas pointer handlers
  function onCanvasPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    setContextMenu(null);
    setDropSpawnMenu(null);

    // Blur any previously focused input/textarea when clicking the board so Cmd+A targets blocks
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
      if (!(e.target as HTMLElement | null)?.closest('input, textarea, [contenteditable="true"]')) {
        active.blur();
      }
    }

    // Never hijack right-click on cards/edges — let their own onContextMenu fire cleanly
    if (e.button === 2 && e.target !== e.currentTarget) return;

    if (e.button === 1 || e.button === 2 || (e.button === 0 && effectiveTool === 'pan')) {
      if (e.button !== 2) e.preventDefault();
      window.getSelection()?.removeAllRanges();
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y, button: e.button, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (e.target !== e.currentTarget) return;

    // Only dismiss open HUD popovers when clicking directly on the empty canvas (not on HUD buttons/menus!)
    setLayoutMenuOpen(false);
    setHiddenMenuOpen(false);
    setFilterBarOpen(false);
    setSuggestionsOpen(false);
    setSearchOpen(false);

    const world = screenToWorld(e.clientX, e.clientY);

    if (e.button === 0 && effectiveTool === 'draw') {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      const stroke: BoardStroke = { id: `str-${Date.now()}`, color: penColor, width: 2.5, points: [[world.x, world.y]] };
      setActiveStroke(stroke);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 0) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      setConnectingFrom(null);
      setSelectedEdgeId(null);
      // Shift + LMB drag on empty canvas performs marquee box-selection;
      // plain LMB drag on empty canvas grabs & pans the board (ideal for Mac trackpad click-drag)
      if (e.shiftKey) {
        marqueeRef.current = { startX: world.x, startY: world.y, additive: true, baseSelection: selectedIds };
        setMarquee({ x1: world.x, y1: world.y, x2: world.x, y2: world.y });
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      setSelectedIds([]);
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y, button: e.button, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  }

  function onCanvasPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const world = screenToWorld(e.clientX, e.clientY);
    if (connectingFrom && !dragConnect) {
      setMouseWorld(world);
    }

    if (dragConnect) {
      const hit = hitTestCard(geometries, world.x, world.y, dragConnect.sourceId);
      setDragConnect((prev) => (prev ? { ...prev, worldX: world.x, worldY: world.y, hoverTargetId: hit } : null));
      return;
    }

    if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) {
        panDragRef.current.moved = true;
        if (!isMoving) setIsMoving(true);
      }
      setPan({ x: panDragRef.current.origX + dx, y: panDragRef.current.origY + dy });
      return;
    }

    if (activeStroke) {
      setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, [world.x, world.y]] } : null));
      return;
    }

    if (marqueeRef.current) {
      const { startX, startY, additive, baseSelection } = marqueeRef.current;
      const x1 = Math.min(startX, world.x);
      const y1 = Math.min(startY, world.y);
      const x2 = Math.max(startX, world.x);
      const y2 = Math.max(startY, world.y);
      setMarquee({ x1, y1, x2, y2 });
      const hits = Object.values(geometries)
        .filter((g) => rectsIntersect(x1, y1, x2, y2, g.x, g.y, g.x + g.w, g.y + g.h))
        .map((g) => g.id);
      setSelectedIds(additive ? Array.from(new Set([...baseSelection, ...hits])) : hits);
      return;
    }

    if (groupDragRef.current) {
      const { startX, startY, origins, groupBounds, staticRects } = groupDragRef.current;
      const rawDx = (e.clientX - startX) / zoom;
      const rawDy = (e.clientY - startY) / zoom;
      if (Math.hypot(rawDx, rawDy) > 6) {
        groupDragRef.current.moved = true;
        if (!isMoving) setIsMoving(true);
        if (draggingCardIds.length === 0) setDraggingCardIds(Object.keys(origins));
      }
      if (!groupDragRef.current.moved) return;

      let finalDx = rawDx;
      let finalDy = rawDy;
      if (snapEnabled && !e.altKey && staticRects.length > 0) {
        const threshold = Math.min(14, Math.max(4, 7 / zoom));
        const snap = computeSmartSnap(
          {
            x: groupBounds.x + rawDx,
            y: groupBounds.y + rawDy,
            w: groupBounds.w,
            h: groupBounds.h,
          },
          staticRects,
          threshold,
        );
        finalDx = rawDx + snap.dx;
        finalDy = rawDy + snap.dy;
        if (snap.guides.length > 0 || snap.spacingGuides.length > 0) {
          setActiveSnapGuides({ guides: snap.guides, spacingGuides: snap.spacingGuides });
        } else {
          setActiveSnapGuides(null);
        }
      } else {
        setActiveSnapGuides(null);
      }

      setPositions((prev) => {
        const next = { ...prev };
        for (const [id, orig] of Object.entries(origins)) {
          next[id] = {
            x: Math.round((orig.x + finalDx) * 2) / 2,
            y: Math.round((orig.y + finalDy) * 2) / 2,
          };
        }
        if (groupDragRef.current) {
          groupDragRef.current.latestPositions = next;
        }
        return next;
      });
    }
  }

  function onCanvasPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (isMoving) setIsMoving(false);
    if (draggingCardIds.length > 0) setDraggingCardIds([]);
    setActiveSnapGuides(null);
    if (dragConnect) {
      const { sourceId, hoverTargetId, worldX, worldY } = dragConnect;
      setDragConnect(null);
      if (hoverTargetId) {
        const nextEdges = addUniqueEdge(manualEdges, sourceId, hoverTargetId, 'linked');
        if (nextEdges.length === manualEdges.length) {
          showToast('Связь уже существует');
        } else {
          pushHistory();
          setManualEdges(nextEdges);
          void saveImmediately({ manualEdges: nextEdges });
          showToast('Карточки связаны');
        }
      } else {
        // Released on empty canvas -> open drop-spawn menu to create a new connected card right here!
        setDropSpawnMenu({
          sourceId,
          screenX: Math.min(e.clientX, window.innerWidth - 220),
          screenY: Math.min(e.clientY, window.innerHeight - 170),
          worldX,
          worldY,
        });
      }
      return;
    }

    if (panDragRef.current) {
      const wasMoved = panDragRef.current.moved;
      panDragRef.current = null;
      if (wasMoved) scheduleSave({ pan });
    }
    if (activeStroke) {
      const finished = activeStroke;
      setActiveStroke(null);
      if (finished.points.length >= 2) {
        pushHistory();
        const nextStrokes = [...strokes, finished];
        setStrokes(nextStrokes);
        void saveImmediately({ strokes: nextStrokes });
      }
    }
    if (marqueeRef.current) {
      marqueeRef.current = null;
      setMarquee(null);
    }
    if (groupDragRef.current) {
      const wasMoved = groupDragRef.current.moved;
      const latestPos = groupDragRef.current.latestPositions;
      groupDragRef.current = null;
      if (wasMoved) scheduleSave({ positions: latestPos ?? positions });
    }
  }

  function onCanvasContextMenu(e: React.MouseEvent<HTMLDivElement>) {
    e.preventDefault();
    if (panDragRef.current?.moved) return;
    const world = screenToWorld(e.clientX, e.clientY);
    setDropSpawnMenu(null);
    setContextMenu({
      screenX: Math.min(e.clientX, window.innerWidth - 230),
      screenY: Math.min(e.clientY, window.innerHeight - 310),
      worldX: world.x,
      worldY: world.y,
      targetType: 'canvas',
    });
  }

  function onCanvasDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const world = screenToWorld(e.clientX, e.clientY);
    setAddTargetPos(world);
    setConnectNewFromId(null);
    setAddModalOpen(true);
  }

  function startCardDrag(e: React.PointerEvent, id: string) {
    if (e.button === 2) return;
    if (effectiveTool === 'pan' || effectiveTool === 'draw') return;

    // Handle active arrow-connection mode BEFORE input/textarea early-return so clicking ANY part of a note connects cleanly!
    if (connectingFrom && connectingFrom !== id) {
      e.preventDefault();
      e.stopPropagation();
      const nextEdges = addUniqueEdge(manualEdges, connectingFrom, id, 'linked');
      setConnectingFrom(null);
      setTool('select');
      if (nextEdges.length === manualEdges.length) {
        showToast('Связь уже существует');
      } else {
        pushHistory();
        setManualEdges(nextEdges);
        void saveImmediately({ manualEdges: nextEdges });
        showToast('Карточки связаны');
      }
      return;
    }

    if (effectiveTool === 'connect') {
      e.preventDefault();
      e.stopPropagation();
      setConnectingFrom(id);
      setSelectedIds([id]);
      return;
    }

    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('input, textarea, select, button, a, .wb-selectable')) return;
    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();
    setContextMenu(null);
    setDropSpawnMenu(null);
    setSelectedEdgeId(null);

    let nextSelection: string[];
    if (e.shiftKey) {
      nextSelection = selectedSet.has(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id];
      setSelectedIds(nextSelection);
      return;
    } else if (selectedSet.has(id)) {
      nextSelection = selectedIds;
    } else {
      nextSelection = [id];
      setSelectedIds(nextSelection);
    }

    pushHistory();
    const origins: Record<string, { x: number; y: number }> = {};
    const draggedSet = new Set(nextSelection);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const sid of nextSelection) {
      const orig = resolvedPositions[sid] ?? { x: 100, y: 100 };
      origins[sid] = orig;
      const g = geometries[sid];
      const gx = g ? g.x : orig.x;
      const gy = g ? g.y : orig.y;
      const gw = g ? g.w : CARD_DIMS.entity.w;
      const gh = g ? g.h : CARD_DIMS.entity.h;
      minX = Math.min(minX, gx);
      minY = Math.min(minY, gy);
      maxX = Math.max(maxX, gx + gw);
      maxY = Math.max(maxY, gy + gh);
    }
    const groupBounds = Number.isFinite(minX)
      ? { x: minX, y: minY, w: Math.max(20, maxX - minX), h: Math.max(20, maxY - minY) }
      : { x: 100, y: 100, w: CARD_DIMS.entity.w, h: CARD_DIMS.entity.h };

    const staticRects: SnapRect[] = Object.values(geometries)
      .filter((g) => !draggedSet.has(g.id))
      .map((g) => ({ id: g.id, x: g.x, y: g.y, w: g.w, h: g.h }));

    groupDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origins,
      groupBounds,
      staticRects,
      latestPositions: null,
      moved: false,
    };
    try {
      containerRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ignore if synthetic event
    }
  }

  function onCardContextMenu(e: React.MouseEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    setDropSpawnMenu(null);
    setCtxConfidenceOpen(false);
    setCtxClusterOpen(false);
    setCtxQueriesOpen(false);
    setProvidersMenuOpen(false);
    setClusterNameDraft(`Кластер ${clusters.length + 1}`);
    if (!selectedSet.has(id)) setSelectedIds([id]);
    const world = screenToWorld(e.clientX, e.clientY);
    setContextMenu({
      screenX: e.clientX,
      screenY: e.clientY,
      worldX: world.x,
      worldY: world.y,
      targetType: 'card',
      targetId: id,
    });
  }

  function startHandleDrag(e: React.PointerEvent, id: string, side: HandleSide) {
    e.stopPropagation();
    e.preventDefault();
    setContextMenu(null);
    setDropSpawnMenu(null);
    setSelectedIds([id]);
    const world = screenToWorld(e.clientX, e.clientY);
    setDragConnect({ sourceId: id, side, worldX: world.x, worldY: world.y, hoverTargetId: null });
    containerRef.current?.setPointerCapture(e.pointerId);
  }

  async function handleFileIntelUpload(file: File, pos?: { x: number; y: number }) {
    if (file.size > 10 * 1024 * 1024) {
      showToast('Файл больше 10 МБ — выберите файл поменьше.');
      return;
    }
    const loadingId = pushNotification(`Анализ файла: ${file.name}…`, 'loading', 0);
    try {
      const report = await api.analyzeFileMetadata(investigation.id, file);
      const rawPos = pos ?? { x: Math.round((-pan.x + 360) / zoom), y: Math.round((-pan.y + 220) / zoom) };
      const basePos = pos ? rawPos : findFreeSpot(rawPos, CARD_DIMS.note.w, CARD_DIMS.note.h, Object.values(geometries), 36, 4, 'vertical');
      const noteId = `file-${Date.now()}`;
      const metaLines = Object.entries(report.metadata).map(([k, v]) => `${k}: ${v}`);
      const isImage = report.format === 'JPEG' || report.format === 'PNG';
      const bodyLines = [
        `Формат: ${report.format} · ${(report.sizeBytes / 1024).toFixed(1)} КБ`,
        `SHA-256: ${report.sha256}`,
        `MD5: ${report.md5}`,
        ...(metaLines.length ? ['', ...metaLines] : ['', 'EXIF/документ-метаданные не обнаружены']),
        ...(isImage
          ? [
            '',
            'Reverse Image Search Launchpad:',
            '• Google Lens: https://lens.google.com/',
            '• Yandex Images: https://yandex.ru/images/',
            '• TinEye: https://tineye.com/',
            '• Bing Visual: https://www.bing.com/visualsearch',
          ]
          : []),
      ];
      const newNote: BoardNote = {
        id: noteId,
        title: `Файл: ${report.filename}`,
        body: bodyLines.join('\n'),
        x: basePos.x,
        y: basePos.y,
        color: report.gps ? 'emerald' : 'slate',
      };
      pushHistory();
      const nextNotes = [...notes, newNote];
      const nextPositions = { ...positions, [noteId]: basePos };
      let nextMaps = maps;
      let nextEdges = manualEdges;

      if (report.gps) {
        const mapId = `map-exif-${Date.now()}`;
        const mapPos = { x: basePos.x + 320, y: basePos.y };
        nextMaps = [...maps, { id: mapId, label: `${report.filename} (GPS EXIF)`, lat: report.gps.lat, lon: report.gps.lng, x: mapPos.x, y: mapPos.y }];
        nextPositions[mapId] = mapPos;
        nextEdges = addUniqueEdge(manualEdges, noteId, mapId, 'gps_exif');
      }

      setNotes(nextNotes);
      setMaps(nextMaps);
      setManualEdges(nextEdges);
      setPositions(nextPositions);
      setSelectedIds([noteId]);
      void saveImmediately({ notes: nextNotes, maps: nextMaps, manualEdges: nextEdges, positions: nextPositions });
      onRefresh();
      dismissNotification(loadingId);
      if (report.gps) {
        pushNotification(
          `Файл «${report.filename}»: найдено ${metaLines.length} метаданных + GPS (${report.gps.lat.toFixed(4)}, ${report.gps.lng.toFixed(4)})`,
          'success',
          4500,
        );
      } else if (metaLines.length > 0) {
        pushNotification(
          `Файл «${report.filename}»: найдено ${metaLines.length} ${pluralRu(metaLines.length, 'поле', 'поля', 'полей')} метаданных`,
          'success',
          4000,
        );
      } else {
        pushNotification(`Файл «${report.filename}»: EXIF/метаданные не найдены (0), добавлены хеши`, 'info', 4000);
      }
    } catch (err) {
      dismissNotification(loadingId);
      pushNotification(`Ошибка анализа файла: ${(err as Error).message}`, 'error', 4000);
    }
  }

  async function runPivot(entityId: string) {
    if (pivotBusyId) return;
    setPivotBusyId(entityId);
    const loadingId = pushNotification('Pivot: запуск проверок связанных карточек…', 'loading', 0);
    try {
      const result = await api.runPivotPlaybook(investigation.id, entityId);
      if (!result.jobs.length) {
        dismissNotification(loadingId);
        pushNotification(result.failedEntityIds.length ? 'Не удалось запустить проверки Pivot.' : 'Pivot: доступные проверки недавно выполнялись или отсутствуют.', result.failedEntityIds.length ? 'error' : 'info', 4500);
        return;
      }
      let pending = result.jobs.map((job) => job.jobId);
      let failed = result.failedEntityIds.length;
      const deadline = Date.now() + 60_000;
      while (pending.length && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const statuses = await Promise.allSettled(pending.map((jobId) => api.enrichmentStatus(jobId)));
        pending = pending.filter((_, index) => {
          const status = statuses[index];
          if (status.status === 'rejected') return true;
          if (status.value.state === 'failed') { failed += 1; return false; }
          if (status.value.state === 'completed') { failed += status.value.result?.errorCount ?? 0; return false; }
          return true;
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['graph', investigation.id] });
      onRefresh();
      dismissNotification(loadingId);
      if (pending.length) pushNotification(`Pivot: ${pending.length} проверок ещё выполняются. Обновите доску позже.`, 'info', 6000);
      else if (failed) pushNotification(`Pivot завершён: ${failed} проверок завершились ошибкой.`, 'error', 6000);
      else pushNotification(`Pivot: проверки завершены для ${result.queuedCount} карточек.`, 'success', 4500);
    } catch (err) {
      dismissNotification(loadingId);
      pushNotification(`Ошибка Pivot: ${(err as Error).message}`, 'error', 4000);
    } finally {
      setPivotBusyId(null);
    }
  }

  const centrality = useMemo(() => {
    const visibleIds = Object.keys(geometries);
    return computeDegreeCentrality(visibleIds, allEdges);
  }, [geometries, allEdges]);

  // 1-hop neighborhood set for Focus Mode (dims unrelated cards when a card is selected)
  const focusedNeighborhood = useMemo(() => {
    if (!focusMode || selectedIds.length === 0) return null;
    const set = new Set<string>(selectedIds);
    for (const e of allEdges) {
      if (selectedSet.has(e.source)) set.add(e.target);
      if (selectedSet.has(e.target)) set.add(e.source);
    }
    return set;
  }, [focusMode, selectedIds, selectedSet, allEdges]);

  const nodeMatchesKindFilter = useCallback(
    (node: { kind: EntityKind; riskScore?: number; findings?: unknown[] }) => {
      if (kindFilter === 'ALL') return true;
      if (kindFilter === 'RISK') return (node.riskScore ?? 0) > 0 || (node.findings?.length ?? 0) > 0;
      return node.kind === kindFilter;
    },
    [kindFilter],
  );

  const visibleEntityNodes = useMemo(
    () => graph.nodes.filter((n) => !hiddenIds.includes(n.id)),
    [graph.nodes, hiddenIds],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: visibleEntityNodes.length,
      DOMAIN: 0,
      IP: 0,
      USERNAME: 0,
      CRYPTO_WALLET: 0,
      EMAIL: 0,
      RISK: 0,
    };
    for (const n of visibleEntityNodes) {
      if (n.kind in counts) counts[n.kind] += 1;
      if ((n.riskScore ?? 0) > 0 || (n.findings?.length ?? 0) > 0) counts.RISK += 1;
    }
    return counts;
  }, [visibleEntityNodes]);

  const matchingEntityIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const n of visibleEntityNodes) {
      if (nodeMatchesKindFilter(n)) set.add(n.id);
    }
    return set;
  }, [visibleEntityNodes, nodeMatchesKindFilter]);

  const isCardDimmed = useCallback(
    (id: string) => {
      if (focusedNeighborhood && !focusedNeighborhood.has(id)) return true;
      if (kindFilter === 'ALL') return false;
      if (matchingEntityIdSet.has(id)) return false;
      // Keep result cards bright if their parent entity matches the active filter
      const rc = resultCards.find((r) => r.id === id);
      if (rc) return !matchingEntityIdSet.has(rc.entityId);
      // Keep auto-map cards bright if their source entity or source result matches
      const mp = allMaps.find((m) => m.id === id);
      if (mp?.sourceNodeId) {
        if (matchingEntityIdSet.has(mp.sourceNodeId)) return false;
        const srcRc = resultCards.find((r) => r.id === mp.sourceNodeId);
        if (srcRc && matchingEntityIdSet.has(srcRc.entityId)) return false;
      }
      return true;
    },
    [focusedNeighborhood, kindFilter, matchingEntityIdSet, resultCards, allMaps],
  );

  function runShortestPathBetweenSelected() {
    if (selectedIds.length !== 2) return;
    const path = findShortestPath(allEdges, selectedIds[0], selectedIds[1]);
    if (!path) {
      setHighlightedPath(null);
      showToast('Путь между выбранными карточками не найден');
      return;
    }
    setHighlightedPath(path);
    showToast(`Кратчайший путь: ${path.edgeIds.length} переходов`);
  }

  function tidyBoard() {
    pushHistory();
    const dimensions = Object.fromEntries(Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[data-board-card-id]') ?? []).map((element) => [element.dataset.boardCardId!, { w: element.offsetWidth, h: element.offsetHeight }]));
    const nextPos = computeTidyLayout({
      nodes: graph.nodes,
      edges: [...graph.edges, ...manualEdges],
      resultCards,
      allMaps,
      notes,
      hiddenIds,
      fixedPositions: Object.fromEntries([
        ...notes.filter((note) => note.kind !== 'info-fact').map((note) => [note.id, resolvedPositions[note.id] ?? { x: note.x, y: note.y }] as const),
        ...pinnedIds.filter((id) => resolvedPositions[id]).map((id) => [id, resolvedPositions[id]] as const),
      ]),
      dimensions,
    });
    const mergedPositions = { ...positions, ...nextPos };
    setPositions(mergedPositions);
    const rect = containerRef.current?.getBoundingClientRect();
    const arranged = Object.entries(nextPos).map(([id, position]) => ({ ...geometries[id], ...position, ...(dimensions[id] ?? {}) })).filter((card) => card.w && card.h);
    if (rect && arranged.length) {
      const minX = Math.min(...arranged.map((card) => card.x));
      const minY = Math.min(...arranged.map((card) => card.y));
      const maxX = Math.max(...arranged.map((card) => card.x + card.w));
      const maxY = Math.max(...arranged.map((card) => card.y + card.h));
      const nextZoom = Math.max(0.25, Math.min(1.15, rect.width / (maxX - minX + 180), rect.height / (maxY - minY + 180)));
      const nextPan = { x: rect.width / 2 - (minX + maxX) / 2 * nextZoom, y: rect.height / 2 - (minY + maxY) / 2 * nextZoom };
      setZoom(nextZoom);
      setPan(nextPan);
      void saveImmediately({ positions: mergedPositions, zoom: nextZoom, pan: nextPan });
    } else {
      void saveImmediately({ positions: mergedPositions });
    }
    const total = Object.keys(nextPos).length;
    const matches = linkSuggestions.length + potentialDuplicates.length;
    const details = matches ? ` · Возможных совпадений: ${matches}` : '';
    pushNotification(`Доска приведена в порядок: расставлено ${total} ${pluralRu(total, 'карточка', 'карточки', 'карточек')}${details}`, 'success', 4200);
  }

  function applyCascadeLayout(orientation: 'horizontal' | 'vertical' = 'vertical') {
    pushHistory();
    const rootEntityId =
      primarySelectedId && graph.nodes.some((n) => n.id === primarySelectedId)
        ? primarySelectedId
        : undefined;
    const dimensions = Object.fromEntries(
      Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[data-board-card-id]') ?? []).map((element) => [
        element.dataset.boardCardId!,
        { w: element.offsetWidth, h: element.offsetHeight },
      ]),
    );
    const nextPos = computeCascadeTreeLayout({
      nodes: graph.nodes,
      edges: [...graph.edges, ...manualEdges],
      resultCards,
      allMaps,
      notes,
      hiddenIds,
      rootId: rootEntityId,
      orientation,
      fixedPositions: Object.fromEntries([
        ...notes.filter((note) => note.kind !== 'info-fact').map((note) => [note.id, resolvedPositions[note.id] ?? { x: note.x, y: note.y }] as const),
        ...pinnedIds.filter((id) => resolvedPositions[id]).map((id) => [id, resolvedPositions[id]] as const),
      ]),
      dimensions,
    });
    const mergedPositions = { ...positions, ...nextPos };
    setPositions(mergedPositions);
    const rect = containerRef.current?.getBoundingClientRect();
    const entityIds = new Set(graph.nodes.map((n) => n.id));
    const allArranged = Object.entries(nextPos)
      .map(([id, position]) => ({ ...geometries[id], id, ...position, ...(dimensions[id] ?? {}) }))
      .filter((card) => card.w && card.h);
    // Если открыто много отчётов (> 8), фокусируем камеру на основном дереве сущностей, чтобы оно было крупным и читаемым
    const entityArranged = allArranged.filter((card) => entityIds.has(card.id));
    const focusCards = allArranged.length > 10 && entityArranged.length > 0 ? entityArranged : allArranged;
    if (rect && focusCards.length) {
      const minX = Math.min(...focusCards.map((card) => card.x));
      const minY = Math.min(...focusCards.map((card) => card.y));
      const maxX = Math.max(...focusCards.map((card) => card.x + card.w));
      const maxY = Math.max(...focusCards.map((card) => card.y + card.h));
      const nextZoom = Math.max(0.32, Math.min(1.15, rect.width / (maxX - minX + 180), rect.height / (maxY - minY + 180)));
      const nextPan = {
        x: rect.width / 2 - ((minX + maxX) / 2) * nextZoom,
        y: rect.height / 2 - ((minY + maxY) / 2) * nextZoom,
      };
      setZoom(nextZoom);
      setPan(nextPan);
      void saveImmediately({ positions: mergedPositions, zoom: nextZoom, pan: nextPan });
    } else {
      void saveImmediately({ positions: mergedPositions });
    }
    const rootNode = rootEntityId ? graph.nodes.find((n) => n.id === rootEntityId) : undefined;
    const total = Object.keys(nextPos).length;
    const suffix = rootNode ? ` · корень: ${rootNode.label}` : '';
    const modeLabel = orientation === 'vertical' ? 'Дерево сверху ↓ вниз' : 'Каскад слева → направо';
    pushNotification(
      `${modeLabel}: расставлено ${total} ${pluralRu(total, 'карточка', 'карточки', 'карточек')}${suffix}`,
      'success',
      3800,
    );
  }

  function applyLayoutMode(mode: 'tree-down' | 'cascade' | 'radial' | 'cluster' | 'tidy') {
    setActiveLayoutMode(mode);
    if (mode === 'tree-down') {
      setAppliedLayoutFlow('vertical');
      applyCascadeLayout('vertical');
      setLayoutMenuOpen(false);
      return;
    }
    if (mode === 'cascade') {
      setAppliedLayoutFlow('horizontal');
      applyCascadeLayout('horizontal');
      setLayoutMenuOpen(false);
      return;
    }
    setAppliedLayoutFlow('auto');
    if (mode === 'tidy') {
      tidyBoard();
      setLayoutMenuOpen(false);
      return;
    }
    pushHistory();
    const visibleIds = Object.keys(geometries);
    const dimensions = Object.fromEntries(Array.from(containerRef.current?.querySelectorAll<HTMLElement>('[data-board-card-id]') ?? []).map((element) => [element.dataset.boardCardId!, { w: element.offsetWidth, h: element.offsetHeight }]));
    let nextPos: Record<string, { x: number; y: number }>;
    if (mode === 'radial') {
      nextPos = computeRadialLayout(visibleIds, allEdges, primarySelectedId ?? undefined, dimensions);
      showToast('Радиальная раскладка применена');
    } else if (mode === 'cluster') {
      nextPos = computeClusterLayout(visibleIds, clusters, allEdges, dimensions);
      showToast('Раскладка по кластерам применена');
    } else {
      return;
    }
    const fixedIds = new Set([...pinnedIds, ...notes.filter((note) => note.kind !== 'info-fact').map((note) => note.id)]);
    const occupied = Object.values(geometries).filter((card) => fixedIds.has(card.id)).map((card) => ({ x: card.x, y: card.y, ...(dimensions[card.id] ?? { w: card.w, h: card.h }) }));
    const adjusted = { ...positions };
    for (const card of Object.values(geometries)) {
      if (fixedIds.has(card.id)) {
        adjusted[card.id] = { x: card.x, y: card.y };
        continue;
      }
      const desired = nextPos[card.id] ?? { x: card.x, y: card.y };
      const { w, h } = dimensions[card.id] ?? card;
      const spot = findFreeSpot(desired, w, h, occupied, 36, 8, 'vertical');
      adjusted[card.id] = spot;
      occupied.push({ ...spot, w, h });
    }
    setPositions(adjusted);
    const rect = containerRef.current?.getBoundingClientRect();
    const arranged = Object.values(geometries).map((card) => ({ ...card, ...adjusted[card.id], ...(dimensions[card.id] ?? {}) }));
    if (rect && arranged.length) {
      const minX = Math.min(...arranged.map((card) => card.x)), minY = Math.min(...arranged.map((card) => card.y));
      const maxX = Math.max(...arranged.map((card) => card.x + card.w)), maxY = Math.max(...arranged.map((card) => card.y + card.h));
      const scale = Math.max(0.25, Math.min(1.15, rect.width / (maxX - minX + 180), rect.height / (maxY - minY + 180)));
      const nextPan = { x: rect.width / 2 - (minX + maxX) / 2 * scale, y: rect.height / 2 - (minY + maxY) / 2 * scale };
      setZoom(scale);
      setPan(nextPan);
      void saveImmediately({ positions: adjusted, zoom: scale, pan: nextPan });
    } else void saveImmediately({ positions: adjusted });
    setLayoutMenuOpen(false);
  }

  function createNamedSnapshot() {
    const label = snapshotNameDraft.trim() || `Снимок #${savedSnapshots.length + 1}`;
    const snap: BoardSavedSnapshot = {
      id: `snap-${Date.now()}`,
      name: label,
      createdAt: new Date().toISOString(),
      nodeCount: Object.keys(geometries).length,
      edgeCount: graph.edges.length + manualEdges.length,
      state: currentSnapshot(),
    };
    const next = [snap, ...savedSnapshots].slice(0, 20);
    setSavedSnapshots(next);
    setSnapshotNameDraft('');
    void saveImmediately({ snapshots: next });
    showToast(`Снимок «${label}» сохранён`);
  }

  function restoreNamedSnapshot(snap: BoardSavedSnapshot) {
    pushHistory();
    applySnapshot(snap.state);
    setSnapshotsModalOpen(false);
    showToast(`Восстановлен снимок «${snap.name}»`);
  }

  function renderHandles(id: string) {
    return (
      <>
        <button onPointerDown={(e) => startHandleDrag(e, id, 'top')} title="Потяните, чтобы создать стрелку или новый блок" className="wb-anchor left-1/2 -translate-x-1/2" style={{ top: 'calc(var(--wb-anchor-off) * -1)' }} />
        <button onPointerDown={(e) => startHandleDrag(e, id, 'bottom')} title="Потяните, чтобы создать стрелку или новый блок" className="wb-anchor left-1/2 -translate-x-1/2" style={{ bottom: 'calc(var(--wb-anchor-off) * -1)' }} />
        <button onPointerDown={(e) => startHandleDrag(e, id, 'left')} title="Потяните, чтобы создать стрелку или новый блок" className="wb-anchor top-1/2 -translate-y-1/2" style={{ left: 'calc(var(--wb-anchor-off) * -1)' }} />
        <button onPointerDown={(e) => startHandleDrag(e, id, 'right')} title="Потяните, чтобы создать стрелку или новый блок" className="wb-anchor top-1/2 -translate-y-1/2" style={{ right: 'calc(var(--wb-anchor-off) * -1)' }} />
      </>
    );
  }

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return graph.nodes.filter((n) => n.label.toLowerCase().includes(q) || n.kind.toLowerCase().includes(q));
  }, [graph.nodes, searchQuery]);

  function focusCard(id: string) {
    const geom = geometries[id];
    const rect = containerRef.current?.getBoundingClientRect();
    if (!geom || !rect) return;
    const nextZoom = Math.max(zoom, 1);
    setZoom(nextZoom);
    setPan({ x: rect.width / 2 - (geom.x + geom.w / 2) * nextZoom, y: rect.height / 2 - (geom.y + geom.h / 2) * nextZoom });
    setSelectedIds([id]);
    setSearchOpen(false);
  }

  const linkSuggestions = useMemo(() => suggestBoardLinks(
    graph.nodes.filter((node) => !hiddenIds.includes(node.id)),
    [...graph.edges, ...manualEdges],
  ).filter((suggestion) => !dismissedSuggestions.includes(suggestion.key)), [graph.nodes, graph.edges, hiddenIds, manualEdges, dismissedSuggestions]);
  const potentialDuplicates = useMemo(() => findPotentialEntityDuplicates(graph.nodes.filter((node) => !hiddenIds.includes(node.id))).filter((item) => !dismissedSuggestions.includes(item.key)), [graph.nodes, hiddenIds, dismissedSuggestions]);

  function dismissSuggestion(key: string) {
    const next = [...dismissedSuggestions, key];
    setDismissedSuggestions(next);
    void saveImmediately({ dismissedLinkKeys: next });
  }

  const accentBorder = (id: string) => ACCENT_COLORS.find((c) => c.id === cardColors[id])?.border ?? '';

  // Cluster color propagation: direct members get their cluster's color, and all downstream
  // blocks branching after that cluster via outgoing edges inherit the same color (unless they
  // belong to another cluster of their own).
  const clusterColorByCard = useMemo(() => {
    const colorMap: Record<string, string> = {};
    if (clusters.length === 0) return colorMap;

    const queue: string[] = [];
    for (const cl of clusters) {
      if (!cl.color) continue;
      for (const cid of cl.cardIds) {
        if (!colorMap[cid]) {
          colorMap[cid] = cl.color;
          queue.push(cid);
        }
      }
    }

    const outgoing = new Map<string, string[]>();
    for (const edge of allEdges) {
      const bucket = outgoing.get(edge.source);
      if (bucket) bucket.push(edge.target);
      else outgoing.set(edge.source, [edge.target]);
    }

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const color = colorMap[cur];
      const nexts = outgoing.get(cur);
      if (!nexts) continue;
      for (const nxt of nexts) {
        if (!colorMap[nxt]) {
          colorMap[nxt] = color;
          queue.push(nxt);
        }
      }
    }
    return colorMap;
  }, [clusters, allEdges]);

  const clusterCardStyle = (id: string): React.CSSProperties => {
    const c = clusterColorByCard[id];
    if (!c) return {};
    return {
      backgroundColor: `color-mix(in srgb, ${c} 5%, #16161a)`,
      borderColor: 'rgba(255, 255, 255, 0.09)',
      borderLeftWidth: 3,
      borderLeftColor: c,
    };
  };

  function cycleClusterColor(clusterId: string) {
    const next = clusters.map((c) => {
      if (c.id !== clusterId) return c;
      const idx = CLUSTER_COLORS.indexOf(c.color);
      const nextColor = CLUSTER_COLORS[(idx + 1) % CLUSTER_COLORS.length];
      return { ...c, color: nextColor };
    });
    setClusters(next);
    void saveImmediately({ clusters: next });
  }

  const selectedEntityNodes = useMemo(() => graph.nodes.filter((n) => selectedSet.has(n.id)), [graph.nodes, selectedSet]);
  const isDropHover = (id: string) => dragConnect?.hoverTargetId === id;

  return (
    <div className="relative flex h-screen w-full overflow-hidden bg-[#0a0a0c] select-none">
      {/* Left Docked Full-Height Gemini AI Split Pane (Antigravity-style: zero overlap with board controls) */}
      <AiAnalystModal
        open={aiOpen}
        investigationId={investigation.id}
        investigationTitle={investigation.title}
        nodes={graph.nodes.filter((n) => !hiddenIds.includes(n.id))}
        clusters={clusters}
        selectedIds={selectedIds}
        pinnedItems={aiPinnedItems}
        liveProgress={aiLiveProgress}
        onClearLiveProgress={clearAiLiveProgress}
        onFocusCard={focusCard}
        onPinItems={pinToAiChat}
        onUnpinItem={(kind, id) =>
          setAiPinnedItems((prev) => prev.filter((p) => !(p.kind === kind && p.id === id)))
        }
        onClearPins={() => setAiPinnedItems([])}
        onAddNote={(title, body) => {
          const now = new Date();
          const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
          const existingAi = notes.find((n) => n.kind === 'ai-report' || (!n.kind && aiCreatedSet.has(n.id)));
          if (existingAi) {
            const tokenize = (s: string) => new Set((s.toLowerCase().match(/[a-zа-яёіїєґ0-9._-]{3,}/gi) ?? []));
            const newToks = tokenize(body);
            const isDup =
              newToks.size > 0 &&
              existingAi.body.split(/\n\n---\n\n/).some((sec) => {
                const secBody = sec.trim().replace(/^###[^\n]*\n+/, '');
                const secToks = tokenize(secBody || sec);
                if (secToks.size === 0) return false;
                let inter = 0;
                newToks.forEach((t) => { if (secToks.has(t)) inter++; });
                const union = new Set([...Array.from(newToks), ...Array.from(secToks)]).size;
                return union > 0 && inter / union >= 0.72;
              });
            if (isDup) {
              showToast('Эта информация уже есть в AI-журнале', 'info');
              return;
            }
            const section = `### ${stamp} · ${title}\n\n${body}`;
            const mergedBody = existingAi.body.trim() ? `${existingAi.body.trim()}\n\n---\n\n${section}` : section;
            const lineCount = Math.max(mergedBody.split(/\r?\n/).length, Math.ceil(mergedBody.length / 58));
            const nextH = Math.max(existingAi.h ?? 420, Math.min(680, Math.max(380, 140 + lineCount * 18)));
            const nextNotes = notes.map((n) =>
              n.id === existingAi.id
                ? { ...n, body: mergedBody, kind: 'ai-report' as const, w: Math.max(n.w ?? 580, 580), h: nextH, collapsed: false }
                : n,
            );
            setNotes(nextNotes);
            saveImmediately({ notes: nextNotes });
            showToast('Новая итерация добавлена в AI-журнал на доске', 'success');
            return;
          }

          const id = `note-${Date.now()}`;
          const initialBody = `### ${stamp} · ${title}\n\n${body}`;
          const lineCount = Math.max(initialBody.split(/\r?\n/).length, Math.ceil(initialBody.length / 58));
          const frameW = 580;
          const frameH = Math.min(600, Math.max(360, 130 + lineCount * 20));
          const entityGeoms = graph.nodes
            .filter((n) => !hiddenIds.includes(n.id))
            .map((n) => geometries[n.id])
            .filter((g): g is CardGeometry => Boolean(g));
          let spotX = Math.round((-pan.x + 260) / zoom);
          let spotY = Math.round((-pan.y + 140) / zoom);
          if (entityGeoms.length > 0) {
            spotX = Math.round(Math.max(...entityGeoms.map((g) => g.x + g.w)) + 120);
            spotY = Math.round(Math.min(...entityGeoms.map((g) => g.y)));
          }
          const newNote: BoardNote = {
            id,
            title: 'AI-журнал расследования',
            body: initialBody,
            x: spotX,
            y: spotY,
            w: frameW,
            h: frameH,
            kind: 'ai-report',
            color: '#6c8cd5',
          };
          const nextNotes = [...notes, newNote];
          const nextPositions = { ...positions, [id]: { x: spotX, y: spotY } };
          setNotes(nextNotes);
          setPositions(nextPositions);
          saveImmediately({ notes: nextNotes, positions: nextPositions });
          showToast('Создан AI-журнал справа от графа (дальнейшие итерации будут дописываться сюда)', 'success');
        }}
        onBoardMutated={handleAiBoardMutated}
        onLiveSync={handleAiLiveSync}
        onClose={() => setAiOpen(false)}
      />

      {/* Main Whiteboard Workspace Pane (all toolbars stay inside this pane and never overlap the chat) */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden">
      {suggestionsOpen && (
        <section role="dialog" aria-label="Возможные связи" className="absolute right-5 top-16 z-40 max-h-[65vh] w-[min(26rem,90%)] overflow-y-auto rounded-2xl border border-white/10 bg-[#1b1b20] p-4 text-sm text-zinc-200 shadow-2xl">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold text-white">Проверка совпадений ({linkSuggestions.length + potentialDuplicates.length})</h2><button type="button" aria-label="Закрыть" onClick={() => setSuggestionsOpen(false)}><X className="h-4 w-4" /></button></div>
          <p className="mb-3 text-xs text-zinc-400">Совпадение значения в результате провайдера. Проверьте контекст перед добавлением.</p>
          {linkSuggestions.length === 0 && potentialDuplicates.length === 0 && <p className="text-xs text-zinc-400">Новых совпадений нет.</p>}
          {potentialDuplicates.map((item) => <div key={item.key} className="mb-2 rounded-xl border border-amber-400/20 p-3"><p className="font-medium text-amber-200">Похожие названия организаций</p><p className="mt-1 break-words text-xs text-zinc-300">{item.firstLabel} · {item.secondLabel}</p><p className="mt-1 text-xs text-zinc-400">Проверьте, относятся ли карточки к одной организации. Автоматического объединения нет.</p><div className="mt-2 flex gap-2"><button type="button" onClick={() => {
              const first = geometries[item.firstId];
              const second = geometries[item.secondId];
              const rect = containerRef.current?.getBoundingClientRect();
              if (first && second && rect) {
                const minX = Math.min(first.x, second.x), minY = Math.min(first.y, second.y);
                const maxX = Math.max(first.x + first.w, second.x + second.w), maxY = Math.max(first.y + first.h, second.y + second.h);
                const scale = Math.max(0.25, Math.min(1, rect.width / (maxX - minX + 160), rect.height / (maxY - minY + 160)));
                setZoom(scale);
                setPan({ x: rect.width / 2 - (minX + maxX) / 2 * scale, y: rect.height / 2 - (minY + maxY) / 2 * scale });
              }
              setSelectedIds([item.firstId, item.secondId]);
              setSuggestionsOpen(false);
            }} className="rounded-lg bg-white/10 px-2 py-1 text-xs">Показать карточки</button><button type="button" onClick={() => dismissSuggestion(item.key)} className="rounded-lg bg-white/10 px-2 py-1 text-xs">Отклонить</button></div></div>)}
          {linkSuggestions.map((item) => (
            <div key={item.key} className="mb-2 rounded-xl border border-white/10 p-3">
              <p className="break-words font-medium">{graph.nodes.find((node) => node.id === item.source)?.label} → {item.value}</p>
              {item.sharedValue && <p className="mt-1 break-words [overflow-wrap:anywhere] text-xs text-amber-200">Общее значение: {item.sharedValue}. Это совпадение не подтверждает общего владельца.</p>}
              <p className="mt-1 break-words text-xs text-zinc-400">{item.provider} · {item.field} · {item.fetchedAt}</p>
              {item.supportingSource && <p className="mt-1 break-words text-xs text-zinc-400">{item.supportingSource.provider} · {item.supportingSource.field} · {item.supportingSource.fetchedAt}</p>}
              <div className="mt-2 flex gap-2"><button type="button" className="rounded-lg bg-[#6c8cd5] px-2 py-1 text-xs text-white" onClick={() => {
                const candidate = addUniqueEdge(manualEdges, item.source, item.target, 'совпадение значения');
                const next = candidate.map((edge, index) => index === candidate.length - 1 && candidate.length > manualEdges.length ? { ...edge, sourceName: `${item.provider} · ${item.field} · ${item.fetchedAt}${item.supportingSource ? `; ${item.supportingSource.provider} · ${item.supportingSource.field} · ${item.supportingSource.fetchedAt}; ${item.sharedValue}` : ''}` } : edge);
                pushHistory();
                setManualEdges(next);
                void saveImmediately({ manualEdges: next });
              }}>Добавить связь</button><button type="button" className="rounded-lg bg-white/10 px-2 py-1 text-xs" onClick={() => dismissSuggestion(item.key)}>Отклонить</button></div>
            </div>
          ))}
        </section>
      )}
      {/* Top Slim Board Header */}
      <header className="pointer-events-none absolute left-0 right-0 top-0 z-30 flex h-12 items-center justify-between px-4">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="liquid-glass flex items-center gap-0.5 rounded-full p-1">
            <button onClick={undo} disabled={past.length === 0} title="Отменить (Ctrl+Z)" className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-30">
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button onClick={redo} disabled={future.length === 0} title="Повторить (Ctrl+Shift+Z)" className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-30">
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </div>
          {(() => {
            const hiddenItems = hiddenIds
              .map((hid) => {
                const node = graph.nodes.find((n) => n.id === hid);
                if (node) return { id: hid, badge: node.kind, label: node.label };
                if (hid.startsWith('res-')) {
                  const rawId = hid.slice(4);
                  for (const n of graph.nodes) {
                    const r = (n.results ?? []).find((res) => res.id === rawId);
                    if (r) return { id: hid, badge: 'Отчёт', label: `${r.provider} · ${n.label}` };
                  }
                }
                if (hid.startsWith('map-')) {
                  return { id: hid, badge: 'Карта', label: 'Карта геолокации' };
                }
                return null;
              })
              .filter((x): x is { id: string; badge: string; label: string } => Boolean(x));

            if (hiddenItems.length === 0) return null;
            return (
              <div className="relative" onPointerDown={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => setHiddenMenuOpen((v) => !v)}
                  title="Управление скрытыми элементами доски"
                  className={`liquid-glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] transition ${
                    hiddenMenuOpen ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <span>Скрытые ({hiddenItems.length})</span>
                  <ChevronDown className={`h-3 w-3 transition-transform ${hiddenMenuOpen ? 'rotate-180' : ''}`} />
                </button>
                {hiddenMenuOpen && (
                  <div className="liquid-glass-pill animate-scale-up absolute left-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-xl border border-white/[0.1] bg-[#16161c]/98 p-2 shadow-2xl">
                    <div className="mb-1.5 flex items-center justify-between px-1.5">
                      <span className="text-[10.5px] font-semibold text-zinc-200">
                        Скрытые элементы ({hiddenItems.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          pushHistory();
                          setHiddenIds([]);
                          setHiddenMenuOpen(false);
                          scheduleSave({ hiddenIds: [] });
                          showToast('Все скрытые элементы возвращены на доску');
                        }}
                        className="text-[10.5px] font-medium text-[#98aee2] hover:text-white"
                      >
                        Вернуть все
                      </button>
                    </div>
                    <div className="wb-scroll max-h-52 space-y-1 overflow-y-auto">
                      {hiddenItems.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2 py-1.5 text-[11px]"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="mr-1.5 rounded bg-white/[0.07] px-1 py-0.5 font-mono text-[9px] text-zinc-400">
                              {item.badge}
                            </span>
                            <span className="truncate font-mono text-zinc-200">{item.label}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              pushHistory();
                              const next = hiddenIds.filter((x) => x !== item.id);
                              setHiddenIds(next);
                              if (next.length === 0) setHiddenMenuOpen(false);
                              scheduleSave({ hiddenIds: next });
                              showToast(`Возвращено: ${item.label}`);
                            }}
                            className="shrink-0 rounded-md bg-[#6c8cd5]/20 px-2 py-0.5 text-[10px] font-medium text-[#c7d6f5] transition hover:bg-[#6c8cd5]/35 hover:text-white"
                          >
                            Вернуть
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {(linkSuggestions.length > 0 || potentialDuplicates.length > 0) && (() => {
          const allSugKeys = [
            ...linkSuggestions.map((s) => s.key),
            ...potentialDuplicates.map((d) => d.key),
          ];
          const seenSet = new Set(seenSuggestionKeys);
          const unseenSug = allSugKeys.filter((k) => !seenSet.has(k)).length;
          const openSuggestions = () => {
            const next = Array.from(new Set([...seenSuggestionKeys, ...allSugKeys]));
            setSeenSuggestionKeys(next);
            try {
              window.localStorage.setItem(`osint:seen-suggestions:${investigation.id}`, JSON.stringify(next));
            } catch {
              // ignore storage errors
            }
            setSuggestionsOpen(true);
          };
          return (
            <button
              type="button"
              onClick={openSuggestions}
              title={`Найденные совпадения и дубликаты (${allSugKeys.length})`}
              className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${
                unseenSug > 0
                  ? 'border-[#6c8cd5]/40 bg-[#222a3c] text-[#c7d6f5] hover:bg-[#2a344b]'
                  : 'border-white/[0.08] bg-[#141418]/80 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
              }`}
            >
              <span>Совпадения</span>
              {unseenSug > 0 && (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#6c8cd5] px-1 font-mono text-[10px] font-bold text-white">
                  {unseenSug}
                </span>
              )}
            </button>
          );
        })()}

        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/[0.07] bg-[#141418]/80 px-4 py-1.5 backdrop-blur-xl">
          <span className="text-[11px] text-zinc-500">Доска:</span>
          {editingTitle ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void saveBoardTitle()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void saveBoardTitle();
                if (e.key === 'Escape') { setTitleDraft(investigation.title); setEditingTitle(false); }
              }}
              className="w-44 rounded bg-[#202024] px-2 py-0.5 text-xs font-semibold text-white outline-none ring-1 ring-[#6c8cd5]"
            />
          ) : (
            <button
              type="button"
              onClick={() => { setTitleDraft(investigation.title); setEditingTitle(true); }}
              title="Нажмите, чтобы переименовать доску"
              className="max-w-[240px] truncate text-xs font-semibold text-white transition hover:text-[#98aee2]"
            >
              {investigation.title}
            </button>
          )}
          <span className="h-3 w-px bg-white/10" />
          <span className="font-mono text-[10px] text-zinc-400">{graph.nodes.length} сущн.</span>
          {saveStatus === 'saving' && <span className="text-[10px] text-amber-300">· сохранение…</span>}
          {saveStatus === 'saved' && <span className="text-[10px] text-emerald-400">· сохранено</span>}
        </div>

        <div className="pointer-events-auto flex items-center gap-1">
          <button
            onClick={() => setIocModalOpen(true)}
            title="Извлечь индикаторы (IOC) из сырого текста или лога"
            className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.07] hover:text-white"
          >
            IOC парсер
          </button>
          <button onClick={exportSvg} title="Экспорт схемы в SVG" className="rounded-lg px-2 py-1.5 font-mono text-[10px] text-zinc-400 transition hover:bg-white/[0.07] hover:text-white">
            SVG
          </button>
          <button onClick={exportJson} title="Экспорт JSON" className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/[0.07] hover:text-white">
            <Download className="h-4 w-4" />
          </button>
          <button
            onClick={() => setDrawerTab((t) => (t === 'evidence' ? 'none' : 'evidence'))}
            title="Файлы и улики"
            className={`rounded-lg p-2 transition ${drawerTab === 'evidence' ? 'bg-[#5b8def]/20 text-[#98aee2]' : 'text-zinc-400 hover:bg-white/[0.07] hover:text-white'}`}
          >
            <FileUp className="h-4 w-4" />
          </button>
          <button
            onClick={() => setDrawerTab((t) => (t === 'timeline' ? 'none' : 'timeline'))}
            title="Таймлайн"
            className={`rounded-lg p-2 transition ${drawerTab === 'timeline' ? 'bg-[#5b8def]/20 text-[#98aee2]' : 'text-zinc-400 hover:bg-white/[0.07] hover:text-white'}`}
          >
            <Clock className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Multi-select floating bulk action bar */}
      {selectedIds.length > 1 && (
        <div className="absolute top-14 left-1/2 z-30 -translate-x-1/2">
          <div className="liquid-glass-pill flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-zinc-200">
            <Layers className="h-3.5 w-3.5 text-[#5b8def]" />
            <span className="font-medium">Выделено: {selectedIds.length}</span>
            <span className="mx-1 h-3.5 w-px bg-white/10" />
            {selectedEntityNodes.length > 0 && (
              <button
                onClick={() => triggerEnrich(selectedEntityNodes.map((n) => n.id))}
                className="flex items-center gap-1 rounded-full bg-[#5b8def]/25 px-2.5 py-1 text-[11px] font-medium text-[#bacaee] transition hover:bg-[#5b8def]/40 hover:text-white"
              >
                <Sparkles className="h-3 w-3" /> Проверить ({selectedEntityNodes.length})
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlignMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition ${
                  alignMenuOpen
                    ? 'bg-[#6c8cd5]/25 text-white'
                    : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span>Выровнять</span>
                <ChevronDown className={`h-3 w-3 transition-transform ${alignMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {alignMenuOpen && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="liquid-glass-pill wb-select-pop absolute left-1/2 top-9 z-50 w-56 -translate-x-1/2 rounded-xl border border-white/12 p-2 text-xs text-zinc-200 shadow-2xl"
                >
                  <div className="mb-1.5 px-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                    Выравнивание
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    <button type="button" onClick={() => applyAlignMode('left')} title="По левому краю" className="flex h-7 items-center justify-center rounded-lg bg-white/[0.04] text-zinc-300 transition hover:bg-[#6c8cd5]/25 hover:text-white">
                      <AlignStartVertical className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => applyAlignMode('center-x')} title="По центру X" className="flex h-7 items-center justify-center rounded-lg bg-white/[0.04] text-cyan-300 transition hover:bg-cyan-500/20 hover:text-white">
                      <AlignCenterVertical className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => applyAlignMode('right')} title="По правому краю" className="flex h-7 items-center justify-center rounded-lg bg-white/[0.04] text-zinc-300 transition hover:bg-[#6c8cd5]/25 hover:text-white">
                      <AlignEndVertical className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => applyAlignMode('top')} title="По верхнему краю" className="flex h-7 items-center justify-center rounded-lg bg-white/[0.04] text-zinc-300 transition hover:bg-[#6c8cd5]/25 hover:text-white">
                      <AlignStartHorizontal className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => applyAlignMode('center-y')} title="По центру Y" className="flex h-7 items-center justify-center rounded-lg bg-white/[0.04] text-cyan-300 transition hover:bg-cyan-500/20 hover:text-white">
                      <AlignCenterHorizontal className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => applyAlignMode('bottom')} title="По нижнему краю" className="flex h-7 items-center justify-center rounded-lg bg-white/[0.04] text-zinc-300 transition hover:bg-[#6c8cd5]/25 hover:text-white">
                      <AlignEndHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="my-2 h-px bg-white/[0.08]" />
                  <div className="space-y-1">
                    {selectedIds.length >= 3 && (
                      <>
                        <button
                          type="button"
                          onClick={() => applyAlignMode('distribute-x')}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-zinc-200 transition hover:bg-pink-500/15 hover:text-pink-200"
                        >
                          <AlignHorizontalSpaceAround className="h-3.5 w-3.5 text-pink-400" />
                          <span>Равномерно по горизонтали</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => applyAlignMode('distribute-y')}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-zinc-200 transition hover:bg-pink-500/15 hover:text-pink-200"
                        >
                          <AlignVerticalSpaceAround className="h-3.5 w-3.5 text-pink-400" />
                          <span>Равномерно по вертикали</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={alignSelectedGrid}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-zinc-200 transition hover:bg-white/10 hover:text-white"
                    >
                      <LayoutGrid className="h-3.5 w-3.5 text-[#98aee2]" />
                      <span>Выровнять по сетке</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1 px-1">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c.id}
                  title={c.label}
                  onClick={() => setColorForCards(selectedIds, c.id)}
                  className="h-3.5 w-3.5 rounded-full border border-white/25 transition hover:scale-125"
                  style={{ backgroundColor: c.dot }}
                />
              ))}
            </div>
            <button onClick={() => removeCards(selectedIds)} title="Скрыть / удалить (Del)" className="rounded-full p-1 text-zinc-400 transition hover:bg-red-500/20 hover:text-red-300">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Hidden file input for EXIF / PDF / Office OSINT */}
      <input
        ref={fileIntelInputRef}
        type="file"
        className="hidden"
        accept=".jpg,.jpeg,.png,.pdf,.docx,.xlsx,.pptx,image/jpeg,image/png,application/pdf"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFileIntelUpload(file, fileIntelTargetPos ?? undefined);
          e.target.value = '';
        }}
      />

      {/* Infinite Dot-Grid Canvas */}
      <div
        ref={containerRef}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
        onContextMenu={onCanvasContextMenu}
        onDoubleClick={onCanvasDoubleClick}
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
            if (!fileDragOver) setFileDragOver(true);
          }
        }}
        onDragLeave={() => setFileDragOver(false)}
        onDrop={(e) => {
          const file = e.dataTransfer?.files?.[0];
          setFileDragOver(false);
          if (file) {
            e.preventDefault();
            const world = screenToWorld(e.clientX, e.clientY);
            void handleFileIntelUpload(file, world);
          }
        }}
        className={`wb-canvas select-none relative h-full w-full overscroll-none touch-none ${fileDragOver ? 'ring-2 ring-inset ring-[#6c8cd5]' : ''} ${isMoving ? 'wb-moving' : ''} ${effectiveTool === 'connect' || connectingFrom || dragConnect || effectiveTool === 'draw'
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing'
          }`}
        style={{
          backgroundColor: '#141416',
          backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.09) 1px, transparent 1px)',
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        {/* World-space container */}
        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="pointer-events-none absolute left-0 top-0 h-0 w-0"
        >
          {/* SVG Layer: Edges + Freehand Drawings + Marquee */}
          <svg className="pointer-events-none overflow-visible" style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1 }}>
            <defs>
              <marker id="wb-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="rgba(220,224,235,0.6)" />
              </marker>
              <marker id="wb-arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#5b8def" />
              </marker>
              <marker id="wb-arrow-path" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#fbbf24" />
              </marker>
            </defs>

            {/* Freehand strokes */}
            {strokes.map((s) => (
              <path key={s.id} d={strokeToSvgPath(s.points)} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
            ))}
            {activeStroke && (
              <path d={strokeToSvgPath(activeStroke.points)} fill="none" stroke={activeStroke.color} strokeWidth={activeStroke.width} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
            )}

            {/* Связи обходят остальные карточки доски. */}
            {allEdges.map((edge) => {
              const a = geometries[edge.source];
              const b = geometries[edge.target];
              if (!a || !b) return null;
              const { x1, y1, x2, y2, axis } = bestAnchors(a, b, 3, appliedLayoutFlow);
              const smooth = smoothEdges[edge.id];
              const d = smooth?.path ?? bezierPath(x1, y1, x2, y2, axis);
              const isPathEdge = Boolean(highlightedPath?.edgeIds.includes(edge.id));
              const isHighlighted = isPathEdge || selectedSet.has(edge.source) || selectedSet.has(edge.target) || selectedEdgeId === edge.id;
              const midX = smooth?.labelX ?? (x1 + x2) / 2;
              const midY = smooth?.labelY ?? (y1 + y2) / 2;
              return (
                <g key={edge.id}>
                  {edge.sourceName && <title>{edge.sourceName}</title>}
                  {edge.manual && (
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      className="pointer-events-auto cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeId(edge.id);
                        setEditingEdgeLabel(edge.label || 'linked');
                        setSelectedIds([]);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedEdgeId(edge.id);
                        setContextMenu({
                          screenX: Math.min(e.clientX, window.innerWidth - 200),
                          screenY: Math.min(e.clientY, window.innerHeight - 120),
                          worldX: midX,
                          worldY: midY,
                          targetType: 'edge',
                          targetId: edge.id,
                        });
                      }}
                    />
                  )}
                  <path
                    d={d}
                    fill="none"
                    opacity={isCardDimmed(edge.source) && isCardDimmed(edge.target) ? 0.12 : isCardDimmed(edge.source) || isCardDimmed(edge.target) ? 0.28 : 1}
                    stroke={
                      isPathEdge
                        ? '#fbbf24'
                        : isHighlighted
                          ? '#5b8def'
                          : edge.label === 'inferred_link'
                            ? '#a78bfa'
                            : clusterColorByCard[edge.source]
                              ? `${clusterColorByCard[edge.source]}99`
                              : 'rgba(220, 224, 235, 0.34)'
                    }
                    strokeWidth={isPathEdge ? 2.6 : isHighlighted ? 2.1 : edge.label === 'inferred_link' ? 1.7 : clusterColorByCard[edge.source] ? 1.65 : 1.45}
                    strokeLinecap="round"
                    markerEnd={isPathEdge ? 'url(#wb-arrow-path)' : isHighlighted ? 'url(#wb-arrow-active)' : 'url(#wb-arrow)'}
                  />
                  {edge.label && (showAllEdgeLabels || isHighlighted || graph.edges.length + manualEdges.length <= 12) && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-(edge.label.length * 3.3 + 8)}
                        y={-10}
                        width={edge.label.length * 6.6 + 16}
                        height={18}
                        rx={6}
                        fill="#121216"
                        stroke={
                          isHighlighted
                            ? 'rgba(91,141,239,0.55)'
                            : clusterColorByCard[edge.source]
                              ? `${clusterColorByCard[edge.source]}66`
                              : 'rgba(255,255,255,0.08)'
                        }
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={2.5}
                        textAnchor="middle"
                        fill={isHighlighted ? '#bacaee' : 'rgba(180, 188, 208, 0.78)'}
                        fontSize="10"
                        fontFamily="ui-monospace, monospace"
                      >
                        {edge.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Live drag-from-handle Bezier arrow */}
            {dragConnect && geometries[dragConnect.sourceId] && (
              <path
                d={draftBezierFromHandle(
                  geometries[dragConnect.sourceId],
                  dragConnect.side,
                  dragConnect.worldX,
                  dragConnect.worldY,
                )}
                fill="none"
                stroke="#5b8def"
                strokeWidth="2.2"
                strokeDasharray="6 4"
                markerEnd="url(#wb-arrow-active)"
              />
            )}

            {/* Click-to-connect mode draft line */}
            {connectingFrom && !dragConnect && geometries[connectingFrom] && (
              <path
                d={bezierPath(
                  geometries[connectingFrom].x + geometries[connectingFrom].w,
                  geometries[connectingFrom].y + geometries[connectingFrom].h / 2,
                  mouseWorld.x,
                  mouseWorld.y,
                  'horizontal',
                )}
                fill="none"
                stroke="#5b8def"
                strokeWidth="2"
                strokeDasharray="6 4"
                markerEnd="url(#wb-arrow-active)"
              />
            )}

            {/* LMB Marquee selection box */}
            {marquee && (
              <rect
                x={marquee.x1}
                y={marquee.y1}
                width={Math.max(1, marquee.x2 - marquee.x1)}
                height={Math.max(1, marquee.y2 - marquee.y1)}
                fill="rgba(91, 141, 239, 0.14)"
                stroke="#5b8def"
                strokeWidth={1.2 / zoom}
                rx={4 / zoom}
              />
            )}
          </svg>

          {/* 0. Cluster Badges (cards themselves carry the cluster tint & downstream propagation) */}
          {clusters.map((cluster) => {
            const members = cluster.cardIds.map((cid) => geometries[cid]).filter(Boolean);
            if (members.length === 0) return null;
            // Anchor badge directly above the topmost-leftmost card of the cluster (no blurry outer box around cards)
            const anchor = members.reduce((best, cur) =>
              cur.y < best.y - 24 || (Math.abs(cur.y - best.y) <= 24 && cur.x < best.x) ? cur : best,
            );
            const x = anchor.x;
            const y = anchor.y - 28;
            return (
              <div
                key={cluster.id}
                style={{ left: x, top: y }}
                className="pointer-events-none absolute z-20"
              >
                <div
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-md border border-white/[0.11] bg-[#16161a]/95 px-2 py-0.5 text-[10.5px] font-medium text-zinc-200 shadow-[0_6px_18px_-8px_rgba(0,0,0,0.85)] whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => cycleClusterColor(cluster.id)}
                    title="Сменить цвет кластера и всех дочерних блоков"
                    className="h-2 w-2 shrink-0 rounded-[2px] transition hover:scale-125"
                    style={{ backgroundColor: cluster.color }}
                  />
                  {aiCreatedSet.has(cluster.id) && (
                    <span title="Кластер создан Gemini AI" className="inline-flex items-center">
                      <GeminiStarIcon className="h-3 w-3" />
                    </span>
                  )}
                  <span className="max-w-[240px] truncate">{cluster.name}</span>
                  {members.length > 1 && (
                    <span className="rounded bg-white/[0.06] px-1 py-0 text-[9.5px] font-mono text-zinc-400">
                      {members.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeCluster(cluster.id)}
                    title="Удалить кластер"
                    className="ml-0.5 text-zinc-500 transition hover:text-zinc-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* 1. Entity Cards */}
          {graph.nodes
            .filter((n) => !hiddenIds.includes(n.id))
            .map((node) => {
              const pos = resolvedPositions[node.id] ?? { x: 100, y: 100 };
              const selected = selectedSet.has(node.id);
              const showSingleToolbar = primarySelectedId === node.id;
              const Icon = kindIcon(node.kind);
              const isEnriching = Boolean(enrichingIds[node.id]);
              const isPathNode = Boolean(highlightedPath?.nodeIds.includes(node.id));
              const isHub = hubMode && centrality.hubs.includes(node.id);
              const deg = centrality.degrees[node.id] ?? 0;
              const crossCases = correlationsMap[node.id] ?? [];

              return (
                <div
                  key={node.id}
                  data-board-card-id={node.id}
                  onPointerDown={(e) => startCardDrag(e, node.id)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setDrawerTab('none');
                    setInspectEntityId(node.id);
                  }}
                  onContextMenu={(e) => onCardContextMenu(e, node.id)}
                  style={{ left: pos.x, top: pos.y, width: 244, ...clusterCardStyle(node.id) }}
                  className={`pointer-events-auto absolute rounded-xl px-3.5 py-2.5 cursor-move transition-opacity duration-200 ${isCardDimmed(node.id) ? 'opacity-20' : 'opacity-100'} ${accentBorder(node.id)} ${isPathNode
                      ? 'wb-card text-zinc-100 ring-2 ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.3)] z-20'
                      : isHub
                        ? 'wb-card text-zinc-100 ring-2 ring-[#6c8cd5] shadow-[0_0_20px_rgba(108,140,213,0.3)] z-20'
                        : selected
                          ? 'wb-card text-zinc-100 wb-card-selected z-20'
                          : isDropHover(node.id)
                            ? 'wb-card text-zinc-100 ring-2 ring-[#5b8def] z-20'
                            : 'wb-card text-zinc-100 z-10'
                    }`}
                >
                  {pinnedIds.includes(node.id) && <span title="Закреплено при расстановке" className="absolute -right-2 -top-2 z-20 rounded-full bg-[#6c8cd5] p-1 text-white"><Pin className="h-3 w-3" /></span>}
                  {/* Floating Liquid Glass Contextual Pill Toolbar */}
                  {showSingleToolbar && (
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="liquid-glass-pill absolute flex items-center gap-0.5 rounded-full px-2 py-1 text-zinc-200 whitespace-nowrap z-30"
                      style={{
                        top: pos.y * zoom + pan.y < 90 ? 'calc(100% + 12px)' : -52,
                        left: pos.x * zoom + pan.x < 180 ? 0 : '50%',
                        transform: pos.x * zoom + pan.x < 180 ? undefined : 'translateX(-50%)',
                      }}
                    >
                      <button
                        onClick={() => triggerEnrich([node.id])}
                        disabled={isEnriching}
                        title="Запустить все подходящие OSINT-провайдеры по карточке"
                        className="flex items-center gap-1.5 rounded-full bg-[#5c7ec9] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#6d8fd9]"
                      >
                        {isEnriching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                        <span>Проверить</span>
                      </button>
                      {(node.kind === 'EMAIL' || node.kind === 'USERNAME' || node.kind === 'DOMAIN' || node.kind === 'PHONE') && (
                        <button
                          onClick={() => triggerEnrich([node.id], ['breach-databases-all'])}
                          disabled={isEnriching}
                          title="Проверить по 6 бесплатным базам утечек (XposedOrNot, LeakCheck, Hudson Rock, COMB, EmailRep, Psbdmp)"
                          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
                        >
                          <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                          <span>Утечки</span>
                        </button>
                      )}
                      {(node.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(node.label)) && (
                        <>
                          <button
                            onClick={() => setCryptoTraceEntity(node)}
                            title="Трассировка переводов (1–3 хопа), поиск бирж/миксеров и постановка кошелька на трекинг"
                            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
                          >
                            <Radar className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Потоки</span>
                          </button>
                          <button
                            onClick={() => void quickBranchWallet(node)}
                            disabled={quickTracingId === node.id}
                            title="Быстро найти прямых контрагентов кошелька (+1 хоп) и вынести стрелками на граф"
                            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
                          >
                            {quickTracingId === node.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                            ) : (
                              <GitBranch className="h-3.5 w-3.5 text-amber-400" />
                            )}
                            <span>+1 хоп</span>
                          </button>
                        </>
                      )}
                      {(node.results?.some((r) => r.status === 'OK') ?? false) && (
                        <button
                          onClick={() => spawnFactBlocksForEntity(node.id)}
                          title="Вынести уникальные OSINT-факты (порты, стек, SSL, DNS, угрозы) отдельными INFO-блоками на граф без дублей"
                          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/15 hover:text-white"
                        >
                          <Layers className="h-3.5 w-3.5 text-sky-400" />
                          <span>Факты</span>
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setDrawerTab('none');
                          setInspectEntityId(node.id);
                        }}
                        title={
                          node.kind === 'USERNAME' || node.kind === 'SOCIAL_PROFILE'
                            ? 'Открыть ленту соцсетей и упоминаний в поиске (2×клик)'
                            : 'Открыть полное досье и данные карточки (2×клик)'
                        }
                        className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
                      >
                        <FileText className="h-3.5 w-3.5 text-zinc-400" />
                        <span>{node.kind === 'USERNAME' || node.kind === 'SOCIAL_PROFILE' ? 'Лента' : 'Инфо'}</span>
                      </button>
                      <button
                        onClick={() => pinToAiChat([{ kind: 'entity', id: node.id, label: node.label, entityKind: node.kind }])}
                        title="Прикрепить карточку в чат Gemini AI для анализа и авто-расследования"
                        className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
                      >
                        <GeminiStarIcon className="h-3.5 w-3.5" />
                        <span>В AI</span>
                      </button>
                      <span className="mx-0.5 h-3.5 w-px bg-white/10" />
                      <button
                        onClick={() => { setConnectNewFromId(node.id); setAddTargetPos(null); setAddModalOpen(true); }}
                        title="Создать связанный индикатор от этой карточки"
                        className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setConnectingFrom(node.id)} title="Протянуть связь к другой карточке" className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white">
                        <Link2 className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => copyText(node.id, node.label)} title="Скопировать значение индикатора" className="rounded-full p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white">
                        {copiedId === node.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                      <button onClick={() => removeCards([node.id])} title="Скрыть карточку с доски" className="rounded-full p-1.5 text-zinc-400 transition hover:bg-red-500/20 hover:text-red-300">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {selected && renderHandles(node.id)}

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {(() => {
                        const isCrypto = node.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(node.label);
                        const resolved = isCrypto ? resolveNodeCryptoNetworks(node.label, node.results) : null;
                        if (resolved?.primary) return <CryptoLogo network={resolved.primary.id} size={15} />;
                        const siteMeta = extractSiteMeta(node.kind, node.label);
                        if (siteMeta) {
                          return (
                            <SiteFavicon
                              hostname={siteMeta.hostname}
                              size={16}
                              fallback={<Icon className="h-3.5 w-3.5 shrink-0 text-[#98aee2]" />}
                            />
                          );
                        }
                        return <Icon className="h-3.5 w-3.5 shrink-0 text-[#98aee2]" />;
                      })()}
                      <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        {(() => {
                          if (node.kind === 'CRYPTO_WALLET') return 'WALLET';
                          const siteMeta = extractSiteMeta(node.kind, node.label);
                          return siteMeta?.brand ?? node.kind;
                        })()}
                      </span>
                      {(node.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(node.label)) && (
                        <CryptoNetworkPill value={node.label} results={node.results} />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {hubMode && deg > 0 && (
                        <span title={`Степень связности: ${deg}`} className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${isHub ? 'bg-[#6c8cd5]/30 text-[#bacaee]' : 'bg-white/10 text-zinc-400'}`}>
                          deg {deg}
                        </span>
                      )}
                      {crossCases.length > 0 && (
                        <Link
                          href={`/investigations/${crossCases[0].id}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          title={`Пересечение в других досках: ${crossCases.map((c) => c.title).join(', ')}`}
                          className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-amber-300 hover:bg-amber-500/35"
                        >
                          +{crossCases.length} кейс
                        </Link>
                      )}
                      {isEnriching && <Loader2 className="h-3 w-3 animate-spin text-[#5b8def]" />}
                      {aiCreatedSet.has(node.id) && (
                        <span
                          title="Найдено и добавлено Gemini AI"
                          className="inline-flex items-center gap-0.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-zinc-200"
                        >
                          <GeminiStarIcon className="h-2.5 w-2.5" />
                          AI
                        </span>
                      )}
                      {node.kind === 'CRYPTO_WALLET' && trackedWalletSet.has(node.label.trim().toLowerCase()) && (
                        <span
                          title="Кошелёк на мониторинге (Watchlist)"
                          className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-300"
                        >
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                          TRACK
                        </span>
                      )}
                      {cardConfidence[node.id] !== undefined && (
                        <span
                          title={`Степень уверенности: ${cardConfidence[node.id]}%`}
                          className="rounded bg-[#6c8cd5]/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#98aee2]"
                        >
                          {cardConfidence[node.id]}%
                        </span>
                      )}
                      {(node.riskScore ?? 0) > 0 && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
                          {node.riskScore?.toFixed(0)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1.5">
                    <p
                      className={`font-mono text-[13px] font-semibold leading-[1.35] text-white break-words [word-break:normal] [overflow-wrap:anywhere] ${selected ? 'line-clamp-3' : 'line-clamp-2'}`}
                      title={node.label}
                    >
                      {extractSiteMeta(node.kind, node.label)?.displayLabel ?? node.label}
                    </p>
                  </div>
                  {(() => {
                    const intel = entityIntelMap[node.id];
                    const chips = intel?.chips ?? [];
                    const sharedCount = repeatedFieldsByEntity.get(node.id)?.length ?? 0;
                    const resCount = (node.results ?? []).filter((r) => !hiddenIds.includes(`res-${r.id}`)).length;
                    if (chips.length === 0 && sharedCount === 0 && resCount === 0) return null;
                    const isExpanded = showAllReports
                      ? expandedReportNodes[node.id] !== false
                      : Boolean(expandedReportNodes[node.id]);
                    return (
                      <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-white/[0.06] pt-1.5">
                        {chips.map((chip) => (
                          <span
                            key={chip.id}
                            title={chip.title ?? chip.label}
                            className={`inline-flex max-w-[116px] items-center truncate rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-tight ${intelChipClasses(chip.tone)}`}
                          >
                            {chip.label}
                          </span>
                        ))}
                        {sharedCount > 0 && (
                          <span
                            className="inline-flex shrink-0 items-center rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9.5px] text-zinc-300"
                            title="Одинаковые поля в результатах разных провайдеров"
                          >
                            {sharedCount} общих
                          </span>
                        )}
                        {resCount > 0 && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedReportNodes((prev) => ({ ...prev, [node.id]: !isExpanded }));
                            }}
                            title={isExpanded ? 'Свернуть сводный отчёт обратно в карточку' : `Открыть сводный отчёт (${resCount} пров.)`}
                            className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-medium transition ${
                              isExpanded
                                ? 'border-[#6c8cd5]/40 bg-[#6c8cd5]/15 text-[#c7d6f5] hover:bg-[#6c8cd5]/25'
                                : 'border-white/[0.08] bg-white/[0.04] text-zinc-300 hover:bg-white/[0.1] hover:text-white'
                            }`}
                          >
                            <Database className="h-2.5 w-2.5" />
                            <span>{resCount}</span>
                            {isExpanded ? <ChevronDown className="h-2.5 w-2.5" /> : <ChevronRight className="h-2.5 w-2.5" />}
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}

          {/* 2. Unified Tabbed OSINT Report Hub Cards (extracted to unified-report-card.tsx) */}
          {resultCards.map((rc) => (
            <UnifiedReportCard
              key={rc.id}
              rc={rc}
              pos={resolvedPositions[rc.id] ?? { x: 400, y: 100 }}
              onSpawnFacts={() => spawnFactBlocksForEntity(rc.entityId)}
              selected={selectedSet.has(rc.id)}
              dimmed={isCardDimmed(rc.id)}
              pinned={pinnedIds.includes(rc.id)}
              dropHover={isDropHover(rc.id)}
              accentBorderClass={accentBorder(rc.id)}
              clusterStyle={clusterCardStyle(rc.id)}
              isCollapsed={Boolean(collapsedReportCards[rc.id])}
              activeTabId={activeReportTabs[rc.id] ?? 'summary'}
              rawJsonMap={rawJsonCards}
              repeatedFields={repeatedFieldsByEntity.get(rc.entityId) ?? []}
              renderHandles={renderHandles}
              pluralRu={pluralRu}
              onStartDrag={startCardDrag}
              onInspect={(eid) => setInspectEntityId(eid)}
              onContextMenu={onCardContextMenu}
              onToggleCollapse={() =>
                setCollapsedReportCards((p) => ({ ...p, [rc.id]: !Boolean(p[rc.id]) }))
              }
              onFoldToEntity={() =>
                setExpandedReportNodes((prev) => ({ ...prev, [rc.entityId]: false }))
              }
              onRemoveIds={removeCards}
              onSelectTab={(tabId) => setActiveReportTabs((p) => ({ ...p, [rc.id]: tabId }))}
              onSetRawJson={(resId, raw) => setRawJsonCards((p) => ({ ...p, [resId]: raw }))}
              onCopy={(text, label) => {
                void navigator.clipboard?.writeText(text);
                showToast(`Скопировано: ${label}`);
              }}
            />
          ))}

          {/* 3. Dark Geo Map Cards (2D / 3D toggle) */}
          {allMaps.map((m) => {
            const pos = resolvedPositions[m.id] ?? { x: 760, y: 180 };
            const selected = selectedSet.has(m.id);
            const isManualMap = maps.some((mm) => mm.id === m.id);
            return (
              <div
                key={m.id}
                data-board-card-id={m.id}
                onPointerDown={(e) => startCardDrag(e, m.id)}
                onDoubleClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => onCardContextMenu(e, m.id)}
                style={{ left: pos.x, top: pos.y, width: 300, ...clusterCardStyle(m.id) }}
                className={`pointer-events-auto absolute rounded-xl wb-card transition-opacity duration-200 ${isCardDimmed(m.id) ? 'opacity-15' : 'opacity-100'} ${accentBorder(m.id)} ${selected ? 'wb-card-selected z-20' : isDropHover(m.id) ? 'ring-2 ring-[#5b8def] z-20' : 'z-10'
                  }`}
              >
                {pinnedIds.includes(m.id) && <span title="Закреплено при расстановке" className="absolute -right-2 -top-2 z-20 rounded-full bg-[#6c8cd5] p-1 text-white"><Pin className="h-3 w-3" /></span>}
                {selected && renderHandles(m.id)}
                <GeoMapCard
                  map={m}
                  onCopyCoords={(text) => {
                    void navigator.clipboard?.writeText(text);
                    showToast(`Координаты скопированы: ${text}`);
                  }}
                  onUpdateLabel={
                    isManualMap
                      ? (nextLabel) => {
                        const nextMaps = maps.map((mm) => (mm.id === m.id ? { ...mm, label: nextLabel } : mm));
                        setMaps(nextMaps);
                        void saveImmediately({ maps: nextMaps });
                      }
                      : undefined
                  }
                  onRemove={() => removeCards([m.id])}
                />
              </div>
            );
          })}

          {/* 4. Editable Note Cards, Living AI Journal & Personal Analyst Workspace */}
          {notes
            .filter((note) => !hiddenIds.includes(note.id))
            .map((note) => {
            const pos = resolvedPositions[note.id] ?? { x: note.x, y: note.y };
            const selected = selectedSet.has(note.id);
            const isInfoFact = note.kind === 'info-fact';
            const isAnalystPad = note.kind === 'analyst-pad';
            const isTextBlock = note.kind === 'text-block';
            const isAiReport =
              !isInfoFact &&
              !isAnalystPad &&
              !isTextBlock &&
              (note.kind === 'ai-report' || (!note.kind && aiCreatedSet.has(note.id)));
            const isWorkspace = isAiReport || isAnalystPad || isTextBlock;

            if (isInfoFact) {
              const factItems = note.factItems ?? [];
              const accentHex = note.color || '#38bdf8';
              const isCollapsedFact = Boolean(note.collapsed);
              const isStackCard = note.id.endsWith('-stack') || note.category === 'INFO · Стек';
              const sourceNodeForFact =
                isStackCard && note.sourceEntityId ? graph.nodes.find((n) => n.id === note.sourceEntityId) : undefined;
              const resolvedTechStack: TechStackItem[] =
                Array.isArray(note.techStack) && note.techStack.length > 0
                  ? (note.techStack as TechStackItem[])
                  : sourceNodeForFact
                    ? extractTechStackFromResults(sourceNodeForFact.results ?? [])
                    : [];
              const displayFactItems =
                resolvedTechStack.length > 0
                  ? factItems.filter((it) => it.label !== 'Технологии')
                  : factItems;
              const factCardW = resolvedTechStack.length > 0 ? Math.max(note.w ?? 282, 312) : (note.w ?? 256);
              return (
                <div
                  key={note.id}
                  data-board-card-id={note.id}
                  onPointerDown={(e) => startCardDrag(e, note.id)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (note.sourceEntityId) {
                      setDrawerTab('none');
                      setInspectEntityId(note.sourceEntityId);
                    }
                  }}
                  onContextMenu={(e) => onCardContextMenu(e, note.id)}
                  style={{
                    left: pos.x,
                    top: pos.y,
                    width: factCardW,
                    borderTopColor: accentHex,
                    borderTopWidth: 2,
                    ...clusterCardStyle(note.id),
                  }}
                  className={`pointer-events-auto absolute flex flex-col rounded-xl wb-card transition-opacity duration-200 ${
                    isCardDimmed(note.id) ? 'opacity-15' : 'opacity-100'
                  } ${accentBorder(note.id)} ${
                    selected ? 'wb-card-selected z-20' : isDropHover(note.id) ? 'ring-2 ring-[#5b8def] z-20' : 'z-10'
                  }`}
                >
                  {selected && renderHandles(note.id)}
                  <div className="flex cursor-move items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="inline-flex shrink-0 items-center rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider"
                        style={{ backgroundColor: `${accentHex}22`, color: accentHex }}
                      >
                        {note.category || 'INFO'}
                      </span>
                      <span className="truncate text-[11px] font-semibold text-zinc-100">{note.title}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5" onPointerDown={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => copyText(note.body, note.id)}
                        title="Копировать факты"
                        aria-label="Копировать факты"
                        className="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = notes.map((n) => (n.id === note.id ? { ...n, collapsed: !isCollapsedFact } : n));
                          setNotes(next);
                          scheduleSave({ notes: next });
                        }}
                        title={isCollapsedFact ? 'Развернуть' : 'Свернуть'}
                        aria-label={isCollapsedFact ? 'Развернуть инфо-блок' : 'Свернуть инфо-блок'}
                        className="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                      >
                        {isCollapsedFact ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => hideCardsOnBoard([note.id])}
                        title="Убрать с доски"
                        aria-label="Убрать инфо-блок с доски"
                        className="rounded p-1 text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  {!isCollapsedFact && (
                    <div
                      className={`wb-scroll space-y-2 overflow-y-auto px-3 py-2.5 text-[11px] ${
                        resolvedTechStack.length > 0 ? 'max-h-[340px]' : 'max-h-[270px]'
                      }`}
                    >
                      {resolvedTechStack.length > 0 && (
                        <div className="border-b border-white/[0.06] pb-2.5" onPointerDown={(e) => e.stopPropagation()}>
                          <TechStackGrid items={resolvedTechStack} compact maxItems={18} />
                        </div>
                      )}
                      {displayFactItems.length > 0 ? (
                        displayFactItems.map((it, i) => {
                          const toneCls =
                            it.tone === 'rose'
                              ? 'text-rose-300'
                              : it.tone === 'amber'
                                ? 'text-amber-200'
                                : it.tone === 'emerald'
                                  ? 'text-emerald-300'
                                  : it.tone === 'blue'
                                    ? 'text-sky-300'
                                    : it.tone === 'violet'
                                      ? 'text-violet-300'
                                      : 'text-zinc-200';
                          const safeItemHref = it.href ? safeAppOrHttpUrl(it.href) : null;
                          if (safeItemHref) {
                            const isLocalApp = /^viber:\/\//i.test(safeItemHref);
                            const badgeCls =
                              it.tone === 'emerald'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : it.tone === 'blue'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : it.tone === 'amber'
                                    ? 'bg-amber-500/20 text-amber-300'
                                    : it.tone === 'violet'
                                      ? 'bg-violet-500/20 text-violet-300'
                                      : 'bg-white/[0.07] text-zinc-400';
                            return (
                              <div
                                key={`${it.label}-${i}`}
                                onPointerDown={(e) => e.stopPropagation()}
                                className="group/link flex items-center justify-between gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2 py-1.5 transition hover:border-[#6c8cd5]/50 hover:bg-white/[0.06]"
                              >
                                <a
                                  href={safeItemHref}
                                  target={isLocalApp ? undefined : '_blank'}
                                  rel={isLocalApp ? undefined : 'noopener noreferrer'}
                                  title={isLocalApp ? 'Локальная ссылка — открывается в установленном приложении на устройстве' : undefined}
                                  className="flex min-w-0 flex-1 items-center gap-2"
                                >
                                  {it.hostname && <SiteFavicon hostname={it.hostname} size={15} />}
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate text-[11px] font-medium text-zinc-100 group-hover/link:text-white">
                                        {it.label}
                                      </span>
                                      {it.badge && (
                                        <span className={`shrink-0 rounded px-1 py-0.5 text-[8.5px] font-semibold uppercase ${badgeCls}`}>
                                          {it.badge}
                                        </span>
                                      )}
                                    </div>
                                    <div className={`truncate font-mono text-[10px] ${toneCls}`}>{it.value}</div>
                                  </div>
                                </a>
                                <div className="flex shrink-0 items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      copyText(safeItemHref, `${it.label} ссылка`);
                                    }}
                                    title="Скопировать ссылку"
                                    aria-label={`Скопировать ссылку ${it.label}`}
                                    className="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-zinc-100"
                                  >
                                    <Copy className="h-3 w-3" />
                                  </button>
                                  <a
                                    href={safeItemHref}
                                    target={isLocalApp ? undefined : '_blank'}
                                    rel={isLocalApp ? undefined : 'noopener noreferrer'}
                                    title={isLocalApp ? 'Открыть в приложении (если установлено)' : 'Открыть ссылку'}
                                    aria-label={`Открыть ${it.label}`}
                                    className="rounded p-1 text-zinc-500 transition hover:bg-white/10 hover:text-zinc-100"
                                  >
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <div key={`${it.label}-${i}`} className="leading-snug">
                              <div className="text-[9.5px] uppercase tracking-wider text-zinc-500">{it.label}</div>
                              <div className={`mt-0.5 break-words font-mono text-[10.5px] ${toneCls}`}>{it.value}</div>
                            </div>
                          );
                        })
                      ) : resolvedTechStack.length === 0 ? (
                        <p className="whitespace-pre-wrap break-words font-mono text-[10.5px] text-zinc-300">{note.body}</p>
                      ) : null}
                    </div>
                  )}
                </div>
              );
            }
            const frameW = note.w ?? (isAnalystPad ? 520 : isTextBlock ? 460 : isAiReport ? 580 : 256);
            const frameH = note.h ?? (isTextBlock ? 320 : isWorkspace ? 420 : 168);
            const isCollapsed = Boolean(note.collapsed);
            const isEditing = !isWorkspace || editingNoteIds.includes(note.id);
            const safeSourceUrl = note.sourceUrl ? safeHttpUrl(note.sourceUrl) : null;
            const sourceHost = safeSourceUrl ? extractSiteMeta('URL', safeSourceUrl)?.hostname ?? '' : '';

            const toggleTaskLine = (lineIdx: number) => {
              const lines = note.body.split(/\r?\n/);
              if (lineIdx < 0 || lineIdx >= lines.length) return;
              lines[lineIdx] = lines[lineIdx].replace(
                /^(\s*[-•*]\s+\[)([ xX])(\]\s+)/,
                (_, p1, mark, p3) => `${p1}${mark.toLowerCase() === 'x' ? ' ' : 'x'}${p3}`,
              );
              const updatedBody = lines.join('\n');
              const next = notes.map((n) => (n.id === note.id ? { ...n, body: updatedBody } : n));
              setNotes(next);
              scheduleSave({ notes: next });
            };

            const appendTimestampedEntry = () => {
              const now = new Date();
              const stamp = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
              const prefix = note.body.trim() ? `${note.body.trimEnd()}\n\n---\n\n` : '';
              const nextBody = `${prefix}### ${stamp} · Новая запись\n- [ ] `;
              const next = notes.map((n) => (n.id === note.id ? { ...n, body: nextBody, collapsed: false } : n));
              setNotes(next);
              if (!editingNoteIds.includes(note.id)) setEditingNoteIds((prev) => [...prev, note.id]);
              scheduleSave({ notes: next });
            };

            const startResize = (e: React.PointerEvent) => {
              e.stopPropagation();
              e.preventDefault();
              pushHistory();
              const startX = e.clientX;
              const startY = e.clientY;
              const initW = frameW;
              const initH = frameH;
              const minW = isWorkspace ? 340 : 220;
              const minH = isWorkspace ? 200 : 120;
              let latestW = initW;
              let latestH = initH;

              const onMove = (ev: PointerEvent) => {
                latestW = Math.round(Math.max(minW, Math.min(1200, initW + (ev.clientX - startX) / zoom)));
                latestH = Math.round(Math.max(minH, Math.min(1000, initH + (ev.clientY - startY) / zoom)));
                setNotes((prev) =>
                  prev.map((n) => (n.id === note.id ? { ...n, w: latestW, h: latestH, collapsed: false } : n)),
                );
              };
              const cleanupListeners = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
                if (activeResizeCleanupRef.current === cleanupListeners) {
                  activeResizeCleanupRef.current = null;
                }
              };
              const onUp = () => {
                cleanupListeners();
                setNotes((prev) => {
                  const updated = prev.map((n) =>
                    n.id === note.id ? { ...n, w: latestW, h: latestH, collapsed: false } : n,
                  );
                  scheduleSave({ notes: updated });
                  return updated;
                });
              };
              activeResizeCleanupRef.current?.();
              activeResizeCleanupRef.current = cleanupListeners;
              window.addEventListener('pointermove', onMove);
              window.addEventListener('pointerup', onUp);
              window.addEventListener('pointercancel', onUp);
            };

            return (
              <div
                key={note.id}
                data-board-card-id={note.id}
                onPointerDown={(e) => startCardDrag(e, note.id)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (isWorkspace && !isCollapsed && !editingNoteIds.includes(note.id)) {
                    setEditingNoteIds((prev) => [...prev, note.id]);
                  }
                }}
                onContextMenu={(e) => onCardContextMenu(e, note.id)}
                style={{
                  left: pos.x,
                  top: pos.y,
                  width: frameW,
                  height: isCollapsed ? undefined : frameH,
                  ...clusterCardStyle(note.id),
                }}
                className={`pointer-events-auto absolute flex flex-col transition-opacity duration-200 ${
                  isAnalystPad
                    ? 'rounded-xl border border-white/[0.12] bg-[#18181b] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.75)]'
                    : isTextBlock
                      ? 'rounded-xl border border-white/[0.12] bg-[#18181b] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.75)]'
                      : isAiReport
                        ? 'rounded-xl border border-white/[0.12] bg-[#18181b] shadow-[0_16px_40px_-16px_rgba(0,0,0,0.75)]'
                        : 'rounded-xl wb-card'
                } ${isCardDimmed(note.id) ? 'opacity-15' : 'opacity-100'} ${accentBorder(note.id)} ${
                  selected
                    ? 'wb-card-selected z-20'
                    : isDropHover(note.id)
                      ? 'ring-2 ring-[#5b8def] z-20'
                      : connectingFrom && connectingFrom !== note.id
                        ? 'z-10 cursor-crosshair hover:ring-2 hover:ring-[#5b8def]'
                        : 'z-10'
                }`}
              >
                {pinnedIds.includes(note.id) && (
                  <span title="Закреплено при расстановке" className="absolute -right-2 -top-2 z-20 rounded-full bg-[#6c8cd5] p-1 text-white">
                    <Pin className="h-3 w-3" />
                  </span>
                )}
                {selected && renderHandles(note.id)}

                {/* Header */}
                <div
                  className={`flex shrink-0 cursor-move items-center justify-between gap-2 border-b px-3.5 py-2 ${
                    isWorkspace ? 'border-white/[0.08] bg-white/[0.025]' : 'border-white/[0.07]'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    {isAnalystPad ? (
                      <span
                        title="Личное пространство аналитика (ИИ сюда не пишет)"
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-300"
                      >
                        <BookOpen className="h-2.5 w-2.5" />
                        Мои заметки
                      </span>
                    ) : isTextBlock ? (
                      <span
                        title="Текстовый инфо-блок"
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-300"
                      >
                        {aiCreatedSet.has(note.id) && <GeminiStarIcon className="h-2.5 w-2.5" />}
                        {note.category || 'Инфо-блок'}
                      </span>
                    ) : (isAiReport || aiCreatedSet.has(note.id)) && (
                      <span
                        title={note.kind === 'note' ? 'Заметка создана ИИ' : 'AI-журнал расследования'}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#6c8cd5]/25 bg-[#6c8cd5]/10 px-2 py-0.5 text-[10px] font-medium text-[#c5d6ff]"
                      >
                        <GeminiStarIcon className="h-3 w-3" />
                        {note.kind === 'note' ? 'AI-заметка' : 'AI-журнал'}
                      </span>
                    )}
                    {isWorkspace && !isEditing ? (
                      <span
                        title="Перетаскивайте за шапку или нажмите «Ред.» для переименования"
                        className="truncate text-[13px] font-semibold text-white select-none"
                      >
                        {note.title}
                      </span>
                    ) : (
                      <input
                        value={note.title}
                        aria-label="Название заметки"
                        onPointerDown={(e) => {
                          if (!connectingFrom && effectiveTool !== 'connect') e.stopPropagation();
                        }}
                        onChange={(e) => {
                          const next = notes.map((n) => (n.id === note.id ? { ...n, title: e.target.value } : n));
                          setNotes(next);
                          scheduleSave({ notes: next });
                        }}
                        className={`w-full min-w-0 bg-transparent outline-none ${
                          isWorkspace ? 'text-[13px] font-semibold text-white' : 'text-xs font-semibold text-zinc-200'
                        }`}
                      />
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
                    {isAnalystPad && (
                      <button
                        type="button"
                        title="Добавить новую запись с текущим временем"
                        onClick={appendTimestampedEntry}
                        className="rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:bg-white/[0.09] hover:text-white"
                      >
                        + Запись
                      </button>
                    )}
                    {isWorkspace && (
                      <>
                        <button
                          type="button"
                          title={isEditing ? 'Режим чтения' : 'Редактировать текст'}
                          onClick={() =>
                            setEditingNoteIds((prev) =>
                              prev.includes(note.id) ? prev.filter((id) => id !== note.id) : [...prev, note.id],
                            )
                          }
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium transition ${
                            isEditing
                              ? 'bg-[#6c8cd5]/20 text-[#c5d6ff]'
                              : 'text-zinc-400 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          {isEditing ? 'Чтение' : 'Ред.'}
                        </button>
                        <button
                          type="button"
                          title="Скопировать текст"
                          onClick={() => {
                            void navigator.clipboard.writeText(`# ${note.title}\n\n${note.body}`);
                            showToast('Скопировано в буфер', 'success');
                          }}
                          className="rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          title={isCollapsed ? 'Развернуть' : 'Свернуть'}
                          onClick={() => {
                            const next = notes.map((n) =>
                              n.id === note.id ? { ...n, collapsed: !isCollapsed } : n,
                            );
                            setNotes(next);
                            scheduleSave({ notes: next });
                          }}
                          className="rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                        >
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isCollapsed ? '' : 'rotate-180'}`} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      title={isAnalystPad ? 'Скрыть заметки (текст сохранится)' : 'Удалить заметку'}
                      onClick={() => {
                        if (isAnalystPad) {
                          const nextHidden = Array.from(new Set([...hiddenIds, note.id]));
                          setHiddenIds(nextHidden);
                          setSelectedIds((prev) => prev.filter((sid) => sid !== note.id));
                          void saveImmediately({ notes, hiddenIds: nextHidden });
                          showToast('«Мои заметки» скрыты — весь текст сохранён', 'info');
                        } else {
                          removeCards([note.id]);
                        }
                      }}
                      className="rounded-md p-1 text-zinc-500 transition hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Optional Source URL Bar for Text Info Blocks */}
                {!isCollapsed && isTextBlock && (safeSourceUrl || isEditing) && (
                  <div
                    onPointerDown={(e) => {
                      if (!connectingFrom && effectiveTool !== 'connect') e.stopPropagation();
                    }}
                    className="flex shrink-0 items-center gap-2 border-b border-white/[0.06] bg-white/[0.02] px-3.5 py-1.5 text-[11px]"
                  >
                    {sourceHost && <SiteFavicon hostname={sourceHost} size={14} />}
                    {isEditing ? (
                      <input
                        type="url"
                        value={note.sourceUrl ?? ''}
                        aria-label="Ссылка на источник"
                        placeholder="Ссылка на источник"
                        autoComplete="url"
                        onChange={(e) => {
                          const next = notes.map((n) => (n.id === note.id ? { ...n, sourceUrl: e.target.value } : n));
                          setNotes(next);
                          scheduleSave({ notes: next });
                        }}
                        className="w-full min-w-0 bg-transparent font-mono text-[10.5px] text-sky-200 outline-none placeholder:text-zinc-600"
                      />
                    ) : safeSourceUrl ? (
                      <a
                        href={safeSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 flex-1 items-center gap-1.5 truncate font-mono text-[10.5px] text-sky-300 hover:text-white hover:underline"
                      >
                        <span className="truncate">{sourceHost || safeSourceUrl}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      </a>
                    ) : null}
                  </div>
                )}

                {/* Body */}
                {!isCollapsed && (
                  <div
                    onPointerDown={(e) => {
                      if (connectingFrom || effectiveTool === 'connect') return;
                      if (isEditing) {
                        e.stopPropagation();
                        return;
                      }
                      const target = e.target as HTMLElement | null;
                      if (target?.closest('a, button, input, code, pre')) {
                        e.stopPropagation();
                      }
                    }}
                    onWheel={(e) => e.stopPropagation()}
                    className={`wb-scroll relative min-h-0 flex-1 overflow-y-auto px-4 py-3 ${!isEditing ? 'cursor-move' : ''}`}
                  >
                    {isEditing ? (
                      <textarea
                        value={note.body}
                        autoFocus={isWorkspace}
                        aria-label={`Текст: ${note.title || 'заметка'}`}
                        placeholder={
                          isAnalystPad
                            ? 'Ваши гипотезы, выводы, чек-лист (- [ ] задача) и ссылки…'
                            : 'Введите заметку расследования…'
                        }
                        onChange={(e) => {
                          const next = notes.map((n) => (n.id === note.id ? { ...n, body: e.target.value } : n));
                          setNotes(next);
                          scheduleSave({ notes: next });
                        }}
                        className="h-full w-full resize-none bg-transparent text-xs leading-relaxed text-zinc-200 outline-none placeholder:text-zinc-600 select-text"
                      />
                    ) : note.body.trim() ? (
                      renderAiReportMarkdown(note.body, toggleTaskLine)
                    ) : (
                      <button
                        type="button"
                        onPointerDown={(event) => event.stopPropagation()}
                        onClick={() => setEditingNoteIds((previous) => previous.includes(note.id) ? previous : [...previous, note.id])}
                        className="rounded-md text-left text-xs text-zinc-500 transition-colors hover:text-zinc-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6c8cd5]"
                      >
                        Добавить текст
                      </button>
                    )}
                  </div>
                )}

                {/* Bottom-right Drag-to-Resize Handle */}
                {!isCollapsed && (
                  <div
                    onPointerDown={startResize}
                    title="Потяните, чтобы изменить размер области"
                    className="group absolute bottom-0 right-0 z-20 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1"
                  >
                    <svg viewBox="0 0 10 10" className={`h-2.5 w-2.5 text-zinc-600 transition ${isAnalystPad ? 'group-hover:text-emerald-300' : 'group-hover:text-[#8cb0f8]'}`} fill="none" stroke="currentColor" strokeWidth="1.4">
                      <path d="M9 1L1 9M9 5L5 9" strokeLinecap="round" />
                    </svg>
                  </div>
                )}
              </div>
            );
          })}

          {/* Figma-style Smart Alignment & Equal-Spacing Snap Guides Overlay (renders crisp above cards) */}
          {activeSnapGuides && (
            <svg
              className="pointer-events-none overflow-visible"
              style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, zIndex: 45 }}
            >
              {activeSnapGuides.guides.map((g, idx) => {
                const isCenter = g.kind === 'center';
                const strokeColor = isCenter ? '#22d3ee' : '#ec4899';
                const sw = 1.5 / zoom;
                const dash = `${5.5 / zoom} ${4 / zoom}`;
                const fontSize = 9.5 / zoom;
                if (g.axis === 'y') {
                  const labelX = g.start + 16 / zoom;
                  const labelY = g.coord - 6 / zoom;
                  return (
                    <g key={`align-y-${idx}`}>
                      <line
                        x1={g.start}
                        y1={g.coord}
                        x2={g.end}
                        y2={g.coord}
                        stroke={strokeColor}
                        strokeWidth={sw}
                        strokeDasharray={dash}
                      />
                      {g.label && (
                        <text
                          x={labelX}
                          y={labelY}
                          fill="#22d3ee"
                          fontSize={fontSize}
                          fontWeight={700}
                          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          letterSpacing={0.6 / zoom}
                          stroke="#141416"
                          strokeWidth={3 / zoom}
                          paintOrder="stroke"
                        >
                          {g.label}
                        </text>
                      )}
                    </g>
                  );
                }
                const labelX = g.coord + 6 / zoom;
                const labelY = g.start + 14 / zoom;
                return (
                  <g key={`align-x-${idx}`}>
                    <line
                      x1={g.coord}
                      y1={g.start}
                      x2={g.coord}
                      y2={g.end}
                      stroke={strokeColor}
                      strokeWidth={sw}
                      strokeDasharray={dash}
                    />
                    {g.label && (
                      <text
                        x={labelX}
                        y={labelY}
                        fill="#22d3ee"
                        fontSize={fontSize}
                        fontWeight={700}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        letterSpacing={0.6 / zoom}
                        stroke="#141416"
                        strokeWidth={3 / zoom}
                        paintOrder="stroke"
                      >
                        {g.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {activeSnapGuides.spacingGuides.map((seg, idx) => {
                const sw = 1.5 / zoom;
                const tick = 5.5 / zoom;
                const fontSize = 10.5 / zoom;
                const label = String(seg.distance);
                const pillW = Math.max(28, label.length * 7 + 14) / zoom;
                const pillH = 19 / zoom;
                const pillR = 4.5 / zoom;
                if (seg.axis === 'x') {
                  const midX = (seg.from + seg.to) / 2;
                  return (
                    <g key={`space-x-${idx}`}>
                      <line x1={seg.from} y1={seg.cross} x2={seg.to} y2={seg.cross} stroke="#ec4899" strokeWidth={sw} />
                      <line x1={seg.from} y1={seg.cross - tick} x2={seg.from} y2={seg.cross + tick} stroke="#ec4899" strokeWidth={sw} />
                      <line x1={seg.to} y1={seg.cross - tick} x2={seg.to} y2={seg.cross + tick} stroke="#ec4899" strokeWidth={sw} />
                      <rect
                        x={midX - pillW / 2}
                        y={seg.cross - pillH / 2}
                        width={pillW}
                        height={pillH}
                        rx={pillR}
                        fill="#ec4899"
                      />
                      <text
                        x={midX}
                        y={seg.cross + fontSize * 0.34}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize={fontSize}
                        fontWeight={700}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {label}
                      </text>
                    </g>
                  );
                }
                const midY = (seg.from + seg.to) / 2;
                return (
                  <g key={`space-y-${idx}`}>
                    <line x1={seg.cross} y1={seg.from} x2={seg.cross} y2={seg.to} stroke="#ec4899" strokeWidth={sw} />
                    <line x1={seg.cross - tick} y1={seg.from} x2={seg.cross + tick} y2={seg.from} stroke="#ec4899" strokeWidth={sw} />
                    <line x1={seg.cross - tick} y1={seg.to} x2={seg.cross + tick} y2={seg.to} stroke="#ec4899" strokeWidth={sw} />
                    <rect
                      x={seg.cross - pillW / 2}
                      y={midY - pillH / 2}
                      width={pillW}
                      height={pillH}
                      rx={pillR}
                      fill="#ec4899"
                    />
                    <text
                      x={seg.cross}
                      y={midY + fontSize * 0.34}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={fontSize}
                      fontWeight={700}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Empty canvas prompt */}
        {graph.nodes.length === 0 && notes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto liquid-glass max-w-sm rounded-2xl p-6 text-center"
            >
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#5b8def]/15 text-[#98aee2]">
                <Sparkles className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-white">Пустая OSINT-доска</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                Двойной клик или ПКМ по доске — добавить индикатор или заметку. Потяните синюю точку на карточке — сразу создастся связанный блок.
              </p>
              <button
                type="button"
                onClick={() => {
                  addEntityMut.reset();
                  setConnectNewFromId(null);
                  setAddTargetPos(null);
                  setAddModalOpen(true);
                }}
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#5b8def] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#5b8def]/25 transition hover:bg-[#6d9af5]"
              >
                <Plus className="h-4 w-4" /> Добавить индикатор
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Drop-Spawn Menu (appears when dragging a handle arrow onto empty canvas!) */}
      {dropSpawnMenu && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ left: dropSpawnMenu.screenX, top: dropSpawnMenu.screenY }}
          className="liquid-glass-pill wb-radial-in fixed z-50 w-52 rounded-xl p-1.5 text-xs text-zinc-200"
        >
          <p className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            Создать связанный блок
          </p>
          <button
            onClick={() => {
              setConnectNewFromId(dropSpawnMenu.sourceId);
              setAddTargetPos({ x: dropSpawnMenu.worldX, y: dropSpawnMenu.worldY });
              setDropSpawnMenu(null);
              setAddModalOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 transition hover:bg-[#5b8def]/20 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5 text-[#5b8def]" /> Новый индикатор
          </button>
          <button
            onClick={() => {
              addNoteCard(dropSpawnMenu.sourceId, { x: dropSpawnMenu.worldX, y: dropSpawnMenu.worldY });
              setDropSpawnMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 transition hover:bg-white/10"
          >
            <StickyNote className="h-3.5 w-3.5 text-zinc-400" /> Новая заметка
          </button>
          <button
            onClick={() => {
              addMapCard(dropSpawnMenu.sourceId, { x: dropSpawnMenu.worldX, y: dropSpawnMenu.worldY });
              setDropSpawnMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 transition hover:bg-white/10"
          >
            <MapPin className="h-3.5 w-3.5 text-zinc-400" /> Новая карта
          </button>
        </div>
      )}

      {/* RMB Liquid Glass Context Menu — dynamically positioned from actual DOM size */}
      {contextMenu && (
        <div
          ref={(el) => {
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const pad = 8;
            const clampedLeft = Math.max(pad, Math.min(contextMenu.screenX, window.innerWidth - rect.width - pad));
            const clampedTop = Math.max(pad, Math.min(contextMenu.screenY, window.innerHeight - rect.height - pad));
            el.style.left = `${clampedLeft}px`;
            el.style.top = `${clampedTop}px`;
          }}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            left: Math.max(8, Math.min(contextMenu.screenX, window.innerWidth - 336)),
            top: Math.max(8, Math.min(contextMenu.screenY, window.innerHeight - 280)),
            maxHeight: `min(580px, calc(100vh - 16px))`,
          }}
          className={`liquid-glass-pill wb-select-pop wb-scroll fixed z-50 ${
            contextMenu.targetType === 'card' ? 'w-[300px]' : 'min-w-[240px]'
          } max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-xl p-1.5 text-xs text-zinc-200`}
        >
          {contextMenu.targetType === 'canvas' && (
            <>
              <button
                onClick={() => { setConnectNewFromId(null); setAddTargetPos({ x: contextMenu.worldX, y: contextMenu.worldY }); setAddModalOpen(true); setContextMenu(null); }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <span className="flex items-center gap-2"><Plus className="h-3.5 w-3.5 text-[#5b8def]" /> Добавить индикатор</span>
                <span className="text-[10px] text-zinc-500">2×ЛКМ</span>
              </button>
              <button
                onClick={() => { addNoteCard(undefined, { x: contextMenu.worldX, y: contextMenu.worldY }); setContextMenu(null); }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <span className="flex items-center gap-2"><StickyNote className="h-3.5 w-3.5 text-zinc-400" /> Новая заметка</span>
                <span className="text-[10px] text-zinc-500">N</span>
              </button>
              <button
                onClick={() => { addMapCard(undefined, { x: contextMenu.worldX, y: contextMenu.worldY }); setContextMenu(null); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <MapPin className="h-3.5 w-3.5 text-zinc-400" /> Добавить карту
              </button>
              <button
                onClick={() => { setIocModalOpen(true); setContextMenu(null); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <Database className="h-3.5 w-3.5 text-zinc-400" /> Извлечь IOC из текста…
              </button>
              <button
                onClick={() => { setFileIntelTargetPos({ x: contextMenu.worldX, y: contextMenu.worldY }); setContextMenu(null); fileIntelInputRef.current?.click(); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <FileText className="h-3.5 w-3.5 text-zinc-400" /> Метаданные файла (EXIF/PDF)…
              </button>
              <button
                onClick={() => { void pasteFromClipboard({ x: contextMenu.worldX, y: contextMenu.worldY }); setContextMenu(null); }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <span className="flex items-center gap-2"><ClipboardPaste className="h-3.5 w-3.5 text-zinc-400" /> Вставить из буфера</span>
                <span className="text-[10px] text-zinc-500">Ctrl+V</span>
              </button>
              <div className="my-1 h-px bg-white/10" />
              <button
                onClick={() => { setSelectedIds(Object.keys(geometries)); setContextMenu(null); }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <span className="flex items-center gap-2"><Layers className="h-3.5 w-3.5 text-zinc-400" /> Выделить всё</span>
                <span className="text-[10px] text-zinc-500">Ctrl+A</span>
              </button>
              <button
                onClick={() => { tidyBoard(); setContextMenu(null); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-zinc-400" /> Авто-выравнивание
              </button>
              <button
                onClick={() => { fitToView(false); setContextMenu(null); }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 transition hover:bg-white/10"
              >
                <span className="flex items-center gap-2"><Maximize2 className="h-3.5 w-3.5 text-zinc-400" /> Поместить в экран</span>
                <span className="text-[10px] text-zinc-500">F</span>
              </button>
            </>
          )}

          {contextMenu.targetType === 'card' && contextMenu.targetId && (() => {
            const targetNode = graph.nodes.find((n) => n.id === contextMenu.targetId);
            const targetIds = selectedIds.length > 0 ? selectedIds : [contextMenu.targetId!];
            const compatibleProviders = targetNode
              ? providers.filter((p) => p.supports.includes(targetNode.kind))
              : [];
            const cryptoResolved = targetNode && (targetNode.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(targetNode.label))
              ? resolveNodeCryptoNetworks(targetNode.label, targetNode.results)
              : null;
            const cryptoNet = cryptoResolved?.primary ?? null;
            const cryptoExplorers: Array<{ label: string; url: string }> = [];
            if (targetNode && cryptoResolved?.active.length) {
              const addr = targetNode.label.trim();
              const seenLabels = new Set<string>();
              const addExp = (label: string, url: string) => {
                if (!seenLabels.has(label)) {
                  seenLabels.add(label);
                  cryptoExplorers.push({ label, url });
                }
              };
              for (const net of cryptoResolved.active) {
                if (net.explorerLabel && net.explorerUrl) {
                  addExp(net.explorerLabel, net.explorerUrl(addr));
                }
              }
              if (/^0x[a-fA-F0-9]{40}$/.test(addr)) {
                addExp('BscScan', `https://bscscan.com/address/${encodeURIComponent(addr)}`);
                addExp('Etherscan', `https://etherscan.io/address/${encodeURIComponent(addr)}`);
                addExp('DeBank', `https://debank.com/profile/${encodeURIComponent(addr)}`);
                addExp('Arkham', `https://platform.arkhamintelligence.com/explorer/address/${encodeURIComponent(addr)}`);
              }
            }
            return (
              <div className="w-full">
                {targetNode && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('none');
                      setInspectEntityId(targetNode.id);
                      setContextMenu(null);
                    }}
                    className="mb-1 flex w-full items-center gap-2 rounded-lg border border-[#6c8cd5]/25 bg-[#6c8cd5]/10 px-2.5 py-2 text-left text-xs font-medium text-[#c5d6ff] transition hover:border-[#6c8cd5]/45 hover:bg-[#6c8cd5]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6c8cd5]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#98aee2]" />
                    Просмотр полной информации
                  </button>
                )}
                <button type="button" onClick={() => {
                  const id = contextMenu.targetId!;
                  const next = pinnedIds.includes(id) ? pinnedIds.filter((entry) => entry !== id) : [...pinnedIds, id];
                  pushHistory();
                  setPinnedIds(next);
                  void saveImmediately({ pinnedIds: next, positions: { ...positions, [id]: resolvedPositions[id] } });
                  setContextMenu(null);
                  showToast(next.includes(id) ? 'Карточка закреплена' : 'Карточка откреплена');
                }} className="mb-1 flex w-full rounded-lg px-2.5 py-2 text-left text-xs text-zinc-200 hover:bg-white/10">
                  {pinnedIds.includes(contextMenu.targetId!) ? 'Открепить карточку' : 'Закрепить карточку при расстановке'}
                </button>
                {targetNode && (
                  <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.025] px-2.5 py-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {cryptoNet && <CryptoLogo network={cryptoNet.id} size={14} />}
                      <span className="truncate font-mono text-[10.5px] font-semibold text-zinc-200">
                        {cryptoNet ? `${cryptoNet.name} (${cryptoNet.symbol})` : targetNode.kind}
                      </span>
                    </div>
                    {(() => {
                      const cnt = compatibleProviders.filter((p) => p.enabled).length;
                      return (
                        <span className="shrink-0 font-mono text-[9.5px] text-zinc-500">
                          {cnt} {pluralRu(cnt, 'провайдер', 'провайдера', 'провайдеров')}
                        </span>
                      );
                    })()}
                  </div>
                )}

                {selectedEntityNodes.length > 0 && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      title="Запустить все активные OSINT-провайдеры по выбранной карточке"
                      onClick={() => { void triggerEnrich(selectedEntityNodes.map((n) => n.id)); setContextMenu(null); }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#5c7ec9] px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-[#6d8fd9]"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Проверить {selectedEntityNodes.length > 1 ? `(${selectedEntityNodes.length})` : ''}
                    </button>
                    {targetNode && (
                      <button
                        type="button"
                        onClick={() => { setPlaybookEntity(targetNode); setContextMenu(null); }}
                        title="Запустить многошаговый OSINT-плейбук по карточке"
                        className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
                      >
                        <GitBranch className="h-3.5 w-3.5 text-zinc-400" /> Плейбук
                      </button>
                    )}
                  </div>
                )}

                {targetNode && (targetNode.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(targetNode.label)) && (
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      title="Открыть трассировку переводов (1–3 хопа), поиск бирж/миксеров и трекинг"
                      onClick={() => { setCryptoTraceEntity(targetNode); setContextMenu(null); }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
                    >
                      <Radar className="h-3.5 w-3.5 text-emerald-400" /> Трек и потоки
                    </button>
                    <button
                      type="button"
                      onClick={() => { void quickBranchWallet(targetNode); setContextMenu(null); }}
                      title="Быстро развернуть прямых контрагентов (+1 хоп) прямо на граф"
                      className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
                    >
                      <GitBranch className="h-3.5 w-3.5 text-amber-400" /> +1 хоп
                    </button>
                  </div>
                )}

                {/* 1-click Breach Databases Aggregator for Email / Username / Domain / Phone */}
                {targetNode && (targetNode.kind === 'EMAIL' || targetNode.kind === 'USERNAME' || targetNode.kind === 'DOMAIN' || targetNode.kind === 'PHONE') && (
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => { void triggerEnrich([targetNode.id], ['breach-databases-all']); setContextMenu(null); }}
                      title="Проверить сразу по 6 бесплатным базам утечек (XposedOrNot, LeakCheck, Hudson Rock, COMB, EmailRep, Psbdmp)"
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.035] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-400" /> Проверить утечки (6 баз)
                    </button>
                  </div>
                )}

                {targetNode && compatibleProviders.length > 0 && (() => {
                  const groupDefs: Array<{ id: string; label: string; match: (cat: string, name: string) => boolean }> = [
                    { id: 'passive', label: 'Пассивный рекон и архивы', match: (c, n) => /passive|archive|history|wayback|crtsh|subdomain|ct/i.test(`${c} ${n}`) },
                    { id: 'infra', label: 'Инфраструктура и DNS', match: (c, n) => /infra|dns|network|geo|bgp|rdap|whois|ssl|shodan|port/i.test(`${c} ${n}`) },
                    { id: 'web', label: 'Веб и технологии', match: (c, n) => /web|http|tech|favicon|screenshot|urlscan/i.test(`${c} ${n}`) },
                    { id: 'crypto', label: 'Крипто и блокчейн', match: (c, n) => /crypto|blockchain|ens|wallet|chain/i.test(`${c} ${n}`) },
                    { id: 'threat', label: 'Угрозы и санкции', match: (c, n) => /threat|malware|reputation|sanction|kev|nvd|abuse|vt|otx/i.test(`${c} ${n}`) },
                    { id: 'other', label: 'Профили и прочее', match: () => true },
                  ];
                  const buckets = new Map<string, { label: string; items: typeof compatibleProviders }>();
                  for (const p of compatibleProviders) {
                    const def = groupDefs.find((g) => g.match(p.displayName || '', p.name || '')) ?? groupDefs[groupDefs.length - 1];
                    const b = buckets.get(def.id) ?? { label: def.label, items: [] };
                    b.items.push(p);
                    buckets.set(def.id, b);
                  }
                  const orderedBuckets = groupDefs.map((g) => buckets.get(g.id)).filter((b): b is { label: string; items: typeof compatibleProviders } => Boolean(b && b.items.length > 0));

                  const enabledTotal = compatibleProviders.filter((p) => p.enabled).length;
                  return (
                    <div className="mt-1.5 rounded-lg border border-white/[0.06] bg-[#141418]/90 p-1">
                      <button
                        type="button"
                        onClick={() => setProvidersMenuOpen((v) => !v)}
                        aria-expanded={providersMenuOpen}
                        title="Выбрать конкретный OSINT-провайдер для точечного запуска"
                        className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
                      >
                        <span>Выбрать провайдер ({enabledTotal} актив.)</span>
                        <ChevronDown className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${providersMenuOpen ? 'rotate-180' : ''}`} />
                      </button>
                      <div className={`wb-collapse ${providersMenuOpen ? 'is-open' : ''}`} aria-hidden={!providersMenuOpen}>
                        <div className="wb-scroll mt-1 max-h-48 space-y-1.5 overflow-y-auto border-t border-white/[0.06] pt-1">
                          {orderedBuckets.map((bucket) => {
                            const enabledNames = bucket.items.filter((p) => p.enabled).map((p) => p.name);
                            return (
                              <div key={bucket.label} className="space-y-0.5">
                                <div className="flex items-center justify-between gap-2 px-2 pt-1">
                                  <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                                    {bucket.label}
                                  </span>
                                  {enabledNames.length > 1 && (
                                    <button
                                      type="button"
                                      title={`Запустить сразу ${enabledNames.length} провайдеров из блока «${bucket.label}»`}
                                      onClick={() => {
                                        void triggerEnrich([targetNode.id], enabledNames);
                                        setContextMenu(null);
                                      }}
                                      className="rounded px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-[#98aee2] transition hover:bg-[#6c8cd5]/20 hover:text-white"
                                    >
                                      Весь блок ({enabledNames.length})
                                    </button>
                                  )}
                                </div>
                                {bucket.items.map((p) => (
                                  <button
                                    key={p.name}
                                    type="button"
                                    disabled={!p.enabled}
                                    title={p.description || (p.enabled ? `Запустить ${p.displayName}` : `${p.displayName} — требуется API-ключ в Настройках`)}
                                    onClick={() => {
                                      void triggerEnrich([targetNode.id], [p.name]);
                                      setContextMenu(null);
                                    }}
                                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] text-zinc-200 transition hover:bg-[#27272c] disabled:opacity-40"
                                  >
                                    <span className="truncate">{p.displayName}</span>
                                    <span className={`shrink-0 font-mono text-[9px] ${p.enabled ? 'text-emerald-400' : 'text-zinc-500'}`}>
                                      {p.enabled ? 'RUN' : 'KEY'}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {cryptoExplorers.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1 px-0.5">
                    {cryptoExplorers.map((exp) => {
                      const safeHref = safeHttpUrl(exp.url);
                      if (!safeHref) return null;
                      return (
                        <a
                          key={exp.label}
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setContextMenu(null)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[10.5px] text-zinc-300 transition hover:border-[#6c8cd5]/50 hover:text-white"
                        >
                          <ExternalLink className="h-3 w-3 text-[#98aee2]" />
                          {exp.label}
                        </a>
                      );
                    })}
                  </div>
                )}

                <div className="mt-1 space-y-0.5">
                  {targetNode && (
                    <button
                      type="button"
                      onClick={() => {
                        const nodesToPin = selectedEntityNodes.length > 0 ? selectedEntityNodes : [targetNode];
                        pinToAiChat(
                          nodesToPin.map((n) => ({
                            kind: 'entity',
                            id: n.id,
                            label: n.label,
                            entityKind: n.kind,
                          })),
                        );
                        setContextMenu(null);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[#bacaee] transition hover:bg-[#6c8cd5]/20 hover:text-white"
                    >
                      <Bot className="h-3.5 w-3.5 text-[#98aee2]" /> Закрепить в AI-чате {selectedEntityNodes.length > 1 ? `(${selectedEntityNodes.length})` : ''}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { addNoteCard(contextMenu.targetId); setContextMenu(null); }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition hover:bg-[#27272c]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-zinc-400" /> Комментарий на холсте
                  </button>
                  <button
                    type="button"
                    onClick={() => { setConnectNewFromId(contextMenu.targetId!); setAddTargetPos(null); setAddModalOpen(true); setContextMenu(null); }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition hover:bg-[#27272c]"
                  >
                    <Plus className="h-3.5 w-3.5 text-zinc-400" /> Создать связанный блок
                  </button>
                  <button
                    type="button"
                    onClick={() => { setConnectingFrom(contextMenu.targetId!); setContextMenu(null); }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition hover:bg-[#27272c]"
                  >
                    <Link2 className="h-3.5 w-3.5 text-zinc-400" /> Связать с карточкой…
                  </button>
                </div>

                <div className="my-1.5 h-px bg-white/[0.08]" />

                {/* Степень уверенности */}
                <button
                  type="button"
                  onClick={() => setCtxConfidenceOpen((v) => !v)}
                  aria-expanded={ctxConfidenceOpen}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[#27272c]"
                >
                  <span className="flex items-center gap-2.5">
                    <Signal className="h-3.5 w-3.5 text-zinc-400" /> Степень уверенности
                  </span>
                  <ChevronDown className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${ctxConfidenceOpen ? 'rotate-180' : ''}`} />
                </button>
                <div className={`wb-collapse ${ctxConfidenceOpen ? 'is-open' : ''}`} aria-hidden={!ctxConfidenceOpen}>
                  <div className="space-y-0.5 rounded-lg bg-[#141416] p-1">
                    {CONFIDENCE_LEVELS.map((lvl) => (
                      <button
                        key={lvl.value}
                        type="button"
                        onClick={() => { setConfidenceForCards(targetIds, lvl.value); setContextMenu(null); }}
                        className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] transition hover:bg-[#27272c] ${lvl.color}`}
                      >
                        <span>{lvl.label}</span>
                        {cardConfidence[contextMenu.targetId!] === lvl.value && <Check className="h-3 w-3" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Сделать кластер */}
                <button
                  type="button"
                  title="Объединить выбранные карточки в визуальный цветной кластер"
                  onClick={() => setCtxClusterOpen((v) => !v)}
                  aria-expanded={ctxClusterOpen}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[#27272c]"
                >
                  <span className="flex items-center gap-2.5">
                    <Boxes className="h-3.5 w-3.5 text-zinc-400" /> Сделать кластер
                  </span>
                  <ChevronDown className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${ctxClusterOpen ? 'rotate-180' : ''}`} />
                </button>
                <div className={`wb-collapse ${ctxClusterOpen ? 'is-open' : ''}`} aria-hidden={!ctxClusterOpen}>
                  <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-[#141416] p-2.5">
                    <input
                      value={clusterNameDraft}
                      onChange={(e) => setClusterNameDraft(e.target.value)}
                      placeholder="Кластер 1"
                      className="w-full rounded-lg border border-[#6c8cd5]/60 bg-[#1c1c20] px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <div className="flex items-center justify-between gap-1">
                      {CLUSTER_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setClusterColorDraft(c)}
                          className={`h-5 w-5 rounded-full transition ${clusterColorDraft === c ? 'ring-2 ring-white ring-offset-1 ring-offset-[#141416] scale-110' : 'opacity-85 hover:opacity-100'}`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        createCluster(targetIds, clusterNameDraft, clusterColorDraft);
                        setContextMenu(null);
                      }}
                      className="w-full rounded-lg bg-[#6c8cd5] py-1.5 text-xs font-semibold text-white transition hover:bg-[#7d9ce0]"
                    >
                      Создать кластер
                    </button>
                  </div>
                </div>

                {/* OSINT-запросы (Query Builder) */}
                {targetNode && (
                  <>
                    <div className="my-1.5 h-px bg-white/[0.08]" />
                    <button
                      type="button"
                      title="Готовые Google Dorks и быстрые поисковые ссылки по этому индикатору"
                      onClick={() => setCtxQueriesOpen((v) => !v)}
                      aria-expanded={ctxQueriesOpen}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[#27272c]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Search className="h-3.5 w-3.5 text-zinc-400" /> OSINT-запросы
                      </span>
                      <ChevronDown className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${ctxQueriesOpen ? 'rotate-180' : ''}`} />
                    </button>
                    <div className={`wb-collapse ${ctxQueriesOpen ? 'is-open' : ''}`} aria-hidden={!ctxQueriesOpen}>
                      <div className="wb-scroll max-h-44 overflow-y-auto space-y-0.5 rounded-lg bg-[#141416] p-1">
                        {buildOsintQueries(targetNode.kind, targetNode.label).map((q) => {
                          const safeHref = safeHttpUrl(q.url);
                          if (!safeHref) return null;
                          return (
                            <a
                              key={q.label}
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setContextMenu(null)}
                              className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[11px] text-zinc-300 transition hover:bg-[#27272c] hover:text-white"
                            >
                              <span className="truncate">{q.label}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-zinc-500" />
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                <div className="my-1.5 h-px bg-white/[0.08]" />

                <div className="flex items-center justify-between gap-1 px-1">
                  {targetNode && (
                    <Link
                      href={`/entities/${targetNode.id}?investigation=${encodeURIComponent(investigation.id)}`}
                      onClick={() => setContextMenu(null)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] text-zinc-300 transition hover:bg-[#27272c] hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Досье
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => { removeCards(targetIds); setContextMenu(null); }}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] text-rose-300 transition hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Удалить
                  </button>
                </div>
              </div>
            );
          })()}

          {contextMenu.targetType === 'edge' && contextMenu.targetId && (
            <button
              onClick={() => { removeManualEdge(contextMenu.targetId!); setContextMenu(null); }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-red-300 transition hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" /> Удалить связь
            </button>
          )}
        </div>
      )}

      {/* Right Floating Liquid Glass Mini-Toolbar — balanced comfortable sizing, clean dividers, unclipped popovers */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-none absolute bottom-4 right-3.5 top-16 z-30 flex flex-col items-end justify-between gap-2"
      >
        <div className="pointer-events-auto flex flex-col items-center gap-1.5">
          <div className="liquid-glass-pill flex flex-col items-center gap-0.5 rounded-2xl p-1.5">
            {/* Group 1: View & Navigation */}
            <button onClick={() => fitToView(false)} title="Поместить всё в экран (F)" aria-label="Поместить всё в экран" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
              <Maximize2 className="h-4 w-4" />
            </button>
            <button onClick={() => setSearchOpen((v) => !v)} title="Поиск по доске (Ctrl+K)" aria-label="Поиск по доске" className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${searchOpen ? 'bg-[#5b8def]/25 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
              <Search className="h-4 w-4" />
            </button>
            <button onClick={() => setDrawerTab((t) => (t === 'timeline' ? 'none' : 'timeline'))} title="История / Таймлайн" aria-label="История и таймлайн" className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${drawerTab === 'timeline' ? 'bg-[#5b8def]/25 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
              <Clock className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setShowAllEdgeLabels((value) => !value)} aria-pressed={showAllEdgeLabels} aria-label="Показать все подписи связей" title={showAllEdgeLabels ? 'Скрыть подписи несвязанных линий' : 'Показать все подписи связей'} className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${showAllEdgeLabels ? 'bg-[#5b8def]/25 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
              <Link2 className="h-4 w-4" />
            </button>

            <div className="my-1 h-px w-6 bg-white/12" role="separator" />

            {/* Group 2: Analysis & Intelligence */}
            <button onClick={() => setHubMode((v) => !v)} title="Аналитика: подсветка хабов (центральность)" aria-label="Подсветка хабов" className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${hubMode ? 'bg-[#5b8def]/25 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
              <Network className="h-4 w-4" />
            </button>
            <button onClick={() => setFocusMode((v) => !v)} title="Режим фокуса (приглушать несвязанные карточки при выборе)" aria-label="Режим фокуса" className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${focusMode ? 'bg-[#5b8def]/25 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
              <Focus className="h-4 w-4" />
            </button>
            <button onClick={() => setBriefingOpen(true)} title="Сводка расследования и следующие шаги" aria-label="Сводка расследования" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
              <ClipboardList className="h-4 w-4" />
            </button>
            <button
              onClick={() => void runCorrelateHidden()}
              disabled={correlatingHidden}
              title="Найти скрытые связи (трекеры, Favicon, SSL, ASN, PGP, NS)"
              aria-label="Найти скрытые связи"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-violet-300 transition hover:bg-violet-500/20 hover:text-white disabled:opacity-50"
            >
              {correlatingHidden ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radar className="h-4 w-4" />}
            </button>

            <div className="my-1 h-px w-6 bg-white/12" role="separator" />

            {/* Group 3: Board Layout, Views & Export */}
            <button
              type="button"
              onClick={() => {
                setSnapEnabled((prev) => {
                  const next = !prev;
                  if (!next) setActiveSnapGuides(null);
                  showToast(next ? 'Магнитное выравнивание включено (удерживайте Alt для отключения)' : 'Магнитное выравнивание выключено');
                  return next;
                });
              }}
              title={snapEnabled ? 'Магнитное выравнивание: ВКЛ (Alt — временно отключить)' : 'Магнитное выравнивание: ВЫКЛ'}
              aria-label="Переключить магнитное выравнивание"
              aria-pressed={snapEnabled}
              className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
                snapEnabled
                  ? 'bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 hover:text-white'
                  : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-200'
              }`}
            >
              <Magnet className="h-4 w-4" />
            </button>
            <button onClick={() => applyLayoutMode(activeLayoutMode)} title="Привести в порядок (текущий режим раскладки)" aria-label="Выровнять доску" className="flex h-8 w-8 items-center justify-center rounded-xl text-[#98aee2] transition hover:bg-[#5b8def]/20 hover:text-white">
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              onClick={() => setCleanupModalOpen(true)}
              title="Умная очистка доски (предпросмотр дубликатов, ошибок и лишних элементов)"
              aria-label="Умная очистка мусора"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-emerald-300"
            >
              <Eraser className="h-4 w-4" />
            </button>
            <div className="relative">
              <button onClick={() => setLayoutMenuOpen((v) => !v)} title="Режимы раскладки графа" aria-label="Режимы раскладки графа" className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${layoutMenuOpen ? 'bg-[#5b8def]/25 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
                <Compass className="h-4 w-4" />
              </button>
            {layoutMenuOpen && (
              <div className="liquid-glass-pill absolute bottom-0 right-12 z-50 w-[272px] rounded-2xl border border-white/12 p-2 text-xs text-zinc-200 shadow-2xl">
                <div className="px-2 pb-1.5 pt-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  Режим расстановки
                </div>
                <div className="space-y-1">
                  <button
                    onClick={() => applyLayoutMode('tree-down')}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      activeLayoutMode === 'tree-down'
                        ? 'border border-[#6c8cd5]/45 bg-[#6c8cd5]/15 text-white'
                        : 'border border-transparent hover:bg-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <svg viewBox="0 0 28 24" className="h-6 w-7 shrink-0 text-[#7ea1ee]" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="10.5" y="1.5" width="7" height="5" rx="1.3" fill="currentColor" fillOpacity="0.25" />
                      <rect x="2" y="10" width="6.5" height="4.8" rx="1.2" />
                      <rect x="10.75" y="10" width="6.5" height="4.8" rx="1.2" />
                      <rect x="19.5" y="10" width="6.5" height="4.8" rx="1.2" />
                      <rect x="2" y="18" width="6.5" height="4.5" rx="1.2" />
                      <rect x="10.75" y="18" width="6.5" height="4.5" rx="1.2" />
                      <path d="M14 6.5V8.2M5.25 8.2H22.75M5.25 8.2V10M14 8.2V10M22.75 8.2V10M5.25 14.8V18M14 14.8V18" strokeLinecap="round" />
                    </svg>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-medium text-white">Дерево сверху ↓ вниз</span>
                        {activeLayoutMode === 'tree-down' && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#7ea1ee]" />
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-400">Главный блок сверху, ветки рядами</div>
                    </div>
                  </button>

                  <button
                    onClick={() => applyLayoutMode('cascade')}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      activeLayoutMode === 'cascade'
                        ? 'border border-[#6c8cd5]/45 bg-[#6c8cd5]/15 text-white'
                        : 'border border-transparent hover:bg-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <svg viewBox="0 0 28 24" className="h-6 w-7 shrink-0 text-[#7ea1ee]" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="1.5" y="9" width="6" height="6" rx="1.5" fill="currentColor" fillOpacity="0.25" />
                      <rect x="11.5" y="2.5" width="5.5" height="5" rx="1.2" />
                      <rect x="11.5" y="9.5" width="5.5" height="5" rx="1.2" />
                      <rect x="11.5" y="16.5" width="5.5" height="5" rx="1.2" />
                      <rect x="21" y="2.5" width="5.5" height="5" rx="1.2" />
                      <rect x="21" y="10" width="5.5" height="5" rx="1.2" />
                      <path d="M7.5 12H9.5M9.5 5H11.5M9.5 12H11.5M9.5 19H11.5M9.5 5V19M17 5H21M17 12H21" strokeLinecap="round" />
                    </svg>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-medium">Каскад слева → направо</span>
                        {activeLayoutMode === 'cascade' && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#7ea1ee]" />
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-400">Главный блок слева, ветки столбцами</div>
                    </div>
                  </button>

                  <button
                    onClick={() => applyLayoutMode('tidy')}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      activeLayoutMode === 'tidy'
                        ? 'border border-[#6c8cd5]/45 bg-[#6c8cd5]/15 text-white'
                        : 'border border-transparent hover:bg-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <svg viewBox="0 0 28 24" className="h-6 w-7 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="2" y="3" width="6.5" height="5.5" rx="1.2" />
                      <rect x="11" y="3" width="6.5" height="5.5" rx="1.2" />
                      <rect x="20" y="3" width="6" height="5.5" rx="1.2" />
                      <rect x="2" y="13.5" width="10.5" height="7" rx="1.2" strokeDasharray="2 1.5" />
                      <rect x="15" y="13.5" width="11" height="7" rx="1.2" strokeDasharray="2 1.5" />
                    </svg>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-medium">Компактная сетка</span>
                        {activeLayoutMode === 'tidy' && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#7ea1ee]" />
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-400">Уровни плотно, отчёты снизу</div>
                    </div>
                  </button>

                  <button
                    onClick={() => applyLayoutMode('radial')}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      activeLayoutMode === 'radial'
                        ? 'border border-[#6c8cd5]/45 bg-[#6c8cd5]/15 text-white'
                        : 'border border-transparent hover:bg-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <svg viewBox="0 0 28 24" className="h-6 w-7 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <circle cx="14" cy="12" r="3" fill="currentColor" fillOpacity="0.25" />
                      <circle cx="14" cy="3.5" r="2" />
                      <circle cx="22.5" cy="12" r="2" />
                      <circle cx="14" cy="20.5" r="2" />
                      <circle cx="5.5" cy="12" r="2" />
                      <path d="M14 5.5V9M17 12H20.5M14 15V18.5M7.5 12H11" strokeLinecap="round" />
                    </svg>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-medium">Радиальная</span>
                        {activeLayoutMode === 'radial' && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#7ea1ee]" />
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-400">Кольцами вокруг главного узла</div>
                    </div>
                  </button>

                  <button
                    onClick={() => applyLayoutMode('cluster')}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      activeLayoutMode === 'cluster'
                        ? 'border border-[#6c8cd5]/45 bg-[#6c8cd5]/15 text-white'
                        : 'border border-transparent hover:bg-white/[0.07] text-zinc-200'
                    }`}
                  >
                    <svg viewBox="0 0 28 24" className="h-6 w-7 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <rect x="2" y="2.5" width="10.5" height="19" rx="2" strokeDasharray="2 1.5" />
                      <rect x="4.5" y="5.5" width="5.5" height="4.5" rx="1" />
                      <rect x="4.5" y="13" width="5.5" height="4.5" rx="1" />
                      <rect x="15.5" y="2.5" width="10.5" height="19" rx="2" strokeDasharray="2 1.5" />
                      <rect x="18" y="5.5" width="5.5" height="4.5" rx="1" />
                      <rect x="18" y="13" width="5.5" height="4.5" rx="1" />
                    </svg>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-medium">По группам</span>
                        {activeLayoutMode === 'cluster' && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#7ea1ee]" />
                        )}
                      </div>
                      <div className="text-[10px] text-zinc-400">Кластеры и связные части отдельно</div>
                    </div>
                  </button>
                </div>
                <div className="mt-2 border-t border-white/10 px-2 pt-1.5 text-[10px] text-zinc-500">
                  {primarySelectedId && graph.nodes.some((n) => n.id === primarySelectedId)
                    ? `Корень: ${graph.nodes.find((n) => n.id === primarySelectedId)?.label ?? ''}`
                    : 'Выделите блок, чтобы сделать его главным'}
                </div>
              </div>
            )}
          </div>
            <button onClick={openGlobalMap} title={`Общая гео-карта расследования (${allMaps.length})`} aria-label="Общая гео-карта расследования" className="relative flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
              <MapIcon className="h-4 w-4" />
              {unseenMapCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#6c8cd5] px-1 font-mono text-[9px] font-bold text-white">
                  {unseenMapCount}
                </span>
              )}
            </button>
            <button onClick={() => setSnapshotsModalOpen((v) => !v)} title="Снимки / Версии доски" aria-label="Снимки и версии доски" className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${snapshotsModalOpen ? 'bg-[#5b8def]/25 text-white' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
              <History className="h-4 w-4" />
            </button>
            <button onClick={() => setView3DOpen(true)} title="3D Граф связей" aria-label="3D Граф связей" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
              <Box className="h-4 w-4" />
            </button>
            <button onClick={() => setExportModalOpen(true)} title="Экспорт отчёта (Markdown / PDF / STIX 2.1)" aria-label="Экспорт отчёта" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
              <FileDown className="h-4 w-4" />
            </button>
          </div>
          {livePeers > 1 && (
            <div title="Активных вкладок / участников на доске" className="liquid-glass-pill flex items-center justify-center gap-1 rounded-full px-2 py-1 font-mono text-[10px] text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {livePeers}
            </div>
          )}

          {/* Shortest path pill when 2 cards selected or path active */}
          {(selectedIds.length === 2 || highlightedPath) && (
            <div className="liquid-glass-pill flex flex-col items-center gap-0.5 rounded-2xl p-1.5">
              {selectedIds.length === 2 && (
                <button onClick={runShortestPathBetweenSelected} title="Найти кратчайший путь между 2 выделенными карточками" className="flex h-8 w-8 items-center justify-center rounded-xl text-amber-300 transition hover:bg-amber-400/20">
                  <GitBranch className="h-4 w-4" />
                </button>
              )}
              {highlightedPath && (
                <button onClick={() => setHighlightedPath(null)} title="Сбросить подсветку пути" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="pointer-events-auto liquid-glass-pill flex flex-col items-center gap-0.5 rounded-2xl p-1.5">
          <button onClick={() => setZoom((z) => Math.min(2.5, z * 1.15))} title="Приблизить (+)" aria-label="Приблизить" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
            <ZoomIn className="h-4 w-4" />
          </button>
          <button onClick={() => setZoom(1)} title="Сбросить масштаб (0)" aria-label="Сбросить масштаб" className="font-mono text-[10px] text-zinc-400 hover:text-white">
            {Math.round(zoom * 100)}%
          </button>
          <button onClick={() => setZoom((z) => Math.max(0.2, z * 0.85))} title="Отдалить (-)" aria-label="Отдалить" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
            <ZoomOut className="h-4 w-4" />
          </button>
          <button onClick={onRefresh} title="Обновить данные доски" aria-label="Обновить данные доски" className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Draw pen options pill */}
      {effectiveTool === 'draw' && (
        <div className="absolute bottom-20 left-1/2 z-30 -translate-x-1/2">
          <div className="liquid-glass-pill flex items-center gap-2 rounded-full px-3 py-1.5">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setPenColor(c)}
                className={`h-4 w-4 rounded-full transition ${penColor === c ? 'scale-125 ring-2 ring-white' : 'opacity-70 hover:opacity-100'}`}
                style={{ backgroundColor: c }}
              />
            ))}
            {strokes.length > 0 && (
              <>
                <span className="h-3.5 w-px bg-white/15" />
                <button
                  onClick={() => { pushHistory(); setStrokes([]); void saveImmediately({ strokes: [] }); showToast('Рисунки очищены'); }}
                  title="Очистить рисунки"
                  className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/10 hover:text-white"
                >
                  <Eraser className="h-3.5 w-3.5" /> Очистить
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Bottom Centered Dock + separate AI Assistant pill button */}
      <div className="absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2">
        <div className="liquid-glass-pill flex items-center gap-1 rounded-full p-1.5">
          <button
            onClick={() => { setConnectNewFromId(primarySelectedId); setAddTargetPos(null); setAddModalOpen(true); }}
            title={primarySelectedId ? 'Добавить карточку и связать с выделенным блоком' : 'Добавить карточку (IP, домен, email...)'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2b3140] text-[#98aee2] transition hover:bg-[#353d50] hover:text-[#b6c6ea]"
          >
            <LayoutPanelLeft className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <span className="mx-0.5 h-5 w-px bg-white/10" />

          <button
            onClick={() => { setTool('select'); setConnectingFrom(null); }}
            title="Выбор и выделение рамкой (V)"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition ${effectiveTool === 'select'
                ? 'bg-[#2b3140] text-[#98aee2]'
                : 'text-zinc-400 hover:bg-[#27272c] hover:text-zinc-200'
              }`}
          >
            <Pointer className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <button
            onClick={() => { setTool('pan'); setConnectingFrom(null); }}
            title="Перемещение полотна (H или Space)"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition ${effectiveTool === 'pan'
                ? 'bg-[#2b3140] text-[#98aee2]'
                : 'text-zinc-400 hover:bg-[#27272c] hover:text-zinc-200'
              }`}
          >
            <Move className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <button
            onClick={() => addNoteCard(primarySelectedId ?? undefined)}
            title="Добавить текст / заметку (N)"
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition hover:bg-[#27272c] hover:text-zinc-200"
          >
            <Type className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <button
            onClick={() => setTool((t) => (t === 'connect' ? 'select' : 'connect'))}
            title="Соединить карточки стрелкой (C)"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition ${effectiveTool === 'connect' || connectingFrom
                ? 'bg-[#2b3140] text-[#98aee2]'
                : 'text-zinc-400 hover:bg-[#27272c] hover:text-zinc-200'
              }`}
          >
            <Link2 className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <button
            onClick={() => setTool((t) => (t === 'draw' ? 'select' : 'draw'))}
            title="Рисование маркером (P)"
            className={`flex h-9 w-9 items-center justify-center rounded-full transition ${effectiveTool === 'draw'
                ? 'bg-[#2b3140] text-[#98aee2]'
                : 'text-zinc-400 hover:bg-[#27272c] hover:text-zinc-200'
              }`}
          >
            <Pencil className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <button
            onClick={() => addMapCard(primarySelectedId ?? undefined)}
            title="Добавить карту геолокации"
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition hover:bg-[#27272c] hover:text-zinc-200"
          >
            <MapIcon className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>

          <span className="mx-0.5 h-5 w-px bg-white/10" />

          <button
            onClick={tidyBoard}
            title="Авто-выравнивание доски"
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition hover:bg-[#27272c] hover:text-zinc-200"
          >
            <Sparkles className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
        </div>

        {(() => {
          const existingPad = notes.find((n) => n.kind === 'analyst-pad');
          const padVisible = Boolean(existingPad && !hiddenIds.includes(existingPad.id));
          const padHiddenWithText = Boolean(existingPad && hiddenIds.includes(existingPad.id));
          return (
            <button
              type="button"
              onClick={() => {
                if (existingPad) {
                  if (padVisible) {
                    const nextHidden = Array.from(new Set([...hiddenIds, existingPad.id]));
                    setHiddenIds(nextHidden);
                    setSelectedIds((prev) => prev.filter((sid) => sid !== existingPad.id));
                    void saveImmediately({ notes, hiddenIds: nextHidden });
                    showToast('«Мои заметки» скрыты — весь текст сохранён', 'info');
                    return;
                  }
                  const nextHidden = hiddenIds.filter((hid) => hid !== existingPad.id);
                  const nextNotes = existingPad.collapsed
                    ? notes.map((n) => (n.id === existingPad.id ? { ...n, collapsed: false } : n))
                    : notes;
                  setHiddenIds(nextHidden);
                  if (existingPad.collapsed) setNotes(nextNotes);
                  void saveImmediately({ notes: nextNotes, hiddenIds: nextHidden });
                  const p = resolvedPositions[existingPad.id] ?? { x: existingPad.x, y: existingPad.y };
                  const w = existingPad.w ?? 520;
                  const h = existingPad.h ?? 420;
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (rect) {
                    const targetZoom = Math.max(0.75, Math.min(1, zoom));
                    setZoom(targetZoom);
                    setPan({
                      x: Math.round(rect.width / 2 - (p.x + w / 2) * targetZoom),
                      y: Math.round(rect.height / 2 - (p.y + h / 2) * targetZoom),
                    });
                  }
                  setSelectedIds([existingPad.id]);
                  showToast('«Мои заметки» открыты — сохранённый текст восстановлен', 'success');
                  return;
                }
                const id = `pad-${Date.now()}`;
                const aiFrame = notes.find((n) => n.kind === 'ai-report' || aiCreatedSet.has(n.id));
                const entityGeoms = graph.nodes
                  .filter((n) => !hiddenIds.includes(n.id))
                  .map((n) => geometries[n.id])
                  .filter((g): g is CardGeometry => Boolean(g));
                let spotX = Math.round((-pan.x + 280) / zoom);
                let spotY = Math.round((-pan.y + 160) / zoom);
                if (aiFrame) {
                  const ap = resolvedPositions[aiFrame.id] ?? { x: aiFrame.x, y: aiFrame.y };
                  spotX = Math.round(ap.x);
                  spotY = Math.round(ap.y + (aiFrame.collapsed ? 44 : (aiFrame.h ?? 420)) + 36);
                } else if (entityGeoms.length > 0) {
                  spotX = Math.round(Math.max(...entityGeoms.map((g) => g.x + g.w)) + 120);
                  spotY = Math.round(Math.min(...entityGeoms.map((g) => g.y)));
                }
                const newPad: BoardNote = {
                  id,
                  title: 'Блокнот аналитика',
                  body: '',
                  x: spotX,
                  y: spotY,
                  w: 520,
                  h: 400,
                  kind: 'analyst-pad',
                  color: '#34d399',
                };
                const nextNotes = [...notes, newPad];
                const nextPositions = { ...positions, [id]: { x: spotX, y: spotY } };
                setNotes(nextNotes);
                setPositions(nextPositions);
                setEditingNoteIds((prev) => [...prev, id]);
                setSelectedIds([id]);
                saveImmediately({ notes: nextNotes, positions: nextPositions });
                const rect = containerRef.current?.getBoundingClientRect();
                if (rect) {
                  const targetZoom = Math.max(0.75, Math.min(1, zoom));
                  setZoom(targetZoom);
                  setPan({
                    x: Math.round(rect.width / 2 - (spotX + 260) * targetZoom),
                    y: Math.round(rect.height / 2 - (spotY + 200) * targetZoom),
                  });
                }
                showToast('Открыто личное пространство аналитика (ИИ сюда не пишет)', 'success');
              }}
              title={
                padVisible
                  ? 'Скрыть «Мои заметки» (текст сохранится)'
                  : padHiddenWithText
                    ? 'Показать «Мои заметки» (есть сохранённый текст)'
                    : 'Открыть личный блокнот аналитика'
              }
              className={`liquid-glass-pill relative group flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 ease-out active:scale-95 ${
                padVisible
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/45 hover:bg-emerald-500/30 hover:text-emerald-200'
                  : 'text-emerald-300/80 hover:scale-105 hover:bg-emerald-500/15 hover:text-emerald-200'
              }`}
            >
              <BookOpen className="h-[18px] w-[18px]" strokeWidth={1.8} />
              {padHiddenWithText && (
                <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#18181b]" />
              )}
            </button>
          );
        })()}

        <button
          type="button"
          onClick={() => setAiOpen((v) => !v)}
          title={aiOpen ? 'Свернуть Gemini AI' : 'Открыть Gemini AI'}
          className={`liquid-glass-pill group flex h-12 w-12 items-center justify-center rounded-full transition-all duration-300 ease-out active:scale-95 ${
            aiOpen
              ? 'bg-[#6c8cd5]/30 text-white ring-1 ring-[#6c8cd5]/60 shadow-[0_0_24px_rgba(108,140,213,0.45)]'
              : 'text-[#98aee2] hover:scale-105 hover:bg-[#2b3140] hover:text-white'
          }`}
        >
          <GeminiStarIcon className={`h-5 w-5 transition-transform duration-300 ease-out ${aiOpen ? 'rotate-45 scale-110' : 'group-hover:rotate-12'}`} />
        </button>
      </div>

      {/* Selected Manual Edge inline editor */}
      {selectedEdgeId && (
        <div className="absolute top-14 left-1/2 z-40 -translate-x-1/2">
          <div className="liquid-glass-pill wb-select-pop flex items-center gap-2 rounded-full px-3 py-1.5 text-xs">
            <span className="text-zinc-400">Связь:</span>
            <input
              autoFocus
              value={editingEdgeLabel}
              onChange={(e) => setEditingEdgeLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') updateManualEdgeLabel(selectedEdgeId, editingEdgeLabel);
                if (e.key === 'Escape') setSelectedEdgeId(null);
              }}
              className="w-32 rounded-md bg-[#111113] px-2 py-0.5 font-mono text-xs text-white outline-none ring-1 ring-white/15 focus:ring-[#6c8cd5]"
            />
            <button
              type="button"
              onClick={() => updateManualEdgeLabel(selectedEdgeId, editingEdgeLabel)}
              className="rounded-full bg-[#6c8cd5] px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#7d9ce0]"
            >
              ОК
            </button>
            <button
              type="button"
              onClick={() => removeManualEdge(selectedEdgeId)}
              title="Удалить связь"
              className="rounded-full p-1 text-rose-400 hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Interactive Minimap (bottom-right, toggle with M) */}
      {showMinimap && Object.keys(geometries).length > 0 && (() => {
        const cards = Object.values(geometries);
        const minX = Math.min(...cards.map((c) => c.x)) - 120;
        const minY = Math.min(...cards.map((c) => c.y)) - 120;
        const maxX = Math.max(...cards.map((c) => c.x + c.w)) + 120;
        const maxY = Math.max(...cards.map((c) => c.y + c.h)) + 120;
        const bw = Math.max(600, maxX - minX);
        const bh = Math.max(400, maxY - minY);
        const mw = 176;
        const mh = 112;
        const scale = Math.min(mw / bw, mh / bh);
        const rect = containerRef.current?.getBoundingClientRect();
        const vx = rect ? (-pan.x / zoom - minX) * scale : 0;
        const vy = rect ? (-pan.y / zoom - minY) * scale : 0;
        const vw = rect ? (rect.width / zoom) * scale : 60;
        const vh = rect ? (rect.height / zoom) * scale : 40;
        return (
          <div
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const wx = (e.clientX - r.left) / scale + minX;
              const wy = (e.clientY - r.top) / scale + minY;
              const cr = containerRef.current?.getBoundingClientRect();
              if (cr) setPan({ x: cr.width / 2 - wx * zoom, y: cr.height / 2 - wy * zoom });
            }}
            title="Миникарта (клик — перейти, M — скрыть)"
            className={`liquid-glass-pill absolute bottom-5 right-[64px] z-30 hidden cursor-pointer overflow-hidden rounded-xl p-1 ${aiOpen ? '2xl:block' : 'xl:block'}`}
            style={{ width: mw + 8, height: mh + 8 }}
          >
            <svg width={mw} height={mh} className="block rounded-lg bg-[#111113]/80">
              {cards.map((c) => (
                <rect
                  key={c.id}
                  x={(c.x - minX) * scale}
                  y={(c.y - minY) * scale}
                  width={Math.max(4, c.w * scale)}
                  height={Math.max(3, c.h * scale)}
                  rx={1.5}
                  fill={selectedSet.has(c.id) ? '#6c8cd5' : c.id.startsWith('res-') ? '#3f3f46' : '#71717a'}
                />
              ))}
              <rect
                x={vx}
                y={vy}
                width={Math.max(12, vw)}
                height={Math.max(8, vh)}
                fill="rgba(108, 140, 213, 0.12)"
                stroke="#6c8cd5"
                strokeWidth={1}
                rx={2}
              />
            </svg>
          </div>
        );
      })()}

      {/* Bottom-Left Compact Collapsible Filter + Reports Fold Toggle (upward popover so it never covers Bottom Dock) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className={`absolute bottom-5 left-4 z-30 hidden items-center gap-1.5 text-[11px] ${aiOpen ? '2xl:flex' : 'lg:flex'}`}
      >
        <div className="relative flex items-center gap-1">
          {filterBarOpen && (
            <div className="liquid-glass-pill wb-select-pop absolute bottom-[calc(100%+8px)] left-0 z-50 flex flex-wrap items-center gap-1 rounded-2xl p-1.5 shadow-2xl w-[280px]">
              {(
                [
                  ['ALL', 'Все'],
                  ['DOMAIN', 'Домены'],
                  ['IP', 'IP'],
                  ['USERNAME', 'Ники'],
                  ['CRYPTO_WALLET', 'Крипто'],
                  ['EMAIL', 'Email'],
                  ['RISK', 'Риски'],
                ] as const
              ).map(([key, label]) => {
                const count = filterCounts[key] ?? 0;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setKindFilter(key);
                      setFilterBarOpen(false);
                      if (key !== 'ALL') {
                        pushNotification(
                          count > 0
                            ? `Фильтр «${label}»: найдено ${count} ${pluralRu(count, 'карточка', 'карточки', 'карточек')}`
                            : `Фильтр «${label}»: ничего не найдено (0)`,
                          count > 0 ? 'info' : 'error',
                          2400,
                        );
                      }
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                      kindFilter === key ? 'bg-[#6c8cd5] text-white font-medium' : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span>{label}</span>
                    {count > 0 && (
                      <span className={`font-mono text-[9.5px] ${kindFilter === key ? 'text-white/90' : 'text-zinc-500'}`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="liquid-glass-pill flex items-center gap-1 rounded-full p-1">
            <button
              type="button"
              onClick={() => setFilterBarOpen((v) => !v)}
              title="Фильтр карточек на доске"
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 transition ${
                filterBarOpen || kindFilter !== 'ALL'
                  ? 'bg-[#6c8cd5]/25 text-white font-medium'
                  : 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
              }`}
            >
              <Filter className="h-3 w-3 text-[#98aee2]" />
              <span>
                {kindFilter === 'ALL'
                  ? 'Фильтр'
                  : (
                      {
                        DOMAIN: 'Домены',
                        IP: 'IP',
                        USERNAME: 'Ники',
                        CRYPTO_WALLET: 'Крипто',
                        EMAIL: 'Email',
                        RISK: 'Риски',
                      } as const
                    )[kindFilter]}
              </span>
              {kindFilter !== 'ALL' && (
                <span className="font-mono text-[9.5px] text-[#bacaee]">
                  {filterCounts[kindFilter] ?? 0}
                </span>
              )}
            </button>

            {kindFilter !== 'ALL' && !filterBarOpen && (
              <button
                type="button"
                onClick={() => setKindFilter('ALL')}
                title="Сбросить фильтр"
                aria-label="Сбросить фильтр"
                className="rounded-full p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {totalResultCount > 0 && !filterBarOpen && (
          <button
            type="button"
            onClick={() => {
              const next = !showAllReports;
              setShowAllReports(next);
              setExpandedReportNodes({});
              showToast(
                next
                  ? `Открыты сводные отчёты для всех сущностей (${totalResultCount} пров.)`
                  : 'Режим «Чистый граф»: все отчёты свёрнуты в выжимку на карточках',
              );
            }}
            title={
              showAllReports
                ? 'Скрыть все карточки отчётов с холста (режим «Чистый граф»)'
                : 'Показать сводные карточки отчётов провайдеров для всех сущностей'
            }
            className={`liquid-glass-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 transition ${
              showAllReports
                ? 'bg-[#6c8cd5]/25 text-white font-medium border border-[#6c8cd5]/45'
                : 'text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {showAllReports ? <Database className="h-3 w-3 text-[#98aee2]" /> : <EyeOff className="h-3 w-3 text-zinc-400" />}
            <span className="hidden xl:inline">{showAllReports ? 'Сводки открыты' : 'Отчёты скрыты'}</span>
            <span className="font-mono text-[9.5px] text-zinc-400">{totalResultCount}</span>
          </button>
        )}
      </div>

      {/* Harmonious Top-Right Push Notifications Stack (full text, safe on 375px mobile & zero overlap) */}
      {notifications.length > 0 && (
        <div aria-live="polite" aria-relevant="additions text" className="pointer-events-none absolute right-3 top-16 z-50 flex w-[340px] max-w-[calc(100vw-1.5rem)] flex-col gap-2 sm:right-[76px] sm:max-w-[calc(100%-6rem)]">
          {notifications.map((n) => {
            const accent =
              n.tone === 'success'
                ? 'border-l-emerald-400'
                : n.tone === 'error'
                  ? 'border-l-rose-400'
                  : n.tone === 'loading'
                    ? 'border-l-[#6c8cd5]'
                    : 'border-l-[#98aee2]';
            return (
              <div
                key={n.id}
                onAnimationEnd={(event) => {
                  if (event.target === event.currentTarget && n.leaving) {
                    setNotifications((previous) => previous.filter((item) => item.id !== n.id));
                  }
                }}
                className={`pointer-events-auto liquid-glass-pill ${n.leaving ? 'board-notification-exit' : 'board-notification-enter'} flex items-start gap-2.5 rounded-xl border border-white/[0.1] border-l-2 px-3.5 py-2.5 text-xs text-zinc-100 shadow-[0_14px_36px_rgba(0,0,0,0.68)] ${accent}`}
              >
                <span className="mt-0.5 shrink-0">
                  {n.tone === 'loading' && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6c8cd5]" />}
                  {n.tone === 'success' && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                  {n.tone === 'error' && <CircleAlert aria-hidden="true" className="h-3.5 w-3.5 text-rose-400" />}
                  {n.tone === 'info' && <Info aria-hidden="true" className="h-3.5 w-3.5 text-[#98aee2]" />}
                </span>
                <p className="flex-1 whitespace-normal break-words leading-5 text-zinc-100">{n.text}</p>
                <button
                  type="button"
                  onClick={() => dismissNotification(n.id)}
                  className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6c8cd5]"
                  aria-label="Закрыть уведомление"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Command Palette & Quick Search (Ctrl+K) */}
      {searchOpen && (
        <div className="liquid-glass-pill absolute right-16 top-20 z-40 w-80 rounded-2xl p-3">
          <div className="flex items-center gap-2 border-b border-white/10 pb-2">
            <Search className="h-3.5 w-3.5 text-zinc-400" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск карточек или команд (Ctrl+K)…"
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-zinc-500"
            />
            <button onClick={() => setSearchOpen(false)} className="text-zinc-500 hover:text-white"><X className="h-3.5 w-3.5" /></button>
          </div>
          {!searchQuery.trim() && (
            <div className="mt-2 space-y-0.5 border-b border-white/10 pb-2">
              <div className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">Быстрые команды</div>
              <button onClick={() => { setSearchOpen(false); setIocModalOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><Database className="h-3.5 w-3.5 text-[#6c8cd5]" /> Извлечь IOC из текста</button>
              <button onClick={() => { setSearchOpen(false); fileIntelInputRef.current?.click(); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><FileText className="h-3.5 w-3.5 text-[#6c8cd5]" /> Метаданные файла (EXIF/PDF)</button>
              <button onClick={() => { setSearchOpen(false); applyLayoutMode('tree-down'); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><Compass className="h-3.5 w-3.5 text-[#6c8cd5]" /> Дерево сверху ↓ вниз</button>
              <button onClick={() => { setSearchOpen(false); applyLayoutMode('cascade'); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><Compass className="h-3.5 w-3.5 text-[#6c8cd5]" /> Каскад слева → направо</button>
              <button onClick={() => { setSearchOpen(false); applyLayoutMode('radial'); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><Compass className="h-3.5 w-3.5 text-[#6c8cd5]" /> Радиальная раскладка</button>
              <button onClick={() => { setSearchOpen(false); setHubMode((v) => !v); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><Network className="h-3.5 w-3.5 text-[#6c8cd5]" /> Подсветка хабов центральности</button>
              <button onClick={() => { setSearchOpen(false); setSnapshotsModalOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><History className="h-3.5 w-3.5 text-[#6c8cd5]" /> Снимки / Версии доски</button>
              <button onClick={() => { setSearchOpen(false); tidyBoard(); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><LayoutGrid className="h-3.5 w-3.5 text-[#6c8cd5]" /> Привести в порядок</button>
              <button onClick={() => { setSearchOpen(false); setBriefingOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><ClipboardList className="h-3.5 w-3.5 text-[#6c8cd5]" /> Сводка расследования</button>
              <button onClick={() => { setSearchOpen(false); setFocusMode((v) => !v); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><Focus className="h-3.5 w-3.5 text-[#6c8cd5]" /> Режим фокуса ({focusMode ? 'ВКЛ' : 'ВЫКЛ'})</button>
              <button onClick={() => { setSearchOpen(false); openGlobalMap(); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><MapIcon className="h-3.5 w-3.5 text-[#6c8cd5]" /> Общая гео-карта ({allMaps.length})</button>
              <button onClick={() => { setSearchOpen(false); setView3DOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><Box className="h-3.5 w-3.5 text-[#6c8cd5]" /> 3D Граф связей</button>
              <button onClick={() => { setSearchOpen(false); setExportModalOpen(true); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white"><FileDown className="h-3.5 w-3.5 text-[#6c8cd5]" /> Экспорт отчёта (MD / PDF / STIX)</button>
            </div>
          )}
          <div className="mt-2 max-h-52 overflow-y-auto wb-scroll space-y-1">
            {searchMatches.map((m) => (
              <button
                key={m.id}
                onClick={() => focusCard(m.id)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/10"
              >
                <span className="truncate font-mono">{m.label}</span>
                <span className="ml-2 font-mono text-[10px] text-zinc-500">{m.kind}</span>
              </button>
            ))}
            {searchQuery && searchMatches.length === 0 && <p className="px-2 py-1 text-xs text-zinc-500">Ничего не найдено</p>}
          </div>
        </div>
      )}

      {/* IOC Text Extractor Modal */}
      {iocModalOpen && (() => {
        const extracted: ExtractedIoc[] = extractIocsFromText(iocRawText);
        async function spawnAll() {
          if (extracted.length === 0) return;
          setIocBusy(true);
          try {
            const nextPos = { ...resolvedPositions };
            const rect = containerRef.current?.getBoundingClientRect();
            const baseX = rect ? (rect.width / 2 - pan.x) / zoom - 260 : 200;
            const baseY = rect ? (rect.height / 2 - pan.y) / zoom - 120 : 160;
            for (let i = 0; i < extracted.length; i++) {
              const item = extracted[i];
              const created = await api.addEntity(investigation.id, { kind: item.kind, value: item.value }).catch(() => null);
              if (created) {
                nextPos[created.entity.id] = { x: baseX + (i % 3) * 280, y: baseY + Math.floor(i / 3) * 95 };
              }
            }
            setPositions(nextPos);
            void saveImmediately({ positions: nextPos });
            queryClient.invalidateQueries({ queryKey: ['graph', investigation.id] });
            queryClient.invalidateQueries({ queryKey: ['investigations'] });
            setIocRawText('');
            setIocModalOpen(false);
            showToast(`Добавлено индикаторов: ${extracted.length}`);
          } finally {
            setIocBusy(false);
          }
        }
        return (
          <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm" onClick={() => setIocModalOpen(false)}>
            <div className="liquid-glass-pill animate-scale-up w-full max-w-lg rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">IOC-экстрактор из текста</h2>
                <button onClick={() => setIocModalOpen(false)} className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Вставьте любой текст, отчёт или лог — автоматически выделим IP, домены, URL, email, хэши и BTC/ETH/TRON кошельки.
              </p>
              <textarea
                autoFocus
                rows={6}
                value={iocRawText}
                onChange={(e) => setIocRawText(e.target.value)}
                placeholder="Вставьте текст с индикаторами…"
                className="field wb-scroll mt-3 font-mono text-xs"
              />
              <div className="mt-3 max-h-36 overflow-y-auto wb-scroll rounded-xl border border-white/[0.07] bg-[#141416] p-2.5">
                {extracted.length === 0 ? (
                  <p className="text-xs text-zinc-500">Индикаторы пока не найдены</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {extracted.map((item) => (
                      <span key={`${item.kind}-${item.value}`} className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#202024] px-2 py-0.5 font-mono text-[10.5px] text-zinc-200">
                        <span className="text-[#98aee2]">{item.kind}</span>
                        <span className="max-w-[180px] truncate">{item.value}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => setIocModalOpen(false)} className="rounded-lg px-3.5 py-2 text-xs text-zinc-400 hover:bg-white/10 hover:text-white">
                  Отмена
                </button>
                <button
                  disabled={extracted.length === 0 || iocBusy}
                  onClick={() => void spawnAll()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6c8cd5] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#7d9ce0] disabled:opacity-45"
                >
                  {iocBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Добавить на доску ({extracted.length})
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Add Indicator Modal */}
      {addModalOpen && (() => {
        const ActiveKindIcon = kindIcon(newKind);
        const activeMeta = ENTITY_PICKER_META[newKind] ?? ENTITY_PICKER_META.DOMAIN;
        const detectedKind = newValue.trim() ? detectEntityKind(newValue) : null;
        return (
          <div
            className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setAddModalOpen(false)}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newValue.trim() || addEntityMut.isPending) return;
                addEntityMut.mutate(undefined);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="liquid-glass-pill animate-scale-up w-full max-w-lg rounded-2xl border border-white/[0.1] bg-[#16161a]/95 p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#6c8cd5]/35 bg-[#6c8cd5]/15">
                    <ActiveKindIcon className={`h-4 w-4 ${activeMeta.iconColor}`} />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">
                      {connectNewFromId ? 'Добавить связанный индикатор' : 'Добавить индикатор на доску'}
                    </h2>
                    <p className="text-[11px] text-zinc-500">
                      Вставьте данные — тип определится автоматически
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="field-label">Значение индикатора</label>
                    <div className="flex items-center gap-1.5">
                      <CryptoNetworkPill value={newValue} />
                      {detectedKind && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                          Авто: {ENTITY_PICKER_META[detectedKind]?.label ?? detectedKind}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2.5 rounded-xl border border-white/[0.1] bg-[#101014] px-3 py-2.5 transition focus-within:border-[#6c8cd5] focus-within:ring-2 focus-within:ring-[#6c8cd5]/20">
                    <ActiveKindIcon className={`h-4 w-4 shrink-0 ${activeMeta.iconColor}`} />
                    <input
                      autoFocus
                      value={newValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewValue(val);
                        const detected = detectEntityKind(val);
                        if (detected) setNewKind(detected);
                      }}
                      placeholder={activeMeta.placeholder}
                      className="w-full bg-transparent font-mono text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="field-label">Тип сущности</label>
                    <span className="font-mono text-[10px] text-zinc-500">{newKind}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                    {ENTITY_KINDS.map((k) => {
                      const TileIcon = kindIcon(k);
                      const meta = ENTITY_PICKER_META[k];
                      const active = newKind === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setNewKind(k)}
                          className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                            active
                              ? 'border-[#6c8cd5] bg-[#6c8cd5]/15 text-white shadow-[0_0_0_1px_rgba(108,140,213,0.3)]'
                              : 'border-white/[0.07] bg-white/[0.02] text-zinc-300 hover:border-white/[0.16] hover:bg-white/[0.05] hover:text-white'
                          }`}
                        >
                          <TileIcon
                            className={`h-3.5 w-3.5 shrink-0 transition ${
                              active ? meta.iconColor : `${meta.iconColor} opacity-75 group-hover:opacity-100`
                            }`}
                          />
                          <span className="truncate text-[11px] font-medium">{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {connectNewFromId && (
                  <label className="flex items-center gap-2 text-xs text-[#bacaee] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(connectNewFromId)}
                      onChange={(e) => { if (!e.target.checked) setConnectNewFromId(null); }}
                      className="rounded border-white/20 accent-[#5b8def]"
                    />
                    Провести стрелку от выделенного блока к новому
                  </label>
                )}

                {addEntityMut.isError && (
                  <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                    {addEntityMut.error instanceof Error ? addEntityMut.error.message : 'Ошибка добавления'}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                  <span className="text-[10.5px] text-zinc-500">Enter — добавить сразу</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(false)}
                      className="rounded-lg px-3.5 py-2 text-xs text-zinc-400 transition hover:bg-white/10 hover:text-white"
                    >
                      Отмена
                    </button>
                    <button
                      type="submit"
                      disabled={!newValue.trim() || addEntityMut.isPending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#5b8def] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#6c9bf5] disabled:opacity-50"
                    >
                      {addEntityMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      Добавить
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Slide-over Drawer for Evidence & Timeline */}
      {drawerTab !== 'none' && (
        <aside className="liquid-glass-pill absolute right-[72px] top-14 bottom-20 z-40 flex w-[380px] max-w-[calc(100%-5.5rem)] flex-col overflow-hidden rounded-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-1">
              <button
                onClick={() => setDrawerTab('evidence')}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${drawerTab === 'evidence' ? 'bg-white/12 text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                Улики ({evidence.length})
              </button>
              <button
                onClick={() => setDrawerTab('timeline')}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${drawerTab === 'timeline' ? 'bg-white/12 text-white' : 'text-zinc-400 hover:text-white'}`}
              >
                Таймлайн ({timeline.length})
              </button>
            </div>
            <button onClick={() => setDrawerTab('none')} className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="wb-scroll flex-1 overflow-y-auto p-4">
            {drawerTab === 'evidence' ? (
              <div className="space-y-4">
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-5 text-center transition hover:border-[#5b8def]/60 hover:bg-[#5b8def]/5">
                  <FileUp className="h-5 w-5 text-[#98aee2]" />
                  <span className="mt-2 text-xs font-medium text-zinc-200">Загрузить файл (PDF, фото, документ)</span>
                  <span className="mt-0.5 text-[11px] text-zinc-500">Автоматический расчёт SHA-256 и EXIF/метаданных</span>
                  <input type="file" className="sr-only" onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)} />
                </label>

                {uploadFile && (
                  <div className="flex items-center justify-between rounded-xl border border-[#5b8def]/40 bg-[#5b8def]/10 p-3">
                    <span className="truncate text-xs text-white">{uploadFile.name}</span>
                    <button disabled={uploadMut.isPending} onClick={() => uploadMut.mutate(uploadFile)} className="rounded-lg bg-[#5b8def] px-3 py-1 text-xs font-semibold text-white">
                      {uploadMut.isPending ? 'Анализ…' : 'Загрузить'}
                    </button>
                  </div>
                )}

                <div className="space-y-2.5">
                  {evidence.map((ev) => (
                    <article key={ev.id} className="rounded-xl border border-white/[0.08] bg-black/25 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-medium text-zinc-100">{ev.title}</p>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-zinc-300">
                          {ev.analysis?.status || 'QUEUED'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-500">{ev.analysis?.detectedMime || ev.mimeType}</p>
                      {(ev.analysis?.sha256 || ev.sha256) && (
                        <p className="mt-2 truncate font-mono text-[10px] text-[#98aee2]">
                          SHA-256: {ev.analysis?.sha256 || ev.sha256}
                        </p>
                      )}
                    </article>
                  ))}
                  {evidence.length === 0 && <p className="text-xs text-zinc-500">Улик пока нет.</p>}
                </div>
              </div>
            ) : (
              <CaseTimeline events={timeline} loading={timelineLoading} error={timelineError} />
            )}
          </div>
        </aside>
      )}

      {/* Board Snapshots / Versions Modal */}
      {snapshotsModalOpen && (
        <div onClick={() => setSnapshotsModalOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div onClick={(e) => e.stopPropagation()} className="liquid-glass-pill w-full max-w-md rounded-2xl p-5 text-zinc-200">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#6c8cd5]" />
                <h3 className="text-sm font-semibold text-white">Снимки / Версии доски</h3>
              </div>
              <button onClick={() => setSnapshotsModalOpen(false)} className="text-zinc-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-3 flex gap-2">
              <input
                value={snapshotNameDraft}
                onChange={(e) => setSnapshotNameDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') createNamedSnapshot(); }}
                placeholder="Название контрольной точки…"
                className="flex-1 rounded-xl border border-white/10 bg-[#141416] px-3 py-2 text-xs text-white outline-none focus:border-[#6c8cd5]"
              />
              <button
                onClick={createNamedSnapshot}
                className="rounded-xl bg-[#6c8cd5] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#5c7cc5]"
              >
                Сохранить
              </button>
            </div>
            <div className="mt-4 max-h-64 space-y-2 overflow-y-auto wb-scroll">
              {savedSnapshots.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">Снимков пока нет. Сохраните текущее состояние доски, чтобы вернуться к нему позже.</p>
              ) : (
                savedSnapshots.map((snap) => (
                  <div key={snap.id} className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#18181b] px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-white">{snap.name}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        {new Date(snap.createdAt).toLocaleString('ru-RU')} · {snap.nodeCount} карточ. · {snap.edgeCount} связей
                      </div>
                    </div>
                    <div className="ml-2 flex items-center gap-1">
                      <button
                        onClick={() => restoreNamedSnapshot(snap)}
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-[#6c8cd5] hover:text-white"
                      >
                        Откатить
                      </button>
                      <button
                        onClick={() => {
                          const next = savedSnapshots.filter((s) => s.id !== snap.id);
                          setSavedSnapshots(next);
                          void saveImmediately({ snapshots: next });
                        }}
                        className="rounded-lg p-1 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* Case Auto-Summary / Briefing Modal */}
      {briefingOpen && (
        <CaseBriefingModal
          investigation={investigation}
          nodes={graph.nodes.filter((n) => !hiddenIds.includes(n.id))}
          edges={allEdges.map((e) => ({ id: e.id, source: e.source, target: e.target, relation: e.label ?? 'linked' }))}
          maps={allMaps}
          clusters={clusters}
          hubs={centrality.hubs.map((id) => ({
            id,
            label: graph.nodes.find((n) => n.id === id)?.label ?? id,
            degree: centrality.degrees[id] ?? 0,
          }))}
          correlations={correlationsMap}
          onFocusCard={(id) => focusCard(id)}
          onClose={() => setBriefingOpen(false)}
        />
      )}

      {/* OSINT Playbook Modal */}
      {playbookEntity && (
        <PlaybookModal
          investigationId={investigation.id}
          entity={playbookEntity}
          availableProviders={providers}
          onLaunched={(res) => {
            showToast(`Плейбук запущен: ${res.totalQueued} задач обогащения в очереди`, 'success');
            setPlaybookEntity(null);
          }}
          onClose={() => setPlaybookEntity(null)}
        />
      )}

      {/* Entity Quick-Inspector Slide-Over Drawer (opens on 2x-click or 'Инфо' button) */}
      {inspectEntityId && (() => {
        const inspectNode = graph.nodes.find((n) => n.id === inspectEntityId);
        if (!inspectNode) return null;
        return (
          <EntityInspectorDrawer
            key={inspectNode.id}
            node={inspectNode}
            investigationId={investigation.id}
            allNodes={graph.nodes.filter((n) => !hiddenIds.includes(n.id))}
            allEdges={allEdges}
            isAiCreated={aiCreatedSet.has(inspectNode.id)}
            isTracked={inspectNode.kind === 'CRYPTO_WALLET' && trackedWalletSet.has(inspectNode.label.trim().toLowerCase())}
            confidence={cardConfidence[inspectNode.id]}
            isEnriching={Boolean(enrichingIds[inspectNode.id])}
            onSelectNode={(targetId) => {
              setInspectEntityId(targetId);
              focusCard(targetId);
            }}
            onEnrich={(id) => void triggerEnrich([id])}
            onPivot={(id) => void runPivot(id)}
            onOpenPlaybook={(n) => setPlaybookEntity(n)}
            onOpenCryptoTrace={(n) => setCryptoTraceEntity(n)}
            onPinToAi={(n) => pinToAiChat([{ kind: 'entity', id: n.id, label: n.label, entityKind: n.kind }])}
            onAddUrlToBoard={(url, parentId) => {
              addEntityMut.mutate({ value: url, kind: url.startsWith('@') ? 'USERNAME' : 'URL', fromId: parentId });
            }}
            onUpdateEntity={async (entityId, patch) => {
              await api.updateEntity(entityId, { ...patch, investigationId: investigation.id });
              await queryClient.invalidateQueries({ queryKey: ['graph', investigation.id] });
              showToast('Карточка обновлена', 'success');
            }}
            onCopy={(text, lbl) => {
              void navigator.clipboard?.writeText(text);
              showToast(lbl ? `Скопировано: ${lbl}` : 'Скопировано в буфер');
            }}
            onClose={() => setInspectEntityId(null)}
          />
        );
      })()}

      {/* Smart Board & DB Cleanup Modal (dry-run preview + selective delete with warning) */}
      {cleanupModalOpen && (
        <SmartCleanupModal
          investigationId={investigation.id}
          onCleaned={(summary) => {
            pushNotification(summary, 'success', 4500);
            onRefresh();
          }}
          onClose={() => setCleanupModalOpen(false)}
        />
      )}

      {/* Crypto Fund-Flow Tracer & Live Watchlist Tracking Modal */}
      {cryptoTraceEntity && (
        <CryptoTraceModal
          investigationId={investigation.id}
          entity={graph.nodes.find((n) => n.id === cryptoTraceEntity.id) ?? cryptoTraceEntity}
          onBoardMutated={onRefresh}
          onClose={() => setCryptoTraceEntity(null)}
        />
      )}

      {/* AI Case Assistant Slide-Over Chat Drawer */}
      {/* Global Geo Map Modal (2D/3D + Distance & Travel Time Calculator) */}
      {globalMapOpen && (
        <GlobalGeoMapModal
          maps={allMaps}
          onFocusCard={(id) => focusCard(id)}
          onClose={() => setGlobalMapOpen(false)}
        />
      )}

      {/* 3D Interactive Physics Graph Modal (includes entities, OSINT results, maps & notes with full inspector details) */}
      {view3DOpen && (
        <Whiteboard3DModal
          nodes={[
            ...graph.nodes
              .filter((n) => !hiddenIds.includes(n.id))
              .map((n) => {
                const details: Array<[string, string]> = [
                  ['Тип индикатора', n.kind],
                  ['Значение', n.label],
                  ['Результатов OSINT', String(n.results?.length ?? 0)],
                  ['Находок / сигналов', String(n.findings?.length ?? 0)],
                ];
                if (cardConfidence[n.id] !== undefined) {
                  details.push(['Уверенность', `${cardConfidence[n.id]}%`]);
                }
                for (const f of (n.findings ?? []).slice(0, 6)) {
                  details.push([`${f.severity} · ${f.source}`, f.title || f.description]);
                }
                return {
                  id: n.id,
                  label: n.label,
                  kind: n.kind,
                  subtitle: (n.riskScore ?? 0) > 0 ? `Риск: ${n.riskScore?.toFixed(0)} · ${n.results?.length ?? 0} пров.` : `${n.results?.length ?? 0} результатов OSINT`,
                  details,
                  meta: { riskScore: n.riskScore },
                };
              }),
            ...resultCards.map((rc) => {
              const chipText = rc.summary.chips.map((c) => c.label).join(' · ');
              const details = rc.summary.highlights.map((h) => [
                `${h.label} (${shortProviderName(h.provider)})`,
                h.href ?? h.value,
              ]) as Array<[string, string]>;
              return {
                id: rc.id,
                label: `Сводка (${rc.results.length}): ${rc.entityValue}`,
                kind: 'RESULT',
                subtitle: chipText || `${rc.summary.okCount}/${rc.summary.totalCount} OK`,
                details,
                meta: {
                  status: rc.summary.okCount > 0 ? 'OK' : 'ERROR',
                  avatarUrl: rc.summary.avatarUrl,
                  screenshotUrl: rc.summary.screenshotUrl,
                },
              };
            }),
            ...allMaps.map((m) => ({
              id: m.id,
              label: m.label,
              kind: 'GEO_MAP',
              subtitle: `${m.lat.toFixed(5)}, ${m.lon.toFixed(5)}`,
              details: [
                ['Локация', m.label],
                ['Широта (lat)', m.lat.toFixed(6)],
                ['Долгота (lon)', m.lon.toFixed(6)],
                ['OpenStreetMap', `https://www.openstreetmap.org/?mlat=${m.lat}&mlon=${m.lon}#map=14/${m.lat}/${m.lon}`],
              ] as Array<[string, string]>,
              meta: { lat: m.lat, lon: m.lon },
            })),
            ...notes.map((n) => ({
              id: n.id,
              label: n.title || 'Заметка',
              kind: 'NOTE',
              subtitle: n.body ? n.body.slice(0, 60) : 'Пустая заметка',
              details: [['Текст заметки', n.body || 'Пусто']] as Array<[string, string]>,
            })),
          ]}
          edges={allEdges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label }))}
          clusters={clusters}
          onFocusNode={(id) => focusCard(id)}
          onClose={() => setView3DOpen(false)}
        />
      )}

      {/* Investigation Report Export Modal (Markdown / PDF / STIX 2.1) */}
      {exportModalOpen && (
        <div onClick={() => setExportModalOpen(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div onClick={(e) => e.stopPropagation()} className="liquid-glass-pill w-full max-w-md rounded-2xl p-5 text-zinc-200">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <FileDown className="h-4 w-4 text-[#6c8cd5]" />
                <h3 className="text-sm font-semibold text-white">Экспорт отчёта расследования</h3>
              </div>
              <button onClick={() => setExportModalOpen(false)} className="text-zinc-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 space-y-2">
              <button
                onClick={() => {
                  const md = buildMarkdownReport(investigation, graph, notes, clusters, manualEdges, cardConfidence);
                  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${investigation.title.replace(/[^\wа-яА-ЯёЁ-]+/g, '_')}_report.md`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setExportModalOpen(false);
                  showToast('Markdown-отчёт скачан');
                }}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#18181b] px-3.5 py-3 text-left transition hover:border-[#6c8cd5]/60 hover:bg-[#1e1e23]"
              >
                <div>
                  <div className="text-xs font-semibold text-white">Markdown Досье (.md)</div>
                  <div className="text-[11px] text-zinc-400">Таблица IOC, сигналы риска, связи, кластеры и заметки</div>
                </div>
                <Download className="h-4 w-4 text-[#6c8cd5]" />
              </button>

              <button
                onClick={() => {
                  const html = buildPrintableHtmlReport(investigation, graph, notes, clusters, manualEdges, cardConfidence);
                  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  window.open(url, '_blank', 'noopener,noreferrer');
                  setTimeout(() => URL.revokeObjectURL(url), 60_000);
                  setExportModalOpen(false);
                  showToast('Отчёт открыт в новой вкладке для печати в PDF');
                }}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#18181b] px-3.5 py-3 text-left transition hover:border-[#6c8cd5]/60 hover:bg-[#1e1e23]"
              >
                <div>
                  <div className="text-xs font-semibold text-white">Отчёт для печати / PDF (.html)</div>
                  <div className="text-[11px] text-zinc-400">Готовый чистый макет с авто-печатью в PDF</div>
                </div>
                <ExternalLink className="h-4 w-4 text-[#6c8cd5]" />
              </button>

              <button
                onClick={() => {
                  const bundle = buildStix21Bundle(investigation, graph, manualEdges);
                  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/stix+json;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${investigation.title.replace(/[^\wа-яА-ЯёЁ-]+/g, '_')}_stix21.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setExportModalOpen(false);
                  showToast('STIX 2.1 бандл скачан');
                }}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-[#18181b] px-3.5 py-3 text-left transition hover:border-[#6c8cd5]/60 hover:bg-[#1e1e23]"
              >
                <div>
                  <div className="text-xs font-semibold text-white">STIX 2.1 CTI Bundle (.json)</div>
                  <div className="text-[11px] text-zinc-400">Стандарт для импорта в MISP, OpenCTI и SIEM</div>
                </div>
                <Download className="h-4 w-4 text-[#6c8cd5]" />
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

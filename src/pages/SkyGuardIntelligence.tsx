import React, { useState, useRef, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Shield,
  Sparkles,
  Mail,
  Activity,
  FileText,
  Cpu,
  GitBranch,
  TrendingUp,
  Server,
  BarChart3,
  Plug,
  Settings,
  Mic,
  Square,
  Volume2,
  VolumeX,
  Send,
  Upload,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Download,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Search,
  Play,
  RotateCcw,
} from 'lucide-react';
import { getAuthToken, isSessionAuthenticated, skyguardApi } from '../services/skyguardApi';
import { useAuth } from '../hooks/useAuth';
import { useSecurityData } from '../features/security/SecurityDataContext';
import {
  initGmailAuth,
  connectGmailWithPopup,
  getGmailAccessToken,
  getConnectedGoogleUser,
  disconnectGmail,
} from '../services/googleWorkspaceAuth';

const VALID_PAGES = new Set<string>([
  'command',
  'assistant',
  'email',
  'threats',
  'files',
  'intelligence',
  'pipelines',
  'business',
  'monitoring',
  'reports',
  'integrations',
  'settings',
]);

function readDraft<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`skyguard_intel_${key}`);
    if (raw !== null) return JSON.parse(raw) as T;
  } catch {
    // ignore storage parse failure
  }
  return fallback;
}

function writeDraft(key: string, value: any): void {
  try {
    localStorage.setItem(`skyguard_intel_${key}`, JSON.stringify(value));
  } catch {
    // ignore storage quota failure
  }
}

type Page =
  | 'command'
  | 'assistant'
  | 'email'
  | 'threats'
  | 'files'
  | 'intelligence'
  | 'pipelines'
  | 'business'
  | 'monitoring'
  | 'reports'
  | 'integrations'
  | 'settings';

interface Finding {
  id: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  description: string;
  source: string;
  resource?: string;
  remediation?: string;
  status: string;
  discoveredAt?: string;
}

interface PipelineNode {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
}

interface SavedPipeline {
  id: string;
  name: string;
  nodes: PipelineNode[];
  createdAt: string;
  createdBy: string;
}

interface ScannedEmail {
  id: string;
  provider: 'gmail' | 'manual_eml';
  messageId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  dlpStatus: string;
  dlpFindings: string[];
  vaultItemId: string;
  scannedAt: string;
}

interface InventoryReport {
  scannedAt: string;
  componentCount: number;
  summary: {
    sourceFiles: number;
    pagesCount: number;
    componentsCount: number;
    servicesCount: number;
    apiRoutesCount: number;
    dependenciesCount: number;
  };
  routes: Array<{ method: string; path: string }>;
  dependencies: Array<{ name: string; version: string }>;
  files: Array<{ path: string; bytes: number; lines: number }>;
  verificationMatrix: Array<{
    component: string;
    status: string;
    evidence: string;
  }>;
}

interface PipelineRunStepResult {
  nodeId: string;
  nodeName: string;
  type: string;
  status: string;
  summary: string;
  executedAt: string;
  details?: Record<string, any>;
}

interface PipelineRunRecord {
  id: string;
  pipelineId: string;
  pipelineName: string;
  status: 'RUNNING' | 'AWAITING_HUMAN_APPROVAL' | 'COMPLETED' | 'ROLLED_BACK' | 'FAILED';
  approved: boolean;
  initiatedBy: string;
  humanApprovedBy?: string;
  startedAt: string;
  finishedAt?: string;
  results: PipelineRunStepResult[];
  pendingNode?: PipelineNode | null;
}

interface AuditLogRecord {
  id: string;
  workspaceId: string;
  userId: string;
  action: string;
  entity: string;
  entityId: string;
  createdAt: string;
  metadata?: Record<string, any>;
}

interface KnowledgeSearchResult {
  id: string;
  kind: 'vault_document' | 'scanned_email';
  title: string;
  filename: string;
  dlpStatus: string;
  monitoringStatus: string;
  sha256Hash: string;
  snippet: string;
  score: number;
  timestamp: string;
}

interface SystemEventRecord {
  id: string;
  type: string;
  severity: string;
  status: string;
  description: string;
  origin: string;
  module: string;
  createdAt: string;
}

interface PersistedFileRecord {
  id: string;
  filename: string;
  title: string;
  type: string;
  fileSize: string;
  sha256Hash: string;
  dlpStatus: string;
  monitoringStatus: string;
  dlpFindings: string[];
  uploadedAt: string;
  uploadedBy: string;
}

const API = '/api/skyguard';

const navigation: { id: Page; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'command', label: 'Command Center', icon: Shield },
  { id: 'assistant', label: 'AI Assistant', icon: Sparkles },
  { id: 'email', label: 'Email Protection', icon: Mail },
  { id: 'threats', label: 'Threat Intelligence', icon: Activity },
  { id: 'files', label: 'File Intelligence', icon: FileText },
  { id: 'intelligence', label: 'Application Intelligence', icon: Cpu },
  { id: 'pipelines', label: 'Pipeline Builder', icon: GitBranch },
  { id: 'business', label: 'Business Intelligence', icon: TrendingUp },
  { id: 'monitoring', label: 'System Monitoring', icon: Server },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'settings', label: 'Settings', icon: Settings },
];

async function skyguardRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    'X-Requested-With': 'SkyGuard-Client',
  };

  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (options.headers) {
    const incoming = new Headers(options.headers);
    incoming.forEach((value, key) => {
      headers[key] = value;
    });
  }

  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await response.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected response from server (${response.status})`);
  }

  if (!response.ok || parsed?.success === false) {
    throw new Error(parsed?.error || `Server error ${response.status}`);
  }
  return parsed as T;
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-4 sm:p-5">
      <div className="text-[11px] font-mono tracking-wider text-[#8398b5] uppercase">{label}</div>
      <div className="text-2xl sm:text-[27px] font-bold font-mono tabular-nums text-[#e8eef9] mt-2.5 mb-1">
        {value}
      </div>
      <div className="text-[11px] text-[#8196b2]">{note}</div>
    </div>
  );
}

function severityPillClasses(severity: string): string {
  switch (severity.toUpperCase()) {
    case 'CRITICAL':
    case 'SUSPICIOUS_PHISHING':
    case 'FAILED':
      return 'bg-[#54202a] text-[#ff9da8] border border-[#773449]';
    case 'HIGH':
    case 'SECRETS_DETECTED':
      return 'bg-[#492e1d] text-[#ffc38c] border border-[#734a2f]';
    case 'MEDIUM':
    case 'FLAGGED_PII':
    case 'NOT CONFIGURED':
    case 'PARTIALLY VERIFIED':
      return 'bg-[#493d20] text-[#f5d58a] border border-[#6e5c31]';
    default:
      return 'bg-[#193b34] text-[#8be1bd] border border-[#2a5c51]';
  }
}

export default function SkyGuardIntelligence() {
  const location = useLocation();
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { state: securityState, refresh: refreshSecurityData } = useSecurityData();
  const prevUserIdRef = useRef<string | null>(null);

  const initialPage: Page = (() => {
    const params = new URLSearchParams(location.search);
    const sec = params.get('section') || '';
    if (VALID_PAGES.has(sec)) return sec as Page;
    if (location.pathname.includes('/intelligence')) return 'intelligence';
    const saved = readDraft<string>('active_page', 'command');
    return VALID_PAGES.has(saved) ? (saved as Page) : 'command';
  })();

  const [page, setPageState] = useState<Page>(initialPage);
  const [collapsed, setCollapsed] = useState<boolean>(() => readDraft('sidebar_collapsed', false));

  const setPage = (nextPage: Page) => {
    setPageState(nextPage);
    writeDraft('active_page', nextPage);
    skyguardRequest('/workspace-state', {
      method: 'PUT',
      body: JSON.stringify({ activeSection: nextPage }),
    }).catch(() => {});
  };

  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>(() => {
    const cached = readDraft<{ role: 'user' | 'assistant'; content: string }[]>('messages', []);
    const cleaned = Array.isArray(cached)
      ? cached.filter((m) => m && typeof m.content === 'string' && m.content.trim() !== 'The AI service returned no response.')
      : [];
    if (cleaned.length > 0) return cleaned;
    return [
      {
        role: 'assistant',
        content:
          'SkyGuard Business Protection Intelligence initialized. Ask about open security findings, saved vault documents, email scan results, compliance posture, or saved pipelines.',
      },
    ];
  });
  const [prompt, setPrompt] = useState<string>(() => readDraft('prompt_draft', ''));
  const [busy, setBusy] = useState(false);

  const [files, setFiles] = useState<File[]>([]);
  const [fileResults, setFileResults] = useState<any[]>(() => readDraft('file_results', []));
  const [confirmDeleteFileId, setConfirmDeleteFileId] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [nodes, setNodes] = useState<PipelineNode[]>(() =>
    readDraft('pipeline_nodes', [
      { id: '1', name: 'Incoming Event', type: 'trigger', enabled: true },
      { id: '2', name: 'AI Analysis', type: 'ai', enabled: true },
      { id: '3', name: 'Security Inspection', type: 'security', enabled: true },
      { id: '4', name: 'Human Approval', type: 'approval', enabled: true },
    ])
  );
  const [pipelineName, setPipelineName] = useState<string>(() =>
    readDraft('pipeline_name', 'Business Protection Workflow')
  );
  const [savedPipelines, setSavedPipelines] = useState<SavedPipeline[]>([]);

  const [health, setHealth] = useState<any>(null);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [scannedEmails, setScannedEmails] = useState<ScannedEmail[]>([]);
  const [inventoryReport, setInventoryReport] = useState<InventoryReport | null>(() =>
    readDraft('inventory_report', null)
  );

  const [googleEmail, setGoogleEmail] = useState<string | null>(() => getConnectedGoogleUser()?.email || null);
  const [gmailTokenPresent, setGmailTokenPresent] = useState<boolean>(() => Boolean(getGmailAccessToken()));
  const [gmailSyncSummary, setGmailSyncSummary] = useState<string>('');

  const [manualEmailFrom, setManualEmailFrom] = useState<string>(() => readDraft('email_from', ''));
  const [manualEmailSubject, setManualEmailSubject] = useState<string>(() => readDraft('email_subject', ''));
  const [manualEmailBody, setManualEmailBody] = useState<string>(() => readDraft('email_body', ''));

  const [persistedFiles, setPersistedFiles] = useState<PersistedFileRecord[]>([]);
  const [pipelineRuns, setPipelineRuns] = useState<PipelineRunRecord[]>([]);
  const [pipelineApprovalMap, setPipelineApprovalMap] = useState<Record<string, boolean>>(() =>
    readDraft('pipeline_approvals', {})
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditSearch, setAuditSearch] = useState<string>(() => readDraft('audit_search', ''));
  const [knowledgeQuery, setKnowledgeQuery] = useState<string>(() => readDraft('knowledge_query', ''));
  const [knowledgeResults, setKnowledgeResults] = useState<KnowledgeSearchResult[]>([]);
  const [systemEvents, setSystemEvents] = useState<SystemEventRecord[]>([]);

  const [showCreateFinding, setShowCreateFinding] = useState<boolean>(() => readDraft('show_finding_form', false));
  const [newFindingTitle, setNewFindingTitle] = useState<string>(() => readDraft('finding_title', ''));
  const [newFindingSeverity, setNewFindingSeverity] = useState<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'>(() =>
    readDraft('finding_severity', 'HIGH')
  );
  const [newFindingSource, setNewFindingSource] = useState<string>(() =>
    readDraft('finding_source', 'Manual Security Sensor')
  );
  const [newFindingEvidence, setNewFindingEvidence] = useState<string>(() => readDraft('finding_evidence', ''));
  const [newFindingDescription, setNewFindingDescription] = useState<string>(() =>
    readDraft('finding_description', '')
  );

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const recognition = useRef<any>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const sec = params.get('section') || '';
    if (VALID_PAGES.has(sec)) {
      setPageState(sec as Page);
      writeDraft('active_page', sec);
    } else if (location.pathname.includes('/intelligence')) {
      setPageState('intelligence');
    } else {
      const saved = readDraft<string>('active_page', 'command');
      setPageState(VALID_PAGES.has(saved) ? (saved as Page) : 'command');
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    writeDraft('sidebar_collapsed', collapsed);
  }, [collapsed]);

  useEffect(() => {
    writeDraft('prompt_draft', prompt);
  }, [prompt]);

  useEffect(() => {
    writeDraft('messages', messages);
  }, [messages]);

  useEffect(() => {
    writeDraft('pipeline_nodes', nodes);
  }, [nodes]);

  useEffect(() => {
    writeDraft('pipeline_name', pipelineName);
  }, [pipelineName]);

  useEffect(() => {
    writeDraft('pipeline_approvals', pipelineApprovalMap);
  }, [pipelineApprovalMap]);

  useEffect(() => {
    writeDraft('email_from', manualEmailFrom);
    writeDraft('email_subject', manualEmailSubject);
    writeDraft('email_body', manualEmailBody);
  }, [manualEmailFrom, manualEmailSubject, manualEmailBody]);

  useEffect(() => {
    writeDraft('show_finding_form', showCreateFinding);
    writeDraft('finding_title', newFindingTitle);
    writeDraft('finding_severity', newFindingSeverity);
    writeDraft('finding_source', newFindingSource);
    writeDraft('finding_evidence', newFindingEvidence);
    writeDraft('finding_description', newFindingDescription);
  }, [
    showCreateFinding,
    newFindingTitle,
    newFindingSeverity,
    newFindingSource,
    newFindingEvidence,
    newFindingDescription,
  ]);

  useEffect(() => {
    writeDraft('audit_search', auditSearch);
  }, [auditSearch]);

  useEffect(() => {
    writeDraft('knowledge_query', knowledgeQuery);
  }, [knowledgeQuery]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!isAuthenticated || !isSessionAuthenticated()) {
      prevUserIdRef.current = null;
      setFindings([]);
      setPersistedFiles([]);
      setFileResults([]);
      setScannedEmails([]);
      setSavedPipelines([]);
      setPipelineRuns([]);
      setAuditLogs([]);
      setKnowledgeResults([]);
      setSystemEvents([]);
      return;
    }

    if (prevUserIdRef.current && prevUserIdRef.current !== (user?.id || null)) {
      setFindings([]);
      setPersistedFiles([]);
      setFileResults([]);
      setScannedEmails([]);
      setSavedPipelines([]);
      setPipelineRuns([]);
      setAuditLogs([]);
      setKnowledgeResults([]);
      setSystemEvents([]);
      setMessages([
        {
          role: 'assistant',
          content:
            'SkyGuard Business Protection Intelligence initialized. Ask about open security findings, saved vault documents, email scan results, compliance posture, or saved pipelines.',
        },
      ]);
    }
    prevUserIdRef.current = user?.id || null;

    refreshHealth();
    refreshIntegrations();
    refreshFindings();
    refreshPipelines();
    refreshPipelineRuns();
    refreshScannedEmails();
    refreshPersistedFiles();
    refreshAssistantMessages();
    refreshSavedInventory();
    refreshWorkspaceState();
    refreshAuditLogs();
    runKnowledgeSearch(knowledgeQuery);
    refreshSystemEvents();

    const unsubscribe = initGmailAuth(
      (gUser, token) => {
        setGoogleEmail(gUser.email || gUser.displayName || 'Connected Google Account');
        setGmailTokenPresent(Boolean(token));
      },
      () => {
        setGmailTokenPresent(Boolean(getGmailAccessToken()));
      }
    );
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [isAuthLoading, isAuthenticated, user?.id]);

  async function refreshHealth() {
    try {
      setHealth(await skyguardRequest('/health'));
    } catch (e: any) {
      setHealth({ status: 'ERROR', error: e.message });
    }
  }

  async function refreshIntegrations() {
    try {
      const result = await skyguardRequest<any>('/integrations');
      setIntegrations(result.integrations || []);
    } catch {
      setIntegrations([]);
    }
  }

  async function refreshFindings() {
    try {
      const result = await skyguardRequest<any>('/security/findings');
      setFindings(result.findings || []);
    } catch {
      setFindings([]);
    }
  }

  async function refreshPipelines() {
    try {
      const result = await skyguardRequest<any>('/pipelines');
      setSavedPipelines(result.pipelines || []);
    } catch {
      setSavedPipelines([]);
    }
  }

  async function refreshScannedEmails() {
    try {
      const result = await skyguardRequest<any>('/email/scanned');
      setScannedEmails(result.emails || []);
    } catch {
      setScannedEmails([]);
    }
  }

  async function refreshPersistedFiles() {
    try {
      const result = await skyguardRequest<any>('/files');
      const serverFiles = result.files || [];
      setPersistedFiles(serverFiles);
      setFileResults(serverFiles);
      writeDraft('file_results', serverFiles);
    } catch {
      // Keep locally hydrated cache on transient errors
    }
  }

  async function refreshAssistantMessages() {
    try {
      const result = await skyguardRequest<any>('/assistant/messages');
      if (Array.isArray(result.messages) && result.messages.length > 0) {
        setMessages(result.messages);
        writeDraft('messages', result.messages);
      }
    } catch {
      // Keep local messages if offline
    }
  }

  async function clearAssistantMessages() {
    setError('');
    try {
      const result = await skyguardRequest<any>('/assistant/messages', { method: 'DELETE' });
      const next = result.messages || [];
      setMessages(next);
      writeDraft('messages', next);
      setNotice('AI Assistant conversation cleared.');
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function refreshSavedInventory() {
    try {
      const result = await skyguardRequest<any>('/application/inventory');
      if (result.report) {
        setInventoryReport(result.report);
        writeDraft('inventory_report', result.report);
      }
    } catch {
      // Ignore transient error
    }
  }

  async function refreshWorkspaceState() {
    try {
      const result = await skyguardRequest<any>('/workspace-state');
      const ws = result.workspaceUiState;
      if (ws && typeof ws === 'object') {
        if (!location.pathname.includes('/intelligence') && VALID_PAGES.has(ws.activeSection)) {
          const params = new URLSearchParams(location.search);
          if (!params.get('section')) {
            setPageState(ws.activeSection as Page);
            writeDraft('active_page', ws.activeSection);
          }
        }
        if (typeof ws.sidebarCollapsed === 'boolean') {
          setCollapsed(ws.sidebarCollapsed);
          writeDraft('sidebar_collapsed', ws.sidebarCollapsed);
        }
        if (typeof ws.pipelineDraftName === 'string' && ws.pipelineDraftName.trim()) {
          setPipelineName(ws.pipelineDraftName);
        }
        if (Array.isArray(ws.pipelineDraftNodes) && ws.pipelineDraftNodes.length > 0) {
          setNodes(ws.pipelineDraftNodes);
        }
        if (ws.pipelineApprovalMap && typeof ws.pipelineApprovalMap === 'object') {
          setPipelineApprovalMap(ws.pipelineApprovalMap);
        }
      }
    } catch {
      // Keep local workspace drafts
    }
  }

  function syncPipelineDraftToServer(nextName: string, nextNodes: PipelineNode[], nextApprovals = pipelineApprovalMap) {
    skyguardRequest('/workspace-state', {
      method: 'PUT',
      body: JSON.stringify({
        pipelineDraftName: nextName,
        pipelineDraftNodes: nextNodes,
        pipelineApprovalMap: nextApprovals,
      }),
    }).catch(() => {});
  }

  async function refreshPipelineRuns() {
    try {
      const result = await skyguardRequest<any>('/pipelines/runs');
      setPipelineRuns(result.runs || []);
    } catch {
      setPipelineRuns([]);
    }
  }

  async function refreshAuditLogs(searchTerm = auditSearch) {
    try {
      const qs = searchTerm.trim() ? `?search=${encodeURIComponent(searchTerm.trim())}` : '';
      const result = await skyguardRequest<any>(`/audit${qs}`);
      setAuditLogs(result.logs || []);
    } catch {
      setAuditLogs([]);
    }
  }

  async function runKnowledgeSearch(queryTerm = knowledgeQuery) {
    try {
      const qs = queryTerm.trim() ? `?q=${encodeURIComponent(queryTerm.trim())}` : '';
      const result = await skyguardRequest<any>(`/knowledge/search${qs}`);
      setKnowledgeResults(result.results || []);
    } catch {
      setKnowledgeResults([]);
    }
  }

  async function refreshSystemEvents() {
    try {
      const result = await skyguardRequest<any>('/events');
      setSystemEvents(result.events || []);
    } catch {
      setSystemEvents([]);
    }
  }

  async function toggleFindingStatus(finding: Finding) {
    setError('');
    setNotice('');
    try {
      const nextStatus = finding.status === 'resolved' ? 'open' : 'resolved';
      await skyguardRequest(`/security/findings/${encodeURIComponent(finding.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(`Finding "${finding.title}" updated to ${nextStatus}.`);
      await Promise.all([refreshFindings(), refreshSecurityData(), refreshAuditLogs()]);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleCreateFinding(e: React.FormEvent) {
    e.preventDefault();
    if (!newFindingTitle.trim() || !newFindingDescription.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await skyguardRequest<any>('/security/findings', {
        method: 'POST',
        body: JSON.stringify({
          title: newFindingTitle.trim(),
          severity: newFindingSeverity,
          source: newFindingSource.trim() || 'Manual Security Sensor',
          evidence: newFindingEvidence.trim(),
          description: newFindingDescription.trim(),
        }),
      });
      setNewFindingTitle('');
      setNewFindingEvidence('');
      setNewFindingDescription('');
      setShowCreateFinding(false);
      setNotice(`Security finding persisted: "${result.finding?.title}" (${result.id}).`);
      await Promise.all([refreshFindings(), refreshSecurityData(), refreshAuditLogs()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage() {
    if (!prompt.trim() || busy) return;
    const question = prompt.trim();
    setPrompt('');
    setMessages((prev) => [...prev, { role: 'user', content: question }]);
    setBusy(true);
    setError('');
    try {
      const serverResult = await skyguardRequest<any>('/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: question,
          history: messages.slice(-16),
        }),
      });
      if (Array.isArray(serverResult.messages) && serverResult.messages.length > 0) {
        setMessages(serverResult.messages);
      } else if (typeof serverResult.response === 'string' && serverResult.response.trim()) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: serverResult.response.trim(),
          },
        ]);
      } else {
        throw new Error('The AI service returned an empty reply. Please try your question again.');
      }
    } catch (e: any) {
      setError(e.message);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `AI service error: ${e.message}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function startVoice() {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('Speech recognition is not supported in this browser.');
      return;
    }
    if (listening) {
      recognition.current?.stop();
      setListening(false);
      return;
    }
    const instance = new SpeechRecognition();
    instance.lang = navigator.language || 'en-US';
    instance.continuous = false;
    instance.interimResults = false;
    instance.onresult = (event: any) => {
      setPrompt((prev) => `${prev} ${event.results[0][0].transcript}`.trim());
    };
    instance.onerror = () => {
      setError('Microphone recognition failed. Check microphone permissions.');
      setListening(false);
    };
    instance.onend = () => setListening(false);
    recognition.current = instance;
    instance.start();
    setListening(true);
  }

  function speak(text: string) {
    if (!('speechSynthesis' in window)) {
      setError('Speech synthesis is unavailable in this browser.');
      return;
    }
    setError('');
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }

  async function uploadFiles() {
    if (!files.length) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = new FormData();
      files.forEach((file) => data.append('files', file));
      const result = await skyguardRequest<any>('/files/analyze', {
        method: 'POST',
        body: data,
      });
      setFileResults((prev) => {
        const merged = [...(result.results || []), ...prev.filter((p) => !(result.results || []).some((n: any) => n.id === p.id))];
        writeDraft('file_results', merged);
        return merged;
      });
      setFiles([]);
      setNotice(
        `Analyzed and persisted ${result.count || result.results?.length || 0} file(s) across Vault, Alerts, Findings, and Dashboard.`
      );
      await Promise.all([
        refreshFindings(),
        refreshHealth(),
        refreshPersistedFiles(),
        refreshAuditLogs(),
        runKnowledgeSearch(),
        refreshSystemEvents(),
        refreshSecurityData(),
      ]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadFile(id: string, filename: string) {
    setError('');
    try {
      await skyguardApi.downloadVaultItem(id, filename);
      setNotice(`Downloaded "${filename}" from persistent enclave storage.`);
    } catch (e: any) {
      setError(e.message || 'Download failed.');
    }
  }

  async function handleRescanFile(id: string) {
    setBusy(true);
    setError('');
    try {
      const res = await skyguardApi.rescanVaultItem(id);
      if (res.success) {
        setNotice(`Re-scanned "${res.item?.fileName || res.item?.title}" (${res.item?.dlpStatus}).`);
        await Promise.all([refreshPersistedFiles(), refreshFindings(), refreshAuditLogs(), refreshSecurityData()]);
      }
    } catch (e: any) {
      setError(e.message || 'Re-scan failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteFile(id: string) {
    setBusy(true);
    setError('');
    try {
      const res = await skyguardApi.shredVaultItem(id);
      if (res.success) {
        setConfirmDeleteFileId(null);
        setNotice(`Permanently removed file ${id} from persistent enclave storage.`);
        await Promise.all([
          refreshPersistedFiles(),
          refreshFindings(),
          refreshAuditLogs(),
          runKnowledgeSearch(),
          refreshSecurityData(),
        ]);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to delete file.');
    } finally {
      setBusy(false);
    }
  }

  async function createPipeline() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await skyguardRequest<any>('/pipelines', {
        method: 'POST',
        body: JSON.stringify({
          name: pipelineName.trim() || 'Business Protection Workflow',
          nodes,
        }),
      });
      setSavedPipelines(result.pipelines || []);
      setNotice(`Pipeline saved to persistent disk store: "${result.name}" (${result.id}).`);
      await Promise.all([refreshHealth(), refreshAuditLogs()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function executePipeline(pipeline: SavedPipeline) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const approved = Boolean(pipelineApprovalMap[pipeline.id]);
      const result = await skyguardRequest<any>(`/pipelines/${encodeURIComponent(pipeline.id)}/execute`, {
        method: 'POST',
        body: JSON.stringify({ approved }),
      });
      setPipelineRuns(result.runs || []);
      setNotice(
        result.status === 'AWAITING_HUMAN_APPROVAL'
          ? `Pipeline "${pipeline.name}" paused at human approval gate (${result.runId}). Approve below to resume.`
          : `Pipeline "${pipeline.name}" executed (${result.status}, run ${result.runId}).`
      );
      await Promise.all([refreshAuditLogs(), refreshSystemEvents(), refreshHealth()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function approvePipelineRun(runId: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await skyguardRequest<any>(`/pipelines/runs/${encodeURIComponent(runId)}/approve`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setPipelineRuns(result.runs || []);
      setNotice(`Approved human gate for run ${runId} (${result.run?.status}).`);
      await Promise.all([refreshAuditLogs(), refreshSystemEvents()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function rollbackPipelineRun(runId: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await skyguardRequest<any>(`/pipelines/runs/${encodeURIComponent(runId)}/rollback`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setPipelineRuns(result.runs || []);
      setNotice(`Rolled back pipeline run ${runId}.`);
      await Promise.all([refreshAuditLogs(), refreshSystemEvents()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeSavedPipeline(id: string) {
    setError('');
    try {
      const result = await skyguardRequest<any>(`/pipelines/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setSavedPipelines(result.pipelines || []);
      setNotice(`Removed pipeline ${id}.`);
      await refreshHealth();
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function handleConnectGmail() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await skyguardRequest('/integrations/gmail/authorize');
      const { user, accessToken } = await connectGmailWithPopup();
      const label = user.email || user.displayName || 'Connected Google Account';
      setGoogleEmail(label);
      setGmailTokenPresent(Boolean(accessToken));
      setNotice(`Authorized Gmail read-only session for ${label}. Ready to sync messages.`);
      await refreshIntegrations();
    } catch (e: any) {
      setError(e?.message || 'Google sign-in popup was closed or failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncGmailMessages() {
    const token = getGmailAccessToken();
    if (!token) {
      setError('Connect your Gmail account first to issue a fresh in-memory read-only access token.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await skyguardRequest<any>('/email/sync-gmail', {
        method: 'POST',
        headers: {
          'X-Google-Access-Token': token,
        },
      });
      setScannedEmails(result.emails || []);
      setGmailSyncSummary(
        `Scanned ${result.scannedCount || 0} message(s) from ${result.profileEmail || 'Gmail'} and saved all artifacts into the Vault.`
      );
      setNotice(`Gmail inbox sync completed for ${result.profileEmail}.`);
      await Promise.all([refreshFindings(), refreshHealth(), refreshIntegrations(), refreshSecurityData()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnectGmail() {
    await disconnectGmail();
    setGoogleEmail(null);
    setGmailTokenPresent(false);
    setNotice('Disconnected Gmail OAuth session from memory.');
    await refreshIntegrations();
  }

  async function handleAnalyzeManualEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!manualEmailSubject.trim() && !manualEmailBody.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await skyguardRequest<any>('/email/analyze', {
        method: 'POST',
        body: JSON.stringify({
          from: manualEmailFrom.trim(),
          subject: manualEmailSubject.trim(),
          body: manualEmailBody,
        }),
      });
      setScannedEmails(result.emails || []);
      setManualEmailFrom('');
      setManualEmailSubject('');
      setManualEmailBody('');
      setNotice(
        `Email "${result.email?.subject}" inspected (${result.email?.dlpStatus}) and persisted in Vault (${result.email?.vaultItemId}).`
      );
      await Promise.all([refreshFindings(), refreshHealth(), refreshSecurityData()]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadApplicationInventory() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await skyguardRequest<InventoryReport>('/application/inventory', {
        method: 'POST',
      });
      setInventoryReport(result);
      writeDraft('inventory_report', result);
      setNotice(
        `Application discovery completed: ${result.summary.sourceFiles} source files, ${result.summary.apiRoutesCount} Express routes, ${result.summary.dependenciesCount} runtime dependencies.`
      );
      await refreshHealth();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function addNode() {
    setNodes((prev) => {
      const next = [
        ...prev,
        {
          id: crypto.randomUUID ? crypto.randomUUID() : `node_${Date.now()}`,
          name: 'New Processing Step',
          type: 'processing',
          enabled: true,
        },
      ];
      syncPipelineDraftToServer(pipelineName, next);
      return next;
    });
  }

  function updateNode(id: string, changes: Partial<PipelineNode>) {
    setNodes((prev) => {
      const next = prev.map((node) => (node.id === id ? { ...node, ...changes } : node));
      syncPipelineDraftToServer(pipelineName, next);
      return next;
    });
  }

  function removeNode(id: string) {
    setNodes((prev) => {
      const next = prev.filter((n) => n.id !== id);
      syncPipelineDraftToServer(pipelineName, next);
      return next;
    });
  }

  function togglePipelineApproval(pipelineId: string, approved: boolean) {
    setPipelineApprovalMap((prev) => {
      const next = { ...prev, [pipelineId]: approved };
      syncPipelineDraftToServer(pipelineName, nodes, next);
      return next;
    });
  }

  function exportJsonReport() {
    const payload = {
      generatedAt: new Date().toISOString(),
      health,
      findings,
      scannedEmails,
      fileResults,
      persistedFilesCount: persistedFiles.length,
      vaultItemsCount: securityState.vaultItems.length,
      pipelines: savedPipelines,
      pipelineRuns,
      inventorySummary: inventoryReport?.summary || null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'skyguard-intelligence-report.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function downloadRecoverySnapshot() {
    setError('');
    setNotice('');
    try {
      const token = getAuthToken();
      const headers: Record<string, string> = {
        'X-Requested-With': 'SkyGuard-Client',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const response = await fetch(`${API}/backup/export`, {
        credentials: 'include',
        headers,
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Backup export failed (${response.status})`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'skyguard-recovery-snapshot.json';
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Sanitized enclave recovery snapshot exported.');
    } catch (e: any) {
      setError(e.message);
    }
  }

  function renderFindingsList() {
    if (!findings.length) {
      return (
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-7 text-center text-[#7186a2] text-xs">
          No findings returned. Connect security monitoring sources or upload documents for inspection.
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2.5">
        {findings.map((f) => (
          <div
            key={f.id}
            className="bg-[#101e31] border border-[#243850] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <strong className="text-sm text-[#e8eef9]">{f.title}</strong>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${severityPillClasses(f.severity)}`}>
                  {f.severity}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1b3048] text-[#9fcfff] uppercase">
                  {f.status}
                </span>
              </div>
              <p className="text-xs text-[#8295b0] leading-relaxed">{f.description}</p>
              <div className="text-[11px] font-mono text-[#7388a5]">
                Source: {f.source} {f.resource ? `· Asset: ${f.resource}` : ''}
              </div>
            </div>
            <button
              onClick={() => toggleFindingStatus(f)}
              className="shrink-0 px-3 py-1.5 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium transition-colors cursor-pointer"
            >
              {f.status === 'resolved' ? 'Reopen Finding' : 'Mark Resolved'}
            </button>
          </div>
        ))}
      </div>
    );
  }

  function renderThreats() {
    return (
      <div className="space-y-4">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#e8eef9]">Security Findings &amp; Threat Register</h3>
            <p className="text-xs text-[#8295b0]">
              Record verified security findings directly into the persistent enclave ledger or triage existing findings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateFinding((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {showCreateFinding ? 'Cancel New Finding' : 'Create Security Finding'}
          </button>
        </div>

        {showCreateFinding && (
          <form
            onSubmit={handleCreateFinding}
            className="bg-[#0d192a] border border-[#2a4b6b] rounded-xl p-5 space-y-3"
          >
            <h4 className="text-xs font-mono uppercase tracking-wider text-[#67c1ff]">New Security Finding</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newFindingTitle}
                onChange={(e) => setNewFindingTitle(e.target.value)}
                placeholder="Finding title (e.g. Exposed IAM access key)"
                className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
              />
              <select
                value={newFindingSeverity}
                onChange={(e) => setNewFindingSeverity(e.target.value as 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW')}
                className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
              <input
                type="text"
                value={newFindingSource}
                onChange={(e) => setNewFindingSource(e.target.value)}
                placeholder="Source sensor or team"
                className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
              />
              <input
                type="text"
                value={newFindingEvidence}
                onChange={(e) => setNewFindingEvidence(e.target.value)}
                placeholder="Affected asset or evidence reference"
                className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
              />
            </div>
            <textarea
              required
              rows={3}
              value={newFindingDescription}
              onChange={(e) => setNewFindingDescription(e.target.value)}
              placeholder="Describe the verified security issue, impact, and context..."
              className="w-full bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
            />
            <button
              type="submit"
              disabled={busy || !newFindingTitle.trim() || !newFindingDescription.trim()}
              className="px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
            >
              {busy ? 'Saving...' : 'Persist Finding'}
            </button>
          </form>
        )}

        {renderFindingsList()}
      </div>
    );
  }

  function renderCommand() {
    const connectedCount = integrations.filter(
      (x) => x.status === 'connected' || x.status === 'configured_ready'
    ).length;

    return (
      <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 my-5">
          <Metric
            label="SECURITY FINDINGS"
            value={String(findings.length)}
            note={`${findings.filter((f) => f.status !== 'resolved').length} open findings`}
          />
          <Metric
            label="INTEGRATIONS"
            value={String(connectedCount)}
            note="Connected & OAuth-ready connectors"
          />
          <Metric
            label="VAULT ARTIFACTS"
            value={String(securityState.vaultItems.length)}
            note={`${fileResults.length} analyzed this session`}
          />
          <Metric
            label="SYSTEM STATUS"
            value={health?.status || 'CHECKING'}
            note={health?.geminiConfigured ? 'Gemini 4 AI Ready' : 'Server runtime health'}
          />
        </div>

        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#e8eef9]">Executive Intelligence Briefing</h3>
          <p className="text-xs text-[#8295b0] leading-relaxed">
            Review verified business intelligence, security findings, saved Vault documents, Gmail message scans, and
            live backend health across the SkyGuard Sovereign Enclave.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              onClick={() => setPage('assistant')}
              className="px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer"
            >
              Open AI Business Assistant
            </button>
            <button
              onClick={() => setPage('email')}
              className="px-4 py-2 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium cursor-pointer"
            >
              Email Protection &amp; Gmail
            </button>
            <button
              onClick={refreshHealth}
              className="px-4 py-2 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium cursor-pointer"
            >
              Refresh Health
            </button>
          </div>
        </div>

        <div className="text-[15px] font-bold text-[#e8eef9] mt-6 mb-3">Security Findings</div>
        {renderFindingsList()}
      </>
    );
  }

  function renderAssistant() {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-[#8295b0] bg-[#0d192a] border border-[#1c3049] rounded-xl px-4 py-2.5">
          <span>
            Provider:{' '}
            <strong className="text-[#e8eef9] font-mono">
              {health?.geminiConfigured ? 'Server-Side Gemini 4 AI (gemini-4-hydrogen)' : 'Server AI Provider Not Configured'}
            </strong>
          </span>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[11px] tabular-nums">
              Grounded Telemetry: {findings.length} Findings · {securityState.vaultItems.length} Vault Files
            </span>
            <button
              type="button"
              onClick={clearAssistantMessages}
              className="px-2.5 py-1 rounded border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-[11px] cursor-pointer"
            >
              Reset Chat
            </button>
          </div>
        </div>

        <div className="h-[430px] overflow-y-auto bg-[#081321] border border-[#20344e] rounded-xl p-4 flex flex-col gap-3.5">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`max-w-[85%] px-4 py-3 rounded-xl text-[13px] leading-relaxed whitespace-pre-wrap ${
                m.role === 'user' ? 'self-end bg-[#123c60] text-[#eaf3ff]' : 'self-start bg-[#142338] text-[#e8eef9]'
              }`}
            >
              {m.content}
              {m.role === 'assistant' && (
                <div className="mt-2.5 flex gap-2">
                  <button
                    onClick={() => speak(m.content)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#2a4b6b] bg-[#142943] hover:bg-[#1b3556] text-[#b9e2ff] text-[11px] cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                    Listen
                  </button>
                </div>
              )}
            </div>
          ))}
          <div ref={chatEnd} />
        </div>

        <div className="flex flex-wrap sm:flex-nowrap gap-2">
          <button
            onClick={startVoice}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
              listening
                ? 'bg-[#351c26] border-[#773449] text-[#ff9eae]'
                : 'bg-[#142943] border-[#2a4b6b] text-[#b9e2ff]'
            }`}
          >
            {listening ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            {listening ? 'Stop Mic' : 'Mic'}
          </button>
          <input
            className="flex-1 bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3.5 py-2.5 text-sm outline-none focus:border-[#35aaff]"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
            placeholder="Ask SkyGuard about your findings, files, emails, or operational posture..."
          />
          <button
            disabled={busy}
            onClick={sendMessage}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#087bc4] hover:bg-[#0989db] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {busy ? 'Thinking...' : 'Send'}
          </button>
          <button
            disabled={!speaking}
            onClick={stopSpeaking}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#2a4b6b] bg-[#142943] disabled:opacity-40 text-[#b9e2ff] text-xs font-medium cursor-pointer"
          >
            <VolumeX className="w-3.5 h-3.5" />
            Stop Audio
          </button>
        </div>
      </div>
    );
  }

  function renderGoogleSignInButton(label = 'Connect Gmail (Google Workspace)') {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={handleConnectGmail}
        className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white hover:bg-slate-100 text-[#1f1f1f] border border-[#747775] text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
        <span>{label}</span>
      </button>
    );
  }

  function renderEmailProtection() {
    return (
      <div className="space-y-4">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#e8eef9]">Google Workspace Gmail Protection</h3>
              <p className="text-xs text-[#8295b0] mt-1">
                Authorize read-only Gmail access via Google Workspace OAuth (`gmail.readonly`), fetch recent messages,
                run phishing &amp; DLP inspection, and persist .eml artifacts inside the enclave Vault.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {renderGoogleSignInButton(googleEmail ? `Re-Auth (${googleEmail})` : 'Sign in with Google')}
              {gmailTokenPresent && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSyncGmailMessages}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Sync &amp; Scan Inbox
                </button>
              )}
              {googleEmail && (
                <button
                  type="button"
                  onClick={handleDisconnectGmail}
                  className="px-3 py-2 rounded-lg bg-[#351c26] border border-[#773449] text-[#ff9eae] text-xs cursor-pointer"
                >
                  Disconnect
                </button>
              )}
            </div>
          </div>

          {googleEmail && (
            <div className="rounded-lg bg-[#081321] border border-[#20344e] px-3.5 py-2.5 text-xs text-[#9fcfff] flex items-center justify-between">
              <span>
                Connected Workspace Mailbox: <strong className="font-mono text-white">{googleEmail}</strong> (in-memory
                read-only token active: {gmailTokenPresent ? 'YES' : 'EXPIRED/RE-AUTH NEEDED'})
              </span>
            </div>
          )}

          {gmailSyncSummary && (
            <div className="rounded-lg bg-[#193b34]/60 border border-[#2a5c51] px-3.5 py-2.5 text-xs text-[#8be1bd]">
              {gmailSyncSummary}
            </div>
          )}
        </div>

        <form
          onSubmit={handleAnalyzeManualEmail}
          className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3"
        >
          <h3 className="text-sm font-semibold text-[#e8eef9]">Manual Email / Phishing Payload Sandbox</h3>
          <p className="text-xs text-[#8295b0]">
            Paste any forwarded email headers or body content to run instant DLP &amp; phishing inspection and persist
            an .eml record into Vault, Alerts, Findings, and Dashboard.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={manualEmailFrom}
              onChange={(e) => setManualEmailFrom(e.target.value)}
              placeholder="From address (e.g. billing@external-audit.net)"
              className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
            />
            <input
              type="text"
              value={manualEmailSubject}
              onChange={(e) => setManualEmailSubject(e.target.value)}
              placeholder="Email Subject (e.g. URGENT: Wire transfer update)"
              className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
            />
          </div>
          <textarea
            value={manualEmailBody}
            onChange={(e) => setManualEmailBody(e.target.value)}
            rows={4}
            placeholder="Paste raw email body, links, or credentials to test DLP & phishing quarantine..."
            className="w-full bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
          />
          <button
            type="submit"
            disabled={busy || (!manualEmailSubject.trim() && !manualEmailBody.trim())}
            className="px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
          >
            Inspect &amp; Digest Email
          </button>
        </form>

        <div className="space-y-2.5">
          <div className="text-sm font-bold text-[#e8eef9]">
            Scanned Emails ({scannedEmails.length})
          </div>
          {scannedEmails.length === 0 ? (
            <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-6 text-center text-xs text-[#7186a2]">
              No emails scanned in this enclave yet. Connect Gmail above or submit an email into the manual sandbox.
            </div>
          ) : (
            scannedEmails.map((em) => (
              <div key={em.id} className="bg-[#101e31] border border-[#243850] rounded-lg p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <strong className="text-sm text-[#e8eef9]">{em.subject}</strong>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${severityPillClasses(em.dlpStatus)}`}>
                    {em.dlpStatus}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[#9fcfff]">
                  From: {em.from} · Provider: {em.provider} · Vault ID: {em.vaultItemId}
                </div>
                <p className="text-xs text-[#8295b0]">{em.snippet}</p>
                {em.dlpFindings?.length > 0 && (
                  <div className="text-[11px] text-[#8be1bd] pt-1">
                    Findings: {em.dlpFindings.join(' · ')}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  function renderFiles() {
    return (
      <div className="space-y-4">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#e8eef9]">Secure Document Intelligence</h3>
          <p className="text-xs text-[#8295b0]">
            Upload PDFs, Word documents (.docx), Excel workbooks (.xlsx), ZIP archives, images (OCR), source code, and
            emails for deep text extraction, SHA-256 deduplication, optional VirusTotal reputation check, and
            persistent enclave storage.
          </p>
          <input
            type="file"
            multiple
            className="w-full bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2.5 text-xs"
            accept=".pdf,.doc,.docx,.txt,.csv,.xlsx,.xls,.json,.xml,.html,.zip,.png,.jpg,.jpeg,.webp,.eml,.env,.js,.ts,.tsx,.py,.go,.java,.rs,.cs"
            onChange={(e) => setFiles(Array.from(e.target.files || []))}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[#8295b0] font-mono tabular-nums">{files.length} file(s) selected</span>
            <button
              disabled={!files.length || busy}
              onClick={uploadFiles}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {busy ? 'Analyzing...' : 'Analyze & Persist Files'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="text-[15px] font-bold text-[#e8eef9]">
            Saved &amp; Analyzed Files ({fileResults.length})
          </div>
          <button
            type="button"
            onClick={refreshPersistedFiles}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2a4b6b] bg-[#142943] text-[#b9e2ff] text-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Saved Files
          </button>
        </div>

        {fileResults.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            {fileResults.map((r, i) => (
              <div key={r.id || i} className="bg-[#101e31] border border-[#243850] rounded-lg p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <strong className="text-sm text-[#e8eef9]">{r.filename || r.title}</strong>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${severityPillClasses(r.dlpStatus || 'CLEAN')}`}>
                      {r.dlpStatus}
                    </span>
                    {r.parser && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#142943] text-[#67c1ff]">
                        {r.parser} · {r.charactersExtracted ?? 0} chars
                      </span>
                    )}
                    {r.duplicate && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#493d20] text-[#f5d58a] border border-[#6e5c31]">
                        DUPLICATE ({r.duplicateOfId})
                      </span>
                    )}
                    {r.threatIntel?.status && (
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${severityPillClasses(r.threatIntel.status)}`}>
                        Intel: {r.threatIntel.status}
                      </span>
                    )}
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1b3048] text-[#9fcfff]">
                      {r.sizeLabel || r.fileSize}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#8295b0]">{r.summary || 'Saved and verified in Vault enclave.'}</p>
                {Array.isArray(r.warnings) && r.warnings.length > 0 && (
                  <div className="text-[11px] font-mono text-[#f5d58a] bg-[#493d20]/40 border border-[#6e5c31] rounded px-2.5 py-1.5">
                    Parser warnings: {r.warnings.join(' · ')}
                  </div>
                )}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-[11px] font-mono text-[#7388a5]">
                    SHA-256: {r.sha256Hash} · Vault ID: {r.id}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadFile(r.id, r.filename || `${r.id}.bin`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-[11px] cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      Download
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRescanFile(r.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-[11px] cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Re-Scan
                    </button>
                    {confirmDeleteFileId === r.id ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteFile(r.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#773449] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Confirm Shred
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFileId(null)}
                          className="px-2 py-1 rounded border border-[#2a4b6b] text-[#8295b0] text-[11px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFileId(r.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#351c26] border border-[#773449] text-[#ff9eae] text-[11px] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Shred
                      </button>
                    )}
                  </div>
                </div>
                <pre className="whitespace-pre-wrap text-[11px] font-mono text-[#9fcfff] bg-[#081321] border border-[#20344e] rounded-lg p-2.5">
                  {JSON.stringify(r.findings || [], null, 2)}
                </pre>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-6 text-center text-xs text-[#7186a2]">
            No files stored in Vault yet. Upload documents or code above to save permanently and analyze them.
          </div>
        )}
      </div>
    );
  }

  function renderPipeline() {
    return (
      <div className="space-y-4">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#e8eef9]">Workflow Designer</h3>
              <p className="text-xs text-[#8295b0] mt-1">
                Configure workflow stages (trigger, security, AI, human approval, processing, notification) and persist
                them to disk in `skyguard-state.json`.
              </p>
            </div>
            <button
              onClick={addNode}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Node
            </button>
          </div>

          <div className="max-w-xl">
            <label className="block text-[11px] font-mono text-[#8398b5] mb-1">PIPELINE NAME</label>
            <input
              value={pipelineName}
              onChange={(e) => setPipelineName(e.target.value)}
              onBlur={(e) => syncPipelineDraftToServer(e.target.value, nodes)}
              className="w-full bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
            />
          </div>

          <div className="flex flex-col gap-3 max-w-3xl">
            {nodes.map((node, index) => (
              <div
                key={node.id}
                className="p-3.5 border border-[#315477] bg-[#11243b] rounded-lg flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <div className="flex-1 space-y-1.5">
                  <div className="text-[11px] font-mono text-[#8295b0]">
                    STEP {index + 1} · {node.type.toUpperCase()}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      className="flex-1 bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none"
                      value={node.name}
                      onChange={(e) => updateNode(node.id, { name: e.target.value })}
                    />
                    <select
                      value={node.type}
                      onChange={(e) => updateNode(node.id, { type: e.target.value })}
                      className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-2.5 py-2 text-xs outline-none"
                    >
                      <option value="trigger">Trigger</option>
                      <option value="security">Security Check</option>
                      <option value="ai">AI Analysis</option>
                      <option value="approval">Human Approval Gate</option>
                      <option value="processing">Processing / Merkle</option>
                      <option value="notification">Notification Event</option>
                    </select>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#8295b0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={node.enabled}
                    onChange={(e) => updateNode(node.id, { enabled: e.target.checked })}
                  />
                  Enabled
                </label>
                <button
                  onClick={() => removeNode(node.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#351c26] border border-[#773449] text-[#ff9eae] text-xs cursor-pointer"
                  aria-label="Remove pipeline node"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            disabled={busy}
            onClick={createPipeline}
            className="px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
          >
            Save Pipeline
          </button>
        </div>

        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#e8eef9]">
            Persisted Pipelines ({savedPipelines.length})
          </h3>
          {savedPipelines.length === 0 ? (
            <div className="text-xs text-[#7186a2]">No saved pipelines yet.</div>
          ) : (
            <div className="space-y-2.5">
              {savedPipelines.map((p) => (
                <div
                  key={p.id}
                  className="bg-[#101e31] border border-[#243850] rounded-lg p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#e8eef9]">{p.name}</div>
                    <div className="text-[11px] font-mono text-[#8295b0]">
                      {p.id} · {p.nodes.filter((n) => n.enabled).length}/{p.nodes.length} stages active · by{' '}
                      {p.createdBy}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#b9e2ff] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(pipelineApprovalMap[p.id])}
                        onChange={(e) => togglePipelineApproval(p.id, e.target.checked)}
                      />
                      Approve execution
                    </label>
                    <button
                      disabled={busy}
                      onClick={() => executePipeline(p)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#087bc4] hover:bg-[#0989db] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Execute Pipeline
                    </button>
                    <button
                      onClick={() => removeSavedPipeline(p.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#351c26] border border-[#773449] text-[#ff9eae] text-xs cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#e8eef9]">
              Pipeline Runs &amp; Human Approval Gates ({pipelineRuns.length})
            </h3>
            <button
              type="button"
              onClick={refreshPipelineRuns}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#2a4b6b] bg-[#142943] text-[#b9e2ff] text-xs cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Runs
            </button>
          </div>

          {pipelineRuns.length === 0 ? (
            <div className="text-xs text-[#7186a2]">
              No pipeline runs recorded yet. Approve and execute a pipeline above to see stage outputs and gate
              controls.
            </div>
          ) : (
            <div className="space-y-3">
              {pipelineRuns.map((run) => (
                <div key={run.id} className="bg-[#101e31] border border-[#243850] rounded-lg p-4 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-sm text-[#e8eef9]">{run.pipelineName}</strong>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${severityPillClasses(
                            run.status === 'ROLLED_BACK'
                              ? 'CRITICAL'
                              : run.status === 'AWAITING_HUMAN_APPROVAL'
                              ? 'MEDIUM'
                              : 'CLEAN'
                          )}`}
                        >
                          {run.status}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[#7388a5] mt-0.5">
                        Run: {run.id} · Initiated by {run.initiatedBy}
                        {run.humanApprovedBy ? ` · Gate approved by ${run.humanApprovedBy}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {run.status === 'AWAITING_HUMAN_APPROVAL' && (
                        <button
                          disabled={busy}
                          onClick={() => approvePipelineRun(run.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#193b34] border border-[#2a5c51] text-[#8be1bd] text-xs font-medium cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approve &amp; Resume
                        </button>
                      )}
                      {run.status !== 'ROLLED_BACK' && (
                        <button
                          disabled={busy}
                          onClick={() => rollbackPipelineRun(run.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#351c26] border border-[#773449] text-[#ff9eae] text-xs cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Rollback
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {run.results.map((step, sIdx) => (
                      <div
                        key={`${run.id}-${step.nodeId}-${sIdx}`}
                        className="bg-[#081321] border border-[#20344e] rounded px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-semibold text-[#e8eef9]">{step.nodeName}</span>{' '}
                          <span className="font-mono text-[10px] text-[#67c1ff]">({step.type})</span>
                          <div className="text-[11px] text-[#8295b0] mt-0.5">{step.summary}</div>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#142943] text-[#9fcfff] self-start sm:self-center">
                          {step.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderIntelligence() {
    return (
      <div className="space-y-4">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#e8eef9]">Application Discovery Engine</h3>
          <p className="text-xs text-[#8295b0]">
            Inspects the real workspace filesystem, TypeScript frontend pages/components, Express API routes, npm
            dependencies, and active integrations on disk.
          </p>
          <button
            disabled={busy}
            onClick={loadApplicationInventory}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] disabled:opacity-45 text-white text-xs font-medium cursor-pointer"
          >
            <Cpu className="w-3.5 h-3.5" />
            {busy ? 'Discovering...' : 'Run Application Inventory'}
          </button>

          {inventoryReport && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <Metric
                label="COMPONENTS DISCOVERED"
                value={String(inventoryReport.componentCount)}
                note="Source files + Express routes"
              />
              <Metric
                label="FRONTEND SOURCE FILES"
                value={String(inventoryReport.summary.sourceFiles)}
                note={`${inventoryReport.summary.pagesCount} pages · ${inventoryReport.summary.componentsCount} components`}
              />
              <Metric
                label="EXPRESS API ROUTES"
                value={String(inventoryReport.summary.apiRoutesCount)}
                note="Extracted live from server.ts"
              />
              <Metric
                label="RUNTIME DEPENDENCIES"
                value={String(inventoryReport.summary.dependenciesCount)}
                note="From package.json"
              />
            </div>
          )}
        </div>

        <div className="text-[15px] font-bold text-[#e8eef9]">Verification Standards</div>
        <div className="flex flex-col gap-2.5">
          {(inventoryReport?.verificationMatrix ||
            ['VERIFIED', 'PARTIALLY VERIFIED', 'UNVERIFIED', 'FAILED', 'NOT CONFIGURED'].map((status) => ({
              component: 'Discovery Pending',
              status,
              evidence: 'Run Application Inventory above to evaluate live repository evidence.',
            }))
          ).map((row, idx) => (
            <div
              key={`${row.component}-${idx}`}
              className="bg-[#101e31] border border-[#243850] rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <div className="text-xs font-semibold text-[#e8eef9]">{row.component}</div>
                <div className="text-[11px] font-mono text-[#8295b0] mt-0.5">{row.evidence}</div>
              </div>
              <span className={`text-[10px] font-mono px-2.5 py-1 rounded-full font-semibold ${severityPillClasses(row.status)}`}>
                {row.status}
              </span>
            </div>
          ))}
        </div>

        {inventoryReport && (
          <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 overflow-x-auto">
            <h3 className="text-sm font-semibold text-[#e8eef9] mb-3">
              Discovered API Endpoints ({inventoryReport.routes.length})
            </h3>
            <table className="w-full border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-[#22354d] text-[#8298b4]">
                  <th className="py-2.5 px-3 text-left font-medium">Method</th>
                  <th className="py-2.5 px-3 text-left font-medium">Route Path</th>
                </tr>
              </thead>
              <tbody>
                {inventoryReport.routes.slice(0, 30).map((r, i) => (
                  <tr key={`${r.method}-${r.path}-${i}`} className="border-b border-[#22354d]/60">
                    <td className="py-2 px-3 text-[#49aaff] font-semibold">{r.method}</td>
                    <td className="py-2 px-3 text-[#e8eef9]">{r.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  function renderIntegrations() {
    return (
      <div className="flex flex-col gap-3">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#e8eef9]">Google Gmail (Google Workspace OAuth)</h3>
            <p className="text-xs text-[#8295b0] mt-1">
              {googleEmail
                ? `Connected as ${googleEmail} (gmail.readonly scope)`
                : 'Client-side OAuth authorization and email security integration'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {renderGoogleSignInButton(googleEmail ? 'Re-Authorize Gmail' : 'Sign in with Google')}
            {gmailTokenPresent && (
              <button
                onClick={handleSyncGmailMessages}
                className="px-3.5 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer"
              >
                Sync Now
              </button>
            )}
          </div>
        </div>

        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#e8eef9]">Microsoft Outlook (.eml / Header Inspection)</h3>
            <p className="text-xs text-[#8295b0] mt-1">
              Upload `.eml` files or paste suspicious message payloads into the Email Protection sandbox.
            </p>
          </div>
          <button
            onClick={() => setPage('email')}
            className="px-4 py-2 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium cursor-pointer"
          >
            Open Email Sandbox
          </button>
        </div>

        {integrations.map((item, i) => (
          <div
            key={item.id || i}
            className="bg-[#0d192a] border border-[#1c3049] rounded-xl px-5 py-3.5 flex items-center justify-between gap-3"
          >
            <div>
              <strong className="text-xs text-[#e8eef9]">{item.name || item.provider}</strong>
              {item.category && (
                <div className="text-[11px] text-[#8295b0]">{item.category}</div>
              )}
            </div>
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-[#1b3048] text-[#9fcfff] uppercase">
              {item.status}
            </span>
          </div>
        ))}
      </div>
    );
  }

  function renderMonitoring() {
    return (
      <div className="space-y-4">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#e8eef9]">System Health</h3>
            <button
              onClick={() => {
                refreshHealth();
                refreshSystemEvents();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#2a4b6b] bg-[#142943] text-[#b9e2ff] text-xs cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
          <pre className="whitespace-pre-wrap text-xs font-mono tabular-nums text-[#9fcfff] bg-[#081321] border border-[#20344e] rounded-lg p-4">
            {JSON.stringify(health, null, 2)}
          </pre>
          <p className="text-xs text-[#8295b0]">
            Live server runtime telemetry: process uptime, memory heap usage, disk persistence verification, and
            real-time state counters.
          </p>
        </div>

        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#e8eef9]">
            Live Enclave Event Stream ({systemEvents.length})
          </h3>
          {systemEvents.length === 0 ? (
            <div className="text-xs text-[#7186a2]">No live system events captured yet.</div>
          ) : (
            <div className="space-y-2 max-h-[380px] overflow-y-auto">
              {systemEvents.slice(0, 30).map((ev) => (
                <div key={ev.id} className="bg-[#101e31] border border-[#243850] rounded-lg p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-[#e8eef9]">{ev.module || ev.type}</span>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${severityPillClasses(ev.severity)}`}>
                      {ev.severity.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-[#8295b0]">{ev.description}</p>
                  <div className="text-[11px] font-mono text-[#7388a5]">
                    {ev.origin} · {ev.status} · {ev.createdAt}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderBusiness() {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Metric
            label="COMPLIANCE FRAMEWORKS"
            value={String(securityState.complianceFrameworks.length)}
            note="Continuously monitored frameworks"
          />
          <Metric
            label="PROTECTED ASSETS"
            value={String(securityState.inventoryAssets.length)}
            note="Registered enterprise assets"
          />
          <Metric
            label="SAVED WORKFLOWS"
            value={String(savedPipelines.length)}
            note="Persisted protection pipelines"
          />
          <Metric
            label="SCANNED EMAILS"
            value={String(scannedEmails.length)}
            note="Gmail & manual .eml checks"
          />
        </div>
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#e8eef9]">Business Intelligence</h3>
          <p className="text-xs text-[#8295b0]">
            Analyze operational performance, uploaded business documents, compliance readiness, workflows, and security
            posture using authorized connected backend data and server-side Gemini AI.
          </p>
          <button
            onClick={() => setPage('assistant')}
            className="px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer"
          >
            Ask AI to Analyze Business
          </button>
        </div>

        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#e8eef9]">Indexed Business Knowledge Search</h3>
              <p className="text-xs text-[#8295b0]">
                Search across extracted PDF, DOCX, XLSX, ZIP, source code, and scanned email content persisted in the
                enclave.
              </p>
            </div>
            {knowledgeResults.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const summaryNames = knowledgeResults
                    .slice(0, 5)
                    .map((r) => `${r.filename} (${r.dlpStatus})`)
                    .join(', ');
                  setPrompt(
                    `Analyze these indexed knowledge matches and summarize key risks or action items: ${summaryNames}`
                  );
                  setPage('assistant');
                }}
                className="px-3.5 py-1.5 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium cursor-pointer"
              >
                Ask AI About Matches
              </button>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runKnowledgeSearch(knowledgeQuery);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={knowledgeQuery}
              onChange={(e) => setKnowledgeQuery(e.target.value)}
              placeholder="Search keywords across uploaded files, resumes, invoices, and emails..."
              className="flex-1 bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-2 text-xs outline-none focus:border-[#35aaff]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              Search Knowledge
            </button>
          </form>

          {knowledgeResults.length === 0 ? (
            <div className="text-xs text-[#7186a2]">No matching knowledge records found.</div>
          ) : (
            <div className="space-y-2">
              {knowledgeResults.map((kr) => (
                <div key={`${kr.kind}-${kr.id}`} className="bg-[#101e31] border border-[#243850] rounded-lg p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-[#e8eef9]">{kr.filename || kr.title}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#142943] text-[#67c1ff]">
                        {kr.kind}
                      </span>
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${severityPillClasses(kr.dlpStatus)}`}>
                        {kr.dlpStatus}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[#8295b0]">{kr.snippet}</p>
                  <div className="text-[11px] font-mono text-[#7388a5]">
                    Ref: {kr.sha256Hash?.slice(0, 16)}... · Match score: {kr.score}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderReports() {
    return (
      <div className="space-y-4">
        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#e8eef9]">Security &amp; Business Reports</h3>
          <p className="text-xs text-[#8295b0]">
            Generate downloadable JSON audit snapshots directly from verified backend findings, scanned emails, saved
            workflows, and full enclave state backups.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              onClick={refreshFindings}
              className="px-4 py-2 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium cursor-pointer"
            >
              Refresh Findings
            </button>
            <button
              onClick={exportJsonReport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Current Data (.json)
            </button>
            <button
              onClick={downloadRecoverySnapshot}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#2a4b6b] bg-[#142943] hover:bg-[#1a3454] text-[#b9e2ff] text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download Recovery Snapshot
            </button>
          </div>
        </div>

        <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#e8eef9]">
              Tamper-Evident Audit Trail ({auditLogs.length})
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                refreshAuditLogs(auditSearch);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter action, user, entity..."
                className="bg-[#081321] border border-[#263c57] text-[#eaf3ff] rounded-lg px-3 py-1.5 text-xs outline-none focus:border-[#35aaff]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg border border-[#2a4b6b] bg-[#142943] text-[#b9e2ff] text-xs cursor-pointer"
              >
                Filter
              </button>
            </form>
          </div>
          {auditLogs.length === 0 ? (
            <div className="text-xs text-[#7186a2]">No audit log entries match the current filter.</div>
          ) : (
            <div className="overflow-x-auto max-h-[380px]">
              <table className="w-full border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-[#22354d] text-[#8298b4]">
                    <th className="py-2 px-2.5 text-left font-medium">Action</th>
                    <th className="py-2 px-2.5 text-left font-medium">Actor</th>
                    <th className="py-2 px-2.5 text-left font-medium">Entity</th>
                    <th className="py-2 px-2.5 text-left font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.slice(0, 50).map((log) => (
                    <tr key={log.id} className="border-b border-[#22354d]/60">
                      <td className="py-2 px-2.5 text-[#67c1ff]">{log.action}</td>
                      <td className="py-2 px-2.5 text-[#e8eef9]">{log.userId}</td>
                      <td className="py-2 px-2.5 text-[#8295b0]">
                        {log.entity} ({log.entityId})
                      </td>
                      <td className="py-2 px-2.5 text-[#7388a5]">{log.createdAt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderSettings() {
    return (
      <div className="bg-[#0d192a] border border-[#1c3049] rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#e8eef9]">Security Configuration</h3>
        <p className="text-xs text-[#8295b0]">
          Bearer token authentication, scrypt password hashing, enclave disk persistence, and server-side Gemini API key
          isolation are enforced by the Express backend.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono pt-1">
          <div className="bg-[#081321] border border-[#20344e] rounded-lg p-3">
            <div className="text-[#8295b0]">Disk State Persistence</div>
            <div className="text-[#8be1bd] mt-1">
              {health?.diskPersistence ? 'ACTIVE (data/skyguard-state.json)' : 'CHECKING'}
            </div>
          </div>
          <div className="bg-[#081321] border border-[#20344e] rounded-lg p-3">
            <div className="text-[#8295b0]">Google Workspace OAuth Config</div>
            <div className="text-[#8be1bd] mt-1">
              {health?.gmailOAuthConfigured ? 'CONFIGURED (gmail.readonly)' : 'NOT CONFIGURED'}
            </div>
          </div>
          <div className="bg-[#081321] border border-[#20344e] rounded-lg p-3">
            <div className="text-[#8295b0]">Server-Side Gemini AI Provider</div>
            <div className="text-[#9fcfff] mt-1">
              {health?.geminiConfigured ? 'CONFIGURED (gemini-4-hydrogen)' : 'NOT CONFIGURED'}
            </div>
          </div>
          <div className="bg-[#081321] border border-[#20344e] rounded-lg p-3">
            <div className="text-[#8295b0]">Google OAuth Token Storage</div>
            <div className="text-[#8be1bd] mt-1">STRICT MEMORY ONLY</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            onClick={refreshHealth}
            className="px-4 py-2 rounded-lg border border-[#2a4b6b] bg-[#142943] text-[#b9e2ff] text-xs font-medium cursor-pointer"
          >
            Check Backend
          </button>
          <button
            onClick={downloadRecoverySnapshot}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#087bc4] hover:bg-[#0989db] text-white text-xs font-medium cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Recovery Backup
          </button>
        </div>
      </div>
    );
  }

  const pageInfo: Record<Page, { title: string; description: string }> = {
    command: {
      title: 'Executive Command Center',
      description: 'Business protection, intelligence, and operational oversight.',
    },
    assistant: {
      title: 'AI Business Assistant',
      description: 'Server-side Gemini business and security operations assistant.',
    },
    email: {
      title: 'Email Protection Center',
      description: 'Authorize Gmail or inspect suspicious messages with DLP quarantine.',
    },
    threats: {
      title: 'Threat Intelligence',
      description: 'Investigate verified security findings and emerging threats.',
    },
    files: {
      title: 'File Intelligence',
      description: 'Upload, save permanently, analyze, and digest business documents and code.',
    },
    intelligence: {
      title: 'Application Intelligence',
      description: 'Discover application architecture, dependencies, and API routes.',
    },
    pipelines: {
      title: 'Automated Pipeline Builder',
      description: 'Design, inspect, and persist business protection workflows.',
    },
    business: {
      title: 'Business Intelligence',
      description: 'Understand operations and prioritize business improvements.',
    },
    monitoring: {
      title: 'System Health Monitoring',
      description: 'Inspect live service health and connected infrastructure.',
    },
    reports: {
      title: 'Reports & Analytics',
      description: 'Export verified findings and operational snapshots.',
    },
    integrations: {
      title: 'Integrations & Connections',
      description: 'Authorize and manage Google Workspace and security connectors.',
    },
    settings: {
      title: 'Settings & Security',
      description: 'Verify backend security posture and storage guarantees.',
    },
  };

  function renderPage() {
    switch (page) {
      case 'command':
        return renderCommand();
      case 'assistant':
        return renderAssistant();
      case 'email':
        return renderEmailProtection();
      case 'threats':
        return renderThreats();
      case 'files':
        return renderFiles();
      case 'intelligence':
        return renderIntelligence();
      case 'pipelines':
        return renderPipeline();
      case 'business':
        return renderBusiness();
      case 'monitoring':
        return renderMonitoring();
      case 'reports':
        return renderReports();
      case 'integrations':
        return renderIntegrations();
      case 'settings':
        return renderSettings();
      default:
        return renderCommand();
    }
  }

  return (
    <div className="bg-[#080e19] text-[#e8eef9] rounded-2xl border border-[#1c2b42] overflow-hidden flex flex-col md:flex-row min-h-[760px]">
      {/* Dark Command Sidebar */}
      <aside
        className={`bg-[#0b1423] border-b md:border-b-0 md:border-r border-[#1c2b42] p-3.5 flex flex-col shrink-0 transition-all ${
          collapsed ? 'md:w-[74px]' : 'md:w-[248px]'
        }`}
      >
        <div className="px-2.5 pt-1 pb-3 flex items-center justify-between">
          {!collapsed && (
            <div>
              <div className="text-lg font-extrabold tracking-widest text-white">
                SKY<span className="text-[#35aaff]">GUARD</span>
              </div>
              <div className="text-[9px] font-mono tracking-[0.18em] text-[#7086a4] mt-0.5">
                BUSINESS PROTECTION INTEL
              </div>
            </div>
          )}
          <button
            onClick={() => {
              const next = !collapsed;
              setCollapsed(next);
              skyguardRequest('/workspace-state', {
                method: 'PUT',
                body: JSON.stringify({ sidebarCollapsed: next }),
              }).catch(() => {});
            }}
            className="p-1.5 rounded-lg border border-[#25405d] bg-[#102138] text-[#91a4c0] hover:text-white cursor-pointer"
            title={collapsed ? 'Expand Navigation' : 'Collapse Navigation'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="grid grid-cols-2 sm:grid-cols-3 md:flex md:flex-col gap-1">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setPage(item.id)}
                title={item.label}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#142945] text-[#55b8ff]'
                    : 'text-[#91a4c0] hover:bg-[#142945]/60 hover:text-[#e8eef9]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="hidden md:block mt-auto border-t border-[#203047] pt-4 px-2 text-[11px] text-[#7f91ac]">
            <div className="font-mono font-semibold text-[#91a4c0]">SKYGUARD ENTERPRISE</div>
            <div className="mt-1">Business first. Security always.</div>
          </div>
        )}
      </aside>

      {/* Main Intelligence Viewport */}
      <section className="flex-1 min-w-0 p-5 sm:p-7 flex flex-col">
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-[#1c2b42]/80">
          <div>
            <div className="text-[10px] font-mono tracking-[0.2em] text-[#49aaff] uppercase">
              SKYGUARD / ENTERPRISE INTELLIGENCE
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white mt-1">{pageInfo[page].title}</h1>
            <p className="text-xs text-[#8295b0] mt-0.5">{pageInfo[page].description}</p>
          </div>
          <div className="self-start sm:self-center inline-flex items-center gap-2 border border-[#25405d] bg-[#102138] rounded-full px-3.5 py-1.5 text-[11px] font-mono text-[#67c1ff]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{health?.status || 'CHECKING'}</span>
          </div>
        </header>

        {error && (
          <div className="mt-4 rounded-xl bg-[#351c26] border border-[#773449] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#ff9eae]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError('')} className="p-1 hover:text-white cursor-pointer" aria-label="Dismiss error">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {notice && (
          <div className="mt-4 rounded-xl bg-[#193b34] border border-[#2a5c51] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#8be1bd]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
            <button onClick={() => setNotice('')} className="p-1 hover:text-white cursor-pointer" aria-label="Dismiss notice">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="mt-4 flex-1">{renderPage()}</div>

        <footer className="text-[#7388a5] text-[11px] font-mono mt-6 pt-4 border-t border-[#1c2b42]/60">
          SkyGuard · Evidence-based business protection · Authorized operations only
        </footer>
      </section>
    </div>
  );
}

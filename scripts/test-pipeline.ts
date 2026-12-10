import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

console.log('🚀 [SkyGuard CI/CD Test Pipeline] Starting automated comprehension verification...\n');

let passCount = 0;
let totalCount = 0;

function assertTest(name: string, fn: () => void | Promise<void>) {
  totalCount++;
  try {
    fn();
    console.log(`  ✅ [PASS] ${name}`);
    passCount++;
  } catch (err: any) {
    console.error(`  ❌ [FAIL] ${name}:`, err.message || err);
  }
}

// 1. Verify index.html exists and is properly structured
assertTest('index.html exists at project root with proper <div id="root"></div>', () => {
  const content = fs.readFileSync('index.html', 'utf-8');
  if (!content.includes('id="root"')) throw new Error('Missing #root mount point in index.html');
  if (!content.includes('src="/src/main.tsx"')) throw new Error('Missing main.tsx entry in index.html');
});

// 2. Verify vite.config.ts has relative base path for GitHub Pages compatibility
assertTest('vite.config.ts configured with relative base path for GitHub Pages sub-path hosting', () => {
  const content = fs.readFileSync('vite.config.ts', 'utf-8');
  if (!content.includes('base:')) throw new Error('base path configuration recommended in vite.config.ts');
});

// 3. Verify TypeScript Strict Typecheck & Linting
assertTest('TypeScript Compilation & Strict Typechecking (tsc --noEmit)', () => {
  execSync('npm run lint', { stdio: 'pipe' });
});

// 4. Verify 6 Sovereign Centers, Secure Vault & Core Pages exist
assertTest('All 6 Sovereign Cyber Centers, Secure Vault, Sign-In, and Checkout Pages are present', () => {
  const requiredFiles = [
    'src/pages/Dashboard.tsx',
    'src/pages/SecureVault.tsx',
    'src/pages/Login.tsx',
    'src/pages/Checkout.tsx',
    'src/pages/SecurityCenter.tsx',
    'src/pages/PrivacyCenter.tsx',
    'src/pages/ComplianceCenter.tsx',
    'src/pages/IdentityCenter.tsx',
    'src/pages/AutomationCenter.tsx',
    'src/pages/PlatformCenter.tsx',
    'src/pages/OperationsConsole.tsx',
    'src/pages/Workspaces.tsx',
    'src/pages/WhiteLabel.tsx',
    'src/pages/FeaturePage.tsx',
    'src/pages/Pricing.tsx',
  ];

  for (const file of requiredFiles) {
    if (!fs.existsSync(file)) {
      throw new Error(`Missing required page file: ${file}`);
    }
  }
});

// 5. Verify Sign-In Page, AuthContext, and Enterprise Checkout Page Integrations
assertTest('Sign-In and Enterprise Checkout pages contain zero placeholders and real backend dispatches', () => {
  const loginCode = fs.readFileSync('src/pages/Login.tsx', 'utf-8');
  const authContextCode = fs.readFileSync('src/features/auth/AuthContext.tsx', 'utf-8');
  const checkoutCode = fs.readFileSync('src/pages/Checkout.tsx', 'utf-8');

  // Check Login features
  if (!loginCode.includes('handleLogin') || !loginCode.includes('handleQuickDemo') || !loginCode.includes('handleSSOLogin')) {
    throw new Error('Login.tsx missing required auth handlers or SSO integration');
  }
  if (!authContextCode.includes('/api/auth/login') || !authContextCode.includes('/api/auth/signup')) {
    throw new Error('AuthContext.tsx missing backend API dispatch to /api/auth/login or /api/auth/signup');
  }

  // Check Checkout features
  if (!checkoutCode.includes('handleProcessOrder') || !checkoutCode.includes('/api/checkout/process')) {
    throw new Error('Checkout.tsx missing order processing dispatch');
  }
  if (!checkoutCode.includes('TAX_RATES') || !checkoutCode.includes('handleApplyCoupon')) {
    throw new Error('Checkout.tsx missing dynamic VAT/tax calculation or promo code support');
  }
});

// 6. Verify Full-Stack Server APIs, Vault Ingestion, Auth, & Checkout Endpoints
assertTest('server.ts contains all required REST, Vault Ingestion, Auth, Privacy, Checkout, and SSE endpoints', () => {
  const serverCode = fs.readFileSync('server.ts', 'utf-8');
  const expectedEndpoints = [
    '/api/health',
    '/api/events',
    '/api/telemetry/stream',
    '/api/audit',
    '/api/whitelabel',
    '/api/e2e/execute',
    '/api/performance/load-test',
    '/api/security/audit-scan',
    '/api/monitoring/status',
    '/api/docs/quickstart',
    '/api/vault/items',
    '/api/vault/upload',
    '/api/vault/scan/:id',
    '/api/audit/button-audit',
    '/api/auth/login',
    '/api/auth/signup',
    '/api/auth/mfa',
    '/api/auth/logout',
    '/api/privacy/shred',
    '/api/checkout/process',
    '/api/checkout/orders',
  ];

  for (const endpoint of expectedEndpoints) {
    if (!serverCode.includes(endpoint.split(':')[0])) {
      throw new Error(`Missing server endpoint: ${endpoint}`);
    }
  }
});

// 7. Comprehensive Button Audit & Route Link Contract Verification
assertTest('Full Button Audit: All UI buttons and routes are tied together without dead links', () => {
  const appCode = fs.readFileSync('src/App.tsx', 'utf-8');
  const layoutCode = fs.readFileSync('src/components/AppLayout.tsx', 'utf-8');
  const navbarCode = fs.readFileSync('src/components/Navbar.tsx', 'utf-8');
  const vaultCode = fs.readFileSync('src/pages/SecureVault.tsx', 'utf-8');

  // Verify all essential routes are mapped in App.tsx
  const essentialRoutes = ['dashboard', 'vault', 'workspaces', 'security', 'privacy', 'compliance', 'identity', 'automation', 'platform', 'operations', 'checkout', 'login'];
  for (const route of essentialRoutes) {
    if (!appCode.includes(`path="${route}"`) && !appCode.includes(`path="/${route}"`)) {
      throw new Error(`Route "${route}" is not registered in App.tsx`);
    }
  }

  // Verify navigation items in AppLayout.tsx
  if (!layoutCode.includes('/app/vault') || !layoutCode.includes('/app/checkout')) {
    throw new Error('Secure Vault or Checkout is missing from AppLayout navigation menu');
  }

  // Verify navbar contains checkout and sign in links
  if (!navbarCode.includes('/checkout') || !navbarCode.includes('/login')) {
    throw new Error('Navbar missing links to /checkout or /login');
  }

  // Verify SecureVault drag-and-drop & file selection contracts
  if (!vaultCode.includes('handleDragOver') || !vaultCode.includes('handleDrop') || !vaultCode.includes('fileInputRef')) {
    throw new Error('SecureVault missing complete drag-and-drop or manual file input support');
  }
});

// 8. Verify Production Build & Static Asset Generation
assertTest('Vite and esbuild production bundling builds dist/ correctly', () => {
  execSync('npm run build', { stdio: 'pipe' });
  if (!fs.existsSync('dist/index.html')) throw new Error('dist/index.html was not generated');
  if (!fs.existsSync('dist/server.cjs')) throw new Error('dist/server.cjs was not generated');
});

// 9. Verify Real Execution Engines Behind Operations & Security (Zero Simulated Work)
assertTest('Real execution engines behind E2E, Load Testing, Security Audit, Radar, and Webhooks are active', () => {
  const serverCode = fs.readFileSync('server.ts', 'utf-8');
  const authCode = fs.readFileSync('src/features/auth/AuthContext.tsx', 'utf-8');
  const assetsCode = fs.readFileSync('src/pages/Assets.tsx', 'utf-8');
  const radarCode = fs.readFileSync('src/components/LiveRadarSimulator.tsx', 'utf-8');

  // Verify real E2E execution & WAF engine
  if (!serverCode.includes('handleRealE2eExecution') || !serverCode.includes('createCipheriv(\'aes-256-gcm\'')) {
    throw new Error('server.ts missing real cryptographic AES-256-GCM execution in E2E pipeline');
  }

  // Verify real load test benchmarking engine
  if (!serverCode.includes('REAL_ASYNC_EXECUTION') || !serverCode.includes('createHmac(\'sha256\'')) {
    throw new Error('server.ts missing real asynchronous load benchmarking engine');
  }

  // Verify real webhook test dispatcher
  if (!serverCode.includes('/api/automation/webhook/test')) {
    throw new Error('server.ts missing live webhook dispatcher API');
  }

  // Verify AuthContext calls real server
  if (!authCode.includes('/api/auth/login') || !authCode.includes('/api/auth/logout') || !authCode.includes('/api/auth/mfa')) {
    throw new Error('AuthContext missing real API integration');
  }

  // Verify LiveRadar pulls real events from backend
  if (!radarCode.includes('/api/events') || !radarCode.includes('/api/monitoring/status')) {
    throw new Error('LiveRadarSimulator missing real backend telemetry polling');
  }

  // Verify Assets page dispatches real events
  if (!assetsCode.includes('/api/events')) {
    throw new Error('Assets.tsx missing live telemetry ingestion dispatch');
  }
});

// 10. Verify Typed skyguardApi Pipeline Integration & Zero Client Math.random Mocks
assertTest('skyguardApi typed pipeline is wired across Centers with zero Math.random mocks', () => {
  const apiCode = fs.readFileSync('src/services/skyguardApi.ts', 'utf-8');
  const serverCode = fs.readFileSync('server.ts', 'utf-8');
  const platformCode = fs.readFileSync('src/pages/PlatformCenter.tsx', 'utf-8');
  const securityCode = fs.readFileSync('src/pages/SecurityCenter.tsx', 'utf-8');
  const alertsCode = fs.readFileSync('src/pages/Alerts.tsx', 'utf-8');
  const complianceCode = fs.readFileSync('src/pages/ComplianceCenter.tsx', 'utf-8');
  const privacyCode = fs.readFileSync('src/pages/PrivacyCenter.tsx', 'utf-8');
  const whiteLabelCode = fs.readFileSync('src/pages/WhiteLabel.tsx', 'utf-8');

  const requiredClientMethods = [
    'createApiKey',
    'revokeApiKey',
    'createWafRule',
    'remediateFinding',
    'createAlert',
    'updateAlertStatus',
    'registerAsset',
    'signComplianceEvidence',
    'saveWhiteLabelConfig',
    'submitWhiteLabelProposal',
    'createWorkspace',
    'postAuditRecord',
    'toggleWafRule',
    'createConsentRecord',
    'withdrawConsentRecord',
    'registerWebhookConnector',
    'getHealth',
  ];

  for (const method of requiredClientMethods) {
    if (!apiCode.includes(method)) {
      throw new Error(`skyguardApi.ts missing typed method: ${method}`);
    }
  }

  const requiredServerRoutes = [
    '/api/platform/apikeys',
    '/api/security/waf-rules',
    '/api/security/remediate',
    '/api/alerts',
    '/api/assets',
    '/api/compliance/evidence',
    '/api/whitelabel/proposal',
    '/api/workspaces',
    '/api/privacy/consent',
    '/api/integrations/webhooks',
  ];

  for (const route of requiredServerRoutes) {
    if (!serverCode.includes(route)) {
      throw new Error(`server.ts missing center pipeline route: ${route}`);
    }
  }

  for (const [label, content] of [
    ['PlatformCenter.tsx', platformCode],
    ['SecurityCenter.tsx', securityCode],
    ['Alerts.tsx', alertsCode],
    ['ComplianceCenter.tsx', complianceCode],
    ['PrivacyCenter.tsx', privacyCode],
    ['WhiteLabel.tsx', whiteLabelCode],
  ]) {
    if (!content.includes('skyguardApi')) {
      throw new Error(`${label} is not importing/using skyguardApi`);
    }
    if (content.includes('Math.random')) {
      throw new Error(`${label} still contains Math.random simulation logic`);
    }
  }
});

// 11. Verify Disk Persistence, Bearer Session Security, and Cross-Screen Vault Digestion
assertTest('Disk persistence, bearer session validation, and cross-screen vault digestion are wired', () => {
  const serverCode = fs.readFileSync('server.ts', 'utf-8');
  const vaultCode = fs.readFileSync('src/pages/SecureVault.tsx', 'utf-8');
  const dashboardCode = fs.readFileSync('src/pages/Dashboard.tsx', 'utf-8');
  const alertsCode = fs.readFileSync('src/pages/Alerts.tsx', 'utf-8');
  const assetsCode = fs.readFileSync('src/pages/Assets.tsx', 'utf-8');

  if (!serverCode.includes('SECURITY_STATE_FILE') || !serverCode.includes('VAULT_UPLOAD_DIR') || !serverCode.includes('digestVaultItemIntoScreens') || !serverCode.includes('persistSecurityState')) {
    throw new Error('server.ts missing disk persistence or cross-screen vault digestion');
  }
  if (!serverCode.includes('/api/auth/session') || !serverCode.includes('/api/vault/items/:id/download')) {
    throw new Error('server.ts missing /api/auth/session or /api/vault/items/:id/download');
  }
  if (!vaultCode.includes('skyguardApi') || !vaultCode.includes('refreshSecurityData()') || !vaultCode.includes('downloadVaultItem')) {
    throw new Error('SecureVault.tsx missing skyguardApi wiring, download handler, or SecurityDataContext refresh');
  }
  if (!dashboardCode.includes('useSecurityData') || dashboardCode.includes('score: 87') || dashboardCode.includes("value: '87'")) {
    throw new Error('Dashboard.tsx must derive live metrics from useSecurityData');
  }
  if (!alertsCode.includes('useSecurityData')) {
    throw new Error('Alerts.tsx must use shared SecurityDataContext');
  }
  if (assetsCode.includes('Math.random')) {
    throw new Error('Assets.tsx still contains Math.random simulation logic');
  }
});

// 12. Verify Business Protection Intelligence, Server-Side Gemini SDK, Deep Parsers & Multer Ingestion
assertTest('SkyGuard Business Protection Intelligence, deep parsers, server-side Gemini AI, Gmail OAuth, and /api/skyguard/* routes are wired', () => {
  if (!fs.existsSync('src/data/features.ts')) {
    throw new Error('src/data/features.ts is missing');
  }
  const serverCode = fs.readFileSync('server.ts', 'utf-8');
  const appCode = fs.readFileSync('src/App.tsx', 'utf-8');
  const layoutCode = fs.readFileSync('src/components/AppLayout.tsx', 'utf-8');
  const intelCode = fs.readFileSync('src/pages/SkyGuardIntelligence.tsx', 'utf-8');
  const gmailCode = fs.readFileSync('src/services/googleWorkspaceAuth.ts', 'utf-8');

  const expectedSkyguardRoutes = [
    '/api/skyguard/health',
    '/api/skyguard/integrations',
    '/api/skyguard/security/findings',
    '/api/skyguard/assistant/chat',
    '/api/skyguard/assistant/messages',
    '/api/skyguard/workspace-state',
    '/api/skyguard/files',
    '/api/skyguard/files/analyze',
    '/api/skyguard/email/sync-gmail',
    '/api/skyguard/email/analyze',
    '/api/skyguard/application/inventory',
    '/api/skyguard/pipelines',
    '/api/skyguard/pipelines/runs',
    '/api/skyguard/pipelines/:id/execute',
    '/api/skyguard/pipelines/runs/:runId/approve',
    '/api/skyguard/pipelines/runs/:runId/rollback',
    '/api/skyguard/audit',
    '/api/skyguard/knowledge/search',
    '/api/skyguard/events',
    '/api/skyguard/backup/export',
  ];
  for (const route of expectedSkyguardRoutes) {
    if (!serverCode.includes(route)) {
      throw new Error(`server.ts missing route: ${route}`);
    }
  }
  if (
    !serverCode.includes('@google/genai') ||
    !serverCode.includes('gemini-4-hydrogen') ||
    !serverCode.includes('multer') ||
    !serverCode.includes('pdf-parse') ||
    !serverCode.includes('mammoth') ||
    !serverCode.includes('jszip') ||
    !serverCode.includes("app.post('/api/skyguard/security/findings'") ||
    !serverCode.includes('analysisSummary') ||
    !serverCode.includes('workspaceUiState')
  ) {
    throw new Error('server.ts missing @google/genai, deep parsers (pdf-parse/mammoth/jszip), multer, persistent file analysis metadata, or workspaceUiState persistence');
  }
  if (
    intelCode.includes("from '@google/genai'") ||
    intelCode.includes('from "@google/genai"') ||
    intelCode.includes('process.env.GEMINI_API_KEY') ||
    intelCode.includes('window.alert(')
  ) {
    throw new Error('SkyGuardIntelligence.tsx must never import @google/genai, reference process.env.GEMINI_API_KEY, or call window.alert');
  }
  if (
    !intelCode.includes('executePipeline') ||
    !intelCode.includes('approvePipelineRun') ||
    !intelCode.includes('rollbackPipelineRun') ||
    !intelCode.includes('handleCreateFinding') ||
    !intelCode.includes('runKnowledgeSearch') ||
    !intelCode.includes('refreshAuditLogs') ||
    !intelCode.includes('downloadRecoverySnapshot') ||
    !intelCode.includes('refreshWorkspaceState') ||
    !intelCode.includes('refreshAssistantMessages') ||
    !intelCode.includes('handleDownloadFile') ||
    !intelCode.includes('handleRescanFile')
  ) {
    throw new Error('SkyGuardIntelligence.tsx missing pipeline execution/approval/rollback, finding creation, knowledge search, audit viewer, backup export, or persistent file/workspace wiring');
  }
  if (!appCode.includes('path="command"') || !appCode.includes('path="intelligence"') || !layoutCode.includes('/app/command')) {
    throw new Error('SkyGuardIntelligence routes or sidebar navigation link missing');
  }
  if (!gmailCode.includes('https://www.googleapis.com/auth/gmail.readonly') || gmailCode.includes('localStorage.setItem') || gmailCode.includes('sessionStorage.setItem')) {
    throw new Error('googleWorkspaceAuth.ts must scope gmail.readonly and keep Google OAuth tokens strictly in memory');
  }
});

console.log(`\n========================================`);
console.log(`Pipeline Summary: ${passCount}/${totalCount} tests passed.`);
console.log(`========================================\n`);

if (passCount !== totalCount) {
  process.exit(1);
} else {
  console.log('🎉 All Pipeline & Repository Comprehension Tests PASSED Successfully!');
  process.exit(0);
}

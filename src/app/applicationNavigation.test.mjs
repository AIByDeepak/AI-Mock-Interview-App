import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const sourceText = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
const providerSettingsText = readFileSync(new URL("./AiProviderSettings.tsx", import.meta.url), "utf8");
const providerStatusModelText = readFileSync(new URL("./providerStatusModel.mjs", import.meta.url), "utf8");
const source = ts.createSourceFile("page.tsx", sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function nodesMatching(predicate) {
  const matches = [];
  const visit = (node) => {
    if (predicate(node)) matches.push(node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return matches;
}

function pageNames() {
  const declaration = nodesMatching((node) => ts.isTypeAliasDeclaration(node) && node.name.text === "Page")[0];
  assert.ok(declaration && ts.isUnionTypeNode(declaration.type), "Page must remain a string-literal union");
  return new Set(declaration.type.types.filter(ts.isLiteralTypeNode).map((member) => {
    assert.ok(ts.isStringLiteral(member.literal), "Page members must be string literals");
    return member.literal.text;
  }));
}

function renderedPageNames() {
  return new Set(nodesMatching((node) => ts.isBinaryExpression(node)
    && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
    && node.left.getText(source) === "page"
    && ts.isStringLiteral(node.right)).map((node) => node.right.text));
}

function navigationTargets() {
  const targets = new Set(nodesMatching((node) => ts.isCallExpression(node)
    && node.expression.getText(source) === "setPage"
    && node.arguments[0]
    && ts.isStringLiteral(node.arguments[0])).map((node) => node.arguments[0].text));
  // Primary navigation buttons are created from a typed label array.
  for (const node of nodesMatching((candidate) => ts.isPropertyAssignment(candidate)
    && candidate.name.getText(source) === "label"
    && ts.isStringLiteral(candidate.initializer))) {
    targets.add(node.initializer.text);
  }
  return targets;
}

test("every declared application page has a rendered view and a navigation path", () => {
  const pages = pageNames();
  const rendered = renderedPageNames();
  const navigable = navigationTargets();

  assert.deepEqual([...pages].filter((page) => !rendered.has(page)), [], "declared pages without a render branch");
  assert.deepEqual([...pages].filter((page) => !navigable.has(page)), [], "declared pages without a navigation target");
  assert.deepEqual([...rendered].filter((page) => !pages.has(page)), [], "render branches not represented in the Page type");
  assert.deepEqual([...navigable].filter((page) => !pages.has(page)), [], "navigation targets not represented in the Page type");
});

test("navigation handlers close the mobile menu and leave the interview room", () => {
  const source = sourceText.replaceAll(/\s+/g, "");
  assert.match(source, /setPage\(label\);setStarted\(false\);setNavOpen\(false\)/);
  for (const target of ["AIProviders&APIKeys", "PlatformMonitoring", "AISkills", "CodingStudio", "DesignWorkshop"]) {
    assert.ok(source.includes(`setPage("${target}");setStarted(false);setNavOpen(false)`), `${target} navigation must reset room and menu state`);
  }
});

test("large interview and workspace modules are split behind dynamic imports", () => {
  const compact = sourceText.replaceAll(/\s+/g, "");
  for (const moduleName of ["InterviewDeviceSetup", "InterviewVoiceControls", "LiveKitVoiceSession", "ResumeStudio", "AnalyticsStudio", "LearningPathStudio", "CodingStudio", "DesignWorkshop", "PrivacyStudio"]) {
    assert.ok(compact.includes(`dynamic(()=>import("./${moduleName}")`), `${moduleName} should load on demand`);
  }
});

test("monitoring navigation and view remain guarded by the ADMIN role", () => {
  const source = sourceText.replaceAll(/\s+/g, "");
  assert.ok(source.includes('authRole==="ADMIN"&&<>'), "admin navigation should only render for administrators");
  assert.ok(source.includes('page==="PlatformMonitoring"&&authRole==="ADMIN"'), "admin monitoring view should independently enforce the role guard");
});

test("failed AI opening questions can be retried on the saved session", () => {
  const compact = sourceText.replaceAll(/\s+/g, "");
  assert.match(compact, /asyncfunctionretryOpeningQuestion\(\).*requestOpeningQuestion\(sessionId\)/);
  assert.ok(compact.includes('sessionId&&aiConfigured&&!aiReply&&notice'), "retry should appear only when a session has no opening reply");
  assert.ok(compact.includes('Retryopeningquestion'), "the interview room should expose a retry control");
  assert.ok(compact.includes('requestAuthenticatedJson(fetch,`${API_BASE}/api/interview/start`'), "retry should use the bounded idempotent opening endpoint");
});

test("the interview room opens only after session creation and retains setup on create failure", () => {
  const compact = sourceText.replaceAll(/\s+/g, "");
  const start = compact.slice(compact.indexOf("asyncfunctionbegin("), compact.indexOf("asyncfunctionchangeInterviewLanguage("));
  assert.ok(start.indexOf('requestAuthenticatedJson(fetch,`${API_BASE}/api/sessions`') < start.indexOf("requireCreatedInterviewSessionId(payload)"));
  assert.ok(start.indexOf("requireCreatedInterviewSessionId(payload)") < start.indexOf("setStarted(true)"), "a validated server id must precede room entry");
  assert.ok(start.indexOf("setSessionId(createdSessionId)") < start.indexOf("requestOpeningQuestion(createdSessionId"), "the saved session id is retained before requesting AI inference");
  assert.ok(start.includes("setStarted(false);setDialog(true)"), "session creation failure returns the user to configured setup");
  assert.ok(start.includes("signal:request.signal"), "the create request is canceled on navigation or account change");
  assert.ok(compact.includes("asyncfunctionretryOpeningQuestion(){") && compact.includes("requestOpeningQuestion(sessionId)"), "opening retry reuses the saved session instead of creating another one");
  assert.ok(compact.includes("onSessionRejected={handleSessionRejected}"), "Resume Studio handles rejected sessions consistently");
});

test("interview and history requests use explicit deadlines and auth rejection handling", () => {
  const compact = sourceText.replaceAll(/\s+/g, "");
  assert.ok(compact.includes("sessionRejectedFor(requestToken),75_000"), "opening question inference has a 75-second deadline");
  assert.ok(compact.includes("sessionRejectedFor(requestToken),30_000"), "session creation has a 30-second deadline");
  assert.ok(compact.includes("},onRejected,12_000)"), "candidate/interviewer saves and interview finish have 12-second deadlines");
  assert.ok(compact.includes("},onRejected,75_000)"), "AI follow-up has a 75-second deadline");
  assert.ok(compact.includes("sessionRejectedFor(accessToken),12_000"), "history pages have 12-second deadlines and expire rejected sessions");
  assert.ok(compact.includes("sessionRejectedFor(token),12_000"), "transcript loading has a 12-second deadline and expires rejected sessions");
  assert.ok(compact.includes("signal:request.signal"), "session creation keeps its navigation/account cancellation signal");
  assert.ok(compact.includes("signal:controller.signal"), "history requests keep their external cancellation signals");
});

test("one-time bootstrap uses a latest callback ref for history loading without unstable effect dependencies", () => {
  assert.match(sourceText, /loadInitialHistoryRef\.current = loadInitialHistory/);
  assert.match(sourceText, /await loadInitialHistoryRef\.current\(savedToken\)/);
  const bootstrap = sourceText.match(/useEffect\(\(\) => \{\s*let cancelled = false;\s*const preferenceController = new AbortController\(\);[\s\S]*?\n  \}, \[\]\);/);
  assert.ok(bootstrap, "bootstrap should retain its one-time empty dependency list");
  assert.doesNotMatch(bootstrap[0], /loadInitialHistory\(savedToken\)/);
});

test("AI Insights checks a selected transcript before analyzing it", () => {
  const compact = sourceText.replaceAll(/\s+/g, "");
  assert.ok(compact.includes('aria-label="Interviewtoanalyze"'), "users should be able to choose a saved interview");
  assert.ok(compact.includes("insightEligibility.eligibleIds.includes(session.id)"), "the menu should contain only transcript-verified completed sessions");
  assert.ok(compact.includes('!insightHasTranscript'), "analysis should stay disabled until transcript turns exist");
  assert.ok(compact.includes("Nocompletedinterviewhasasavedtranscriptyet."), "empty eligibility should offer a clear next step");
  assert.ok(compact.includes("Rechecktranscripts"), "failed checks should have an actionable retry");
  assert.ok(compact.includes('sessionId:selectedInsightSessionId'), "analysis should use the selected session");
});

test("provider credential and model access are not described as successful AI inference", () => {
  assert.doesNotMatch(sourceText, /AI coach connected|Backend and AI connected|Provider connected/);
  assert.match(sourceText, /provider active · inference unverified/i);
  assert.match(providerSettingsText, /Credential · \{providerCredentialLabel\(current\)\}/);
  assert.match(providerSettingsText, /Inference · \{providerInferenceLabel\(current\)\}/);
  assert.match(providerStatusModelText, /"Credential saved"/);
  assert.match(providerStatusModelText, /"Untested"/);
  assert.match(providerStatusModelText, /"Verified for selected model"/);
  assert.match(providerSettingsText, /Credential storage, model discovery, and inference are separate checks/);
  assert.match(providerStatusModelText, /"Billing blocked"/);
  assert.match(providerStatusModelText, /"Rate limited"/);
  assert.match(providerStatusModelText, /"Unavailable"/);
  assert.match(providerSettingsText, /saved model is not in the provider.s current discovered catalog/i);
  assert.match(providerSettingsText, /Select a currently returned model/);
});

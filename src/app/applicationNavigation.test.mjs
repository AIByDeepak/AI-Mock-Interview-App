import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const sourceText = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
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
  // The six primary navigation buttons are created from a typed label array.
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

test("monitoring navigation and view remain guarded by the ADMIN role", () => {
  const source = sourceText.replaceAll(/\s+/g, "");
  assert.ok(source.includes('authRole==="ADMIN"&&<>'), "admin navigation should only render for administrators");
  assert.ok(source.includes('page==="PlatformMonitoring"&&authRole==="ADMIN"'), "admin monitoring view should independently enforce the role guard");
});

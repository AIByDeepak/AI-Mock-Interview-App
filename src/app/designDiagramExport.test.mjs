import test from "node:test";
import assert from "node:assert/strict";
import { rasterizeDesignDiagramSvg, renderDesignDiagramSvg } from "./designDiagramExport.mjs";

const diagram = {
  nodes: [
    { id: "web", kind: "client", title: "Web <client>", detail: "Safe & local", x: 20, y: 30 },
    { id: "api", kind: "service", title: "API", detail: "Business logic", x: 280, y: 140 },
  ],
  edges: [{ id: "edge", from: "web", to: "api", label: "sends & receives" }],
};

test("SVG export is standalone, bounded, mode-labelled and escapes diagram text", () => {
  const svg = renderDesignDiagramSvg(diagram, "HLD");
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /HLD system design diagram/);
  assert.match(svg, /<desc id="diagram-description">2 components and 1 connection\. client: Web &lt;client&gt;, Safe &amp; local\. service: API, Business logic<\/desc>/);
  assert.match(svg, /Web &lt;client&gt;/);
  assert.match(svg, /Safe &amp; local/);
  assert.match(svg, /sends &amp; receives/);
  assert.doesNotMatch(svg, /<script|<foreignObject/i);
  assert.match(renderDesignDiagramSvg(diagram, "LLD"), /LLD system design diagram/);
  assert.throws(() => renderDesignDiagramSvg(diagram, "OTHER"), /Choose HLD or LLD/);
  assert.throws(() => renderDesignDiagramSvg({ ...diagram, nodes: [{ ...diagram.nodes[0], x: -1 }, diagram.nodes[1]] }), /invalid or oversized/);
});

test("PNG rasterization draws to a bounded canvas and releases its temporary URL", async () => {
  const events = [];
  class FakeImage {
    set src(value) { this.url = value; events.push("image-src"); queueMicrotask(() => this.onload()); }
  }
  const canvas = {
    getContext: () => ({ drawImage: (...args) => events.push(["draw", ...args.slice(1)]) }),
    toBlob: (callback, type) => { events.push(["encode", type]); callback(new Blob(["png"], { type })); },
  };
  const result = await rasterizeDesignDiagramSvg(renderDesignDiagramSvg(diagram), {
    ImageClass: FakeImage,
    URLRef: { createObjectURL: (blob) => { assert.equal(blob.type, "image/svg+xml;charset=utf-8"); return "blob:diagram"; }, revokeObjectURL: (url) => events.push(["revoke", url]) },
    documentRef: { createElement: (tag) => { assert.equal(tag, "canvas"); return canvas; } },
  });
  assert.equal(result.type, "image/png");
  assert.ok(canvas.width >= 640 && canvas.height >= 360);
  assert.deepEqual(events.at(-1), ["revoke", "blob:diagram"]);
  assert.ok(events.some((event) => Array.isArray(event) && event[0] === "encode" && event[1] === "image/png"));
});

test("PNG rasterization releases its URL when rendering or encoding fails", async () => {
  const released = [];
  const url = { createObjectURL: () => "blob:temporary", revokeObjectURL: (value) => released.push(value) };
  class BrokenImage { set src(_) { queueMicrotask(() => this.onerror()); } }
  await assert.rejects(rasterizeDesignDiagramSvg(renderDesignDiagramSvg(diagram), {
    ImageClass: BrokenImage, URLRef: url, documentRef: { createElement: () => ({}) },
  }), /could not be rendered/);
  assert.deepEqual(released, ["blob:temporary"]);
});

test("PNG output canvas is downscaled to a bounded pixel budget for large valid SVGs", async () => {
  let canvas;
  class FakeImage { set src(_) { queueMicrotask(() => this.onload()); } }
  canvas = { getContext: () => ({ drawImage() {} }), toBlob: (callback) => callback(new Blob(["png"], { type: "image/png" })) };
  await rasterizeDesignDiagramSvg('<svg xmlns="http://www.w3.org/2000/svg" width="12000" height="12000" viewBox="0 0 12000 12000"></svg>', {
    ImageClass: FakeImage,
    URLRef: { createObjectURL: () => "blob:large", revokeObjectURL() {} },
    documentRef: { createElement: () => canvas },
  });
  assert.ok(canvas.width * canvas.height <= 24_000_000);
  assert.ok(canvas.width < 12_000 && canvas.height < 12_000);
});

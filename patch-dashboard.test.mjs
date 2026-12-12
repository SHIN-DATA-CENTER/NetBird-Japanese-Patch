import assert from "node:assert/strict";
import test from "node:test";
import { patchJavascript } from "./patch-dashboard.mjs";

test("translates display text without changing API values or links", () => {
  const messages = new Map([["Peers", "ピア"], ["Edit", "編集"]]);
  const source = 'const element=r.jsx("a",{children:"Peers",title:"Edit",href:"Peers",value:"Peers"}); const data={type:"Peers",name:"Peers"};';
  const [result, count] = patchJavascript(source, messages);
  assert.equal(count, 2);
  assert.equal(result, 'const element=r.jsx("a",{children:"ピア",title:"編集",href:"Peers",value:"Peers"}); const data={type:"Peers",name:"Peers"};');
});

test("escapes translated template segments and preserves interpolation", () => {
  const source = 'r.jsx("p",{children:`Hello ${user.name}!`})';
  const [result, count] = patchJavascript(source, new Map([["Hello", "こんにちは `${例}`"]]));
  assert.equal(count, 1);
  assert.equal(result, 'r.jsx("p",{children:`こんにちは \\`\\${例}\\` ${user.name}!`})');
});

test("sets the language on the HTML element only", () => {
  const [result, count] = patchJavascript('r.jsx("html",{lang:"en",children:r.jsx("a",{lang:"en"})})', new Map());
  assert.equal(count, 1);
  assert.equal(result, 'r.jsx("html",{lang:"ja",children:r.jsx("a",{lang:"en"})})');
});

test("translates both variants of the computed installation heading", () => {
  const [result, count] = patchJavascript(
    'const title=()=>{return key?"Install NetBird with Setup Key":"Install NetBird"};',
    new Map([["Install NetBird", "NetBird をインストール"], ["Install NetBird with Setup Key", "セットアップキーで NetBird をインストール"]]),
  );
  assert.equal(count, 2);
  assert.equal(result, 'const title=()=>{return key?"セットアップキーで NetBird をインストール":"NetBird をインストール"};');
});

test("translates an option label and a date format while preserving stored values and API date formats", () => {
  const [result, count] = patchJavascript(
    'const option={label:"Online",value:"Online"};const filter={status:"Online"};d.format("MMM D, YYYY");d.format("YYYY-MM-DD");',
    new Map([["Online", "オンライン"]]),
  );
  assert.equal(count, 2);
  assert.equal(result, 'const option={label:"オンライン",value:"Online"};const filter={status:"Online"};d.format("YYYY年M月D日");d.format("YYYY-MM-DD");');
});

test("translates the displayed API error after the code has checked the raw message", () => {
  const [result, count] = patchJavascript(
    'err.message==="token expired"&&login();r.jsx("p",{children:["response_message: ",err.message]});',
    new Map([["token expired", "トークンの有効期限が切れています"], ["response_message:", "サーバーからの応答："]]),
  );
  assert.equal(count, 2);
  assert.match(result, /err.message==="token expired"&&login\(\)/);
  assert.match(result, /トークンの有効期限が切れています/);
  assert.match(result, /サーバーからの応答：/);
});

test("translates a component's default title and description", () => {
  const [result, count] = patchJavascript(
    'const section=({title:a="Session Expiration",description:b="Security",value:c="Security"})=>r.jsx("p",{title:a,children:b});',
    new Map([["Session Expiration", "セッションの有効期限"], ["Security", "セキュリティ"]]),
  );
  assert.equal(count, 2);
  assert.match(result, /title:a="セッションの有効期限",description:b="セキュリティ",value:c="Security"/);
});

test("reserves sidebar space for the chevron without wrapping an icon-only row", () => {
  const source = 'function row(c,m,label,collapsible){const cn=(...parts)=>parts.filter(Boolean).join(" "); const r={jsx:(_tag,props)=>props}; return [r.jsx("span",{className:cn("px-3 whitespace-nowrap flex-1 w-full text-left",null,c&&!m&&"opacity-0 group-hover/navigation:opacity-100"),children:label}),collapsible&&(true)]}';
  const [result, , sidebarFixed] = patchJavascript(source, new Map());
  const render = Function(`${result}; return row`)();
  const [wide] = render(false, false, "ネットワークルーティング", true);
  const [rail] = render(true, false, "ネットワークルーティング", true);
  const [mobile] = render(true, true, "ネットワークルーティング", true);
  const [link] = render(false, false, "ネットワーク", false);
  assert.ok(sidebarFixed);
  assert.match(wide.className, /\bmin-w-0\b.*\bwhitespace-normal\b/);
  assert.match(rail.className, /\btruncate\b/);
  assert.equal(rail.title, wide.children);
  assert.match(mobile.className, /\bwhitespace-normal\b/);
  assert.equal(link.className, "px-3 whitespace-nowrap flex-1 w-full text-left");
});

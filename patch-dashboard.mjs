import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { fullAncestor } from "acorn-walk";

const uiProperties = new Set([
  "children", "aria-label", "aria-description", "alt", "label", "title", "description", "header",
  "heading", "placeholder", "searchPlaceholder", "emptyMessage", "emptyText", "emptyTitle",
  "emptyDescription", "buttonText", "buttonLabel", "confirmText", "cancelText", "confirmLabel",
  "cancelLabel", "triggerLabel", "content", "text", "tooltip", "message", "helpText", "submitLabel",
  "caption", "copyText", "emptyStateDescription", "emptyStateTitle", "errorMessage", "footer",
  "helperText", "learnMore", "loadingMessage", "loadingText", "noResultsMessage", "pageTitle", "pendingMessage",
  "primaryLabel", "secondaryLabel", "searchLabel", "stepTitle", "subheading", "subtitle", "successMessage",
]);
const presentationMarkers = new Set([
  "icon", "label", "title", "heading", "description", "accessorKey", "accessorFn", "header", "href",
  "buttonLabel", "confirmText", "cancelText", "confirmLabel", "cancelLabel", "onConfirm", "onClick",
  "loadingMessage", "promise",
]);
const notificationMethods = new Set(["success", "error", "warning", "info", "message", "loading"]);
const validationMethods = new Set(["email", "max", "min", "nonempty", "refine", "regex", "url"]);
// These exact return values are headings, search prompts or validation messages
// computed by dashboard helpers. Only match them in a return expression.
const displayReturns = new Set([
  "Access Error", "All Time", "All Users", "Bringing up NetBird overlay…", "Current Plan",
  "Go to Peers", "Go to Tenants", "Good afternoon", "Good evening", "Good morning",
  "How can I help you today?", "Install NetBird", "Install NetBird with Setup Key",
  "Integration created", "Integration deleted", "Integration disabled", "Integration disabled by system",
  "Integration enabled", "Integration updated", "Last 14 Days", "Last 2 Days", "Last 7 Days", "Last Month", "Network range cannot be empty",
  "No Peers", "Not synchronized", "Offline", "Online", "Passwords do not match", "Proxy ready",
  "Requesting temporary peer access…", "Reserving the endpoint failed", "Search cluster...",
  "Search peer by name or ip...", "Search resource...", "Select date range", "Still up",
  "Today", "Type your answer", "User Account Blocked", "Username cannot be empty", "Waiting for your proxy to connect", "Yesterday",
  "Your access has been blocked by the NetBird account administrator, possibly due to new user approval requirements or security policies. Please contact your administrator to regain access.",
  "An error occurred while trying to access the dashboard. Please try again or contact your administrator.",
]);
const detailValues = new Set(["just now", "Never", "No expiration", "Not set up yet"]);
const dateFormats = new Map([
  ["D MMMM, YYYY [at] h:mm A", "YYYY年M月D日 HH:mm"],
  ["MMM D, YYYY [at] h:mm:s A", "YYYY年M月D日 HH:mm:ss"],
  ["MMM DD, YYYY", "YYYY年M月D日"], ["MMM D, YYYY", "YYYY年M月D日"],
  ["D MMM, YYYY", "YYYY年M月D日"], ["D MMM YYYY", "YYYY年M月D日"],
  ["MMM D", "M月D日"], ["MMM DD", "M月D日"],
  ["h:mm:ss A", "HH:mm:ss"],
]);
const relativeTime = new Map([
  ["future", ["in %s", "%s後"]], ["past", ["%s ago", "%s前"]],
  ["s", ["a few seconds", "数秒"]], ["m", ["a minute", "1分"]], ["mm", ["%d minutes", "%d分"]],
  ["h", ["an hour", "1時間"]], ["hh", ["%d hours", "%d時間"]], ["d", ["a day", "1日"]],
  ["dd", ["%d days", "%d日"]], ["M", ["a month", "1か月"]], ["MM", ["%d months", "%dか月"]],
  ["y", ["a year", "1年"]], ["yy", ["%d years", "%d年"]],
]);

function propertyName(node) {
  return node?.type === "Identifier" ? node.name : node?.value;
}

function jsxFactory(node) {
  if (node.type === "SequenceExpression") return jsxFactory(node.expressions.at(-1));
  const name = node.type === "MemberExpression" ? propertyName(node.property) : propertyName(node);
  return name === "jsx" || name === "jsxs";
}

function context(node, parents, text) {
  let child = node;
  for (let index = parents.length - 2; index >= 0; index--) {
    const parent = parents[index];
    if (parent.type === "AssignmentPattern" && parent.right === child) {
      const object = parents[index - 1];
      const field = object?.type === "ObjectPattern" && object.properties.find((item) => item.value === parent);
      const key = propertyName(field?.key);
      if (key === "title" || key === "description") return key;
      return;
    }
    if (parent.type === "ReturnStatement" || (parent.type === "ArrowFunctionExpression" && parent.body === child)) {
      if (displayReturns.has(text.trim())) return "returnLabel";
      if (parent.type === "ReturnStatement") return;
      child = parent;
      continue;
    }
    if (parent.type === "Property" && parent.value === child) {
      const key = propertyName(parent.key);
      const object = parents[index - 1];
      const call = parents[index - 2];
      if (object?.type !== "ObjectExpression") return;
      const jsx = call?.type === "CallExpression" && call.arguments[1] === object && jsxFactory(call.callee);
      if (jsx && key === "lang" && call.arguments[0]?.value === "html") return "html.lang";
      const method = call?.type === "CallExpression" && call.callee.type === "MemberExpression" &&
        propertyName(call.callee.property);
      if ((key === "message" || key === "error") && validationMethods.has(method)) return "validation";
      if (key === "value" && jsx && detailValues.has(text.trim()) &&
        object.properties.some((item) => propertyName(item.key) === "label")) {
        return "detailValue";
      }
      if (!uiProperties.has(key)) return;
      const optionLabel = key === "label" && object.properties.some((item) => propertyName(item.key) === "value");
      const statusText = key === "text" && object.properties.some((item) => propertyName(item.key) === "color");
      if (jsx || optionLabel || statusText || object.properties.some((item) => item !== parent && presentationMarkers.has(propertyName(item.key)))) {
        return key;
      }
      return;
    }
    if (parent.type === "CallExpression" && parent.arguments[0] === child) {
      const callee = parent.callee;
      if (callee.type === "MemberExpression") {
        const method = propertyName(callee.property);
        if (notificationMethods.has(method)) return "notification";
        if (method === "format" && child === node && dateFormats.has(text)) return "dateFormat";
      }
      return;
    }
    const renderedPart = parent.type === "ArrayExpression" ||
      (parent.type === "ConditionalExpression" && parent.test !== child) ||
      (parent.type === "LogicalExpression" && parent.right === child) ||
      (parent.type === "BinaryExpression" && parent.operator === "+") ||
      (parent.type === "TemplateLiteral" && child.type === "TemplateElement");
    if (!renderedPart) return;
    child = parent;
  }
}

function eligibleText(value) {
  return typeof value === "string" && /[A-Za-z]/.test(value) && value.trim().length > 1 &&
    !/^(?:https?:|\/(?!\s)|data:)/.test(value.trim());
}

export function visitDisplayText(code, visitor) {
  const ast = parse(code, { ecmaVersion: "latest", sourceType: "module" });
  fullAncestor(ast, (node, _state, parents) => {
    const text = node.type === "TemplateElement" ? node.value.cooked : node.type === "Literal" ? node.value : null;
    if (!eligibleText(text)) return;
    const property = context(node, parents, text);
    if (property) visitor(node, text, property);
  });
}

function quoted(value, template) {
  if (!template) return JSON.stringify(value);
  return value.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${");
}

function localizeAnnouncement(code, messages, edits, used) {
  // This renderer receives English from the upstream announcements feed.
  // Translate on display so closing an announcement still uses its original hash.
  const banner = /tagBadge:([\w$]+)\.variant.{0,380}?children:\[\1\.linkText\|\|/s.exec(code);
  if (!banner) return;
  const [markup, binding] = banner;
  const fields = new Map([
    ["tag", ["New", "NEW"]],
    ["text", ["The timeline for post-quantum security just moved up. Hybrid ML-KEM key exchange is coming to NetBird tunnels."]],
    ["linkText", ["Learn more", "Read more", "Read the announcement"]],
  ]);
  for (const [field, originals] of fields) {
    const expression = `${binding}.${field}`;
    const offset = markup.indexOf(expression);
    if (offset === -1) continue;
    let replacement = expression;
    for (const original of originals) {
      const translation = messages.get(original);
      if (!translation) continue;
      replacement = `${expression}===${JSON.stringify(original)}?${JSON.stringify(translation)}:${replacement}`;
      used.add(original);
    }
    if (replacement === expression) continue;
    const start = banner.index + offset;
    edits.push([start, start + expression.length, `(${replacement})`]);
  }
}

function localizeCalendar(code, edits) {
  const wrapper = /showOutsideDays:[\w$]+,className:[^{]+,classNames:\{months:"flex flex-col sm:flex-row space-y-4 sm:space-y-0 relative"/.exec(code);
  if (!wrapper) return;
  const formatter = '(date,options)=>new Intl.DateTimeFormat("ja-JP",options).format(date)';
  const options = [
    `formatters:{formatCaption:d=>(${formatter})(d,{year:"numeric",month:"long"}),formatWeekdayName:d=>(${formatter})(d,{weekday:"short"}),formatMonthDropdown:d=>(${formatter})(d,{month:"long"}),formatYearDropdown:d=>(${formatter})(d,{year:"numeric"})}`,
    `labels:{labelNext:()=>"翌月",labelPrevious:()=>"前月",labelWeekday:d=>(${formatter})(d,{weekday:"long"}),labelDayButton:(d,m)=>(${formatter})(d,{dateStyle:"full"})+(m.today?"、今日":"")+(m.selected?"、選択済み":"")}`,
  ].join(",");
  edits.push([wrapper.index, wrapper.index, options + ","]);
}

function localizeApiErrors(code, messages, edits, used) {
  const errors = [
    "access denied", "account not found", "already exists", "bad request", "forbidden",
    "internal server error", "no valid authentication provided", "not found", "peer not found",
    "pending approval", "permission denied", "token expired", "token invalid", "unauthorized",
    "user is blocked", "user not found", "user not part of this account",
  ];
  const labels = Object.fromEntries(errors.filter((key) => messages.has(key)).map((key) => [key, messages.get(key)]));
  const display = /(?:description:"Error: "\+([\w$]+),icon:.{0,120}?requestId:|"response_message: ",([\w$]+\.message)\])/g;
  for (const match of code.matchAll(display)) {
    if (Object.keys(labels).length === 0) break;
    const expression = match[1] ?? match[2];
    const prefix = match[1] ? 'description:"Error: "+' : '"response_message: ",';
    const offset = match.index + prefix.length;
    edits.push([offset, offset + expression.length,
      `((message,labels)=>{const key=message.toLowerCase();return Object.hasOwn(labels,key)?labels[key]:message})(${expression},${JSON.stringify(labels)})`]);
    Object.keys(labels).forEach((key) => used.add(key));
  }
}

function localizeCountLabels(code, messages, edits, used) {
  // The shared pluralizer receives English nouns even when headings are Japanese.
  const declaration = /\(([\w$]+),[\w$]+,[\w$]+\)=>[\w$]+\?\1\.endsWith\("ies"\)/.exec(code);
  if (!declaration) return;
  const words = ["Groups", "Nameservers", "Network Routes", "Peers", "Policies", "Resources", "Routing Peers", "Services", "Setup Keys", "Users", "Zones"];
  const labels = Object.fromEntries(words.filter((word) => messages.has(word)).map((word) => [word, messages.get(word)]));
  const offset = declaration.index + declaration[0].indexOf("=>") + 2;
  const word = declaration[1];
  const labelMap = JSON.stringify(labels);
  const label = `((labels,key)=>Object.hasOwn(labels,key)?labels[key]:key)(${labelMap},${word})`;
  // Locate the end of this specific expression using its zero-count branch.
  const endMarker = "\u00600 ${" + word + "}\u0060:" + word;
  const end = code.indexOf(endMarker, offset);
  if (end === -1) return;
  edits.push([offset, offset, `{${word}=${label};return `]);
  edits.push([end + endMarker.length, end + endMarker.length, "}"]);
  Object.keys(labels).forEach((key) => used.add(key));
}

function localizeCountryNames(code, edits) {
  if (!code.includes('"/locations/countries"') || !code.includes("getRegionByPeer:")) return;
  const region = /([\w$]+)\.find\([\w$]+=>[\w$]+\.country_code===([\w$]+)\);if\(![\w$]+\)return"Unknown";let [\w$]+=\[([\w$]+\.country_name)\]/.exec(code);
  if (!region) return;
  const [, , countryCode, countryName] = region;
  const offset = region.index + region[0].lastIndexOf(countryName);
  const displayName = `(/^[a-z]{2}$/i.test(${countryCode})?new Intl.DisplayNames(["ja"],{type:"region",fallback:"none"}).of(${countryCode}.toUpperCase())??${countryName}:${countryName})`;
  edits.push([offset, offset + countryName.length, displayName]);
}

function fitCollapsibleSidebarLabel(code, edits) {
  const original = '"px-3 whitespace-nowrap flex-1 w-full text-left"';
  const label = /"px-3 whitespace-nowrap flex-1 w-full text-left",[\w$]+,([\w$]+)&&!([\w$]+)&&"opacity-0 group-hover\/navigation:opacity-100"\),children:([\w$]+)\}\),([\w$]+)&&\(/.exec(code);
  if (!label) return false;

  const [markup, collapsed, mobile, text, collapsible] = label;
  const iconOnly = `${collapsed}&&!${mobile}`;
  // Let the label shrink beside the fixed chevron. The icon-only rail has
  // transparent labels in its layout, so keep those rows at one line.
  const classes = `${collapsible}?"px-3 min-w-0 flex-1 text-left "+(${iconOnly}?"truncate":"whitespace-normal leading-tight"):${original}`;
  edits.push([label.index, label.index + original.length, classes]);

  const props = label.index + markup.indexOf("children:");
  const appearance = `style:${collapsible}?{wordBreak:"auto-phrase"}:void 0,`;
  const tooltip = `title:${collapsible}&&${iconOnly}&&typeof ${text}==="string"?${text}:void 0,`;
  edits.push([props, props, appearance + tooltip]);
  return true;
}

export function patchJavascript(code, messages, used = new Set()) {
  const edits = [];
  visitDisplayText(code, (node, text, property) => {
    const key = text.trim();
    const replacement = property === "html.lang" && key === "en" ? "ja" :
      property === "dateFormat" ? dateFormats.get(key) : messages.get(key);
    if (!replacement) return;
    const localized = text.replace(key, () => replacement);
    edits.push([node.start, node.end, quoted(localized, node.type === "TemplateElement")]);
    if (property !== "html.lang" && property !== "dateFormat") used.add(key);
  });
  // Day.js relative time is loaded once and shared by all dashboard pages.
  const sourceLocale = [...relativeTime].map(([key, [en]]) => `${key}:${JSON.stringify(en)}`).join(",");
  const start = code.indexOf(sourceLocale);
  if (start !== -1) {
    const japaneseLocale = [...relativeTime].map(([key, [, ja]]) => `${key}:${JSON.stringify(ja)}`).join(",");
    edits.push([start, start + sourceLocale.length, japaneseLocale]);
  }
  localizeAnnouncement(code, messages, edits, used);
  localizeCalendar(code, edits);
  localizeApiErrors(code, messages, edits, used);
  localizeCountLabels(code, messages, edits, used);
  localizeCountryNames(code, edits);
  const sidebarFixed = fitCollapsibleSidebarLabel(code, edits);
  if (edits.length === 0) return [code, 0, sidebarFixed];
  const parts = [];
  let offset = 0;
  for (const [start, end, replacement] of edits.sort((left, right) => left[0] - right[0])) {
    parts.push(code.slice(offset, start), replacement);
    offset = end;
  }
  parts.push(code.slice(offset));
  return [parts.join(""), edits.length, sidebarFixed];
}

function* files(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const name = path.join(directory, entry.name);
    if (entry.isDirectory()) yield* files(name);
    else if (entry.isFile()) yield name;
  }
}

function chunks(directory) {
  return [...files(path.join(directory, "_next", "static", "chunks"))].filter((name) => name.endsWith(".js"));
}

function catalog(directory) {
  const entries = new Map();
  for (const file of chunks(directory)) {
    visitDisplayText(fs.readFileSync(file, "utf8"), (_node, text, property) => {
      const key = text.trim();
      const entry = entries.get(key) ?? { text: key, count: 0, contexts: new Set(), chunks: new Set() };
      entry.count++;
      entry.contexts.add(property);
      entry.chunks.add(path.basename(file));
      entries.set(key, entry);
    });
  }
  return [...entries.values()].sort((a, b) => b.count - a.count || a.text.localeCompare(b.text))
    .map(({ contexts, chunks, ...entry }) => ({ ...entry, contexts: [...contexts], chunks: [...chunks] }));
}

function loadMessages(dictionaries) {
  const messages = new Map();
  for (const file of dictionaries) {
    for (const [line, row] of fs.readFileSync(file, "utf8").split(/\r?\n/).entries()) {
      if (!row || row.startsWith("#")) continue;
      const delimiter = row.indexOf("\t");
      const original = row.slice(0, delimiter);
      const localized = row.slice(delimiter + 1);
      if (delimiter < 1 || !localized || messages.has(original)) throw new Error(`Invalid translation in ${file}:${line + 1}`);
      messages.set(original, localized);
    }
  }
  return messages;
}

function tokenNames(text) {
  return text.matchAll(/[\w.-]+\.js\b/g);
}

function versionAssets(directory, patched, version, messages) {
  // Next.js RSC files contain byte-length-prefixed data. Keep every asset name
  // the same length, and keep the original chunks for clients with an open tab.
  const staticFiles = [...files(directory)].filter((name) => /\.(?:js|txt|html|json)$/.test(name));
  const metadata = new Map();
  const description = "NetBird combines a configuration-free peer-to-peer private network and a centralized access control system in a single open-source platform";
  if (messages.has(description)) metadata.set(description, messages.get(description));
  const scriptFiles = new Map();
  for (const name of staticFiles) {
    const relative = path.relative(directory, name);
    if (name.endsWith(".html")) {
      const title = /<title>([^<]+)<\/title>/.exec(fs.readFileSync(name, "utf8"))?.[1];
      if (title?.endsWith("NetBird Dashboard")) {
        const localized = title.split(" - ").map((part) => messages.get(part) ?? part).join(" - ");
        metadata.set(title, localized);
      }
    }
    if (relative.startsWith("_next/static/chunks/") || /^assets\/chunk\.[\da-f]+\.js$/.test(relative)) {
      if (name.endsWith(".js")) scriptFiles.set(path.basename(name), name);
    }
  }

  const dependents = new Map();
  for (const [name, location] of scriptFiles) {
    const code = fs.readFileSync(location, "utf8");
    for (const [referenced] of tokenNames(code)) {
      if (referenced === name || !scriptFiles.has(referenced)) continue;
      if (!dependents.has(referenced)) dependents.set(referenced, new Set());
      dependents.get(referenced).add(name);
    }
  }

  const renamed = new Map();
  const initial = [...patched.keys()].map((file) => path.basename(file));
  for (let index = 0; index < initial.length; index++) {
    const name = initial[index];
    if (renamed.has(name)) continue;
    const prefix = name.startsWith("turbopack-") ? "turbopack-" : name.startsWith("chunk.") ? "chunk." : "";
    const hash = createHash("sha256").update(version).update(name).digest("hex");
    const newName = `${prefix}${hash.slice(0, name.length - prefix.length - 3)}.js`;
    if (scriptFiles.has(newName) || [...renamed.values()].includes(newName) || newName.length !== name.length) {
      throw new Error(`Could not safely version ${name}`);
    }
    renamed.set(name, newName);
    initial.push(...(dependents.get(name) ?? []));
  }

  const metadataByLength = [...metadata].sort(([left], [right]) => right.length - left.length);
  for (const file of staticFiles) {
    const original = fs.readFileSync(file, "utf8");
    const localized = patched.get(file) ?? original;
    let changed = localized.replace(/[\w.-]+\.js\b/g, (name) => renamed.get(name) ?? name);
    if (file.endsWith(".html")) changed = changed.replace(/(<html\s[^>]*\blang=")en(")/, "$1ja$2");
    // Metadata is exported as both HTML and RSC string properties.
    // Match the static title and description only, outside length-prefixed records.
    if (/\.(?:html|txt)$/.test(file)) {
      for (const [original, value] of metadataByLength) {
        changed = changed.replaceAll(original, () => value);
      }
    }
    const newName = renamed.get(path.basename(file));
    if (newName && scriptFiles.get(path.basename(file)) === file) {
      fs.writeFileSync(path.join(path.dirname(file), newName), changed);
    } else if (changed !== original) {
      fs.writeFileSync(file, changed);
    }
  }
  return renamed.size;
}

function patchFiles(directory, messages) {
  const used = new Set();
  const patched = new Map();
  let replacements = 0;
  let sidebarFixes = 0;
  for (const file of chunks(directory)) {
    const [result, edits, sidebarFixed] = patchJavascript(fs.readFileSync(file, "utf8"), messages, used);
    if (!edits) continue;
    parse(result, { ecmaVersion: "latest", sourceType: "module" });
    patched.set(file, result);
    replacements += edits;
    sidebarFixes += Number(sidebarFixed);
  }
  if (patched.size < 10 || replacements < 100 || !used.has("Peers")) {
    throw new Error("Expected NetBird v2.101.0 dashboard strings were not found");
  }
  if (sidebarFixes !== 1) throw new Error("Expected one NetBird v2.101.0 collapsible sidebar label");
  const version = createHash("sha256").update(JSON.stringify([...messages])).update(fs.readFileSync(fileURLToPath(import.meta.url))).digest("hex");
  const versionedFiles = versionAssets(directory, patched, version, messages);
  console.log(`Japanese patch: ${used.size} messages, ${replacements} replacements, ${patched.size} translated JavaScript chunks, ${versionedFiles} versioned assets.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, directory, ...dictionaries] = process.argv.slice(2);
  if (command === "catalog" && directory) console.log(JSON.stringify(catalog(directory), null, 2));
  else if (command === "apply" && directory) patchFiles(directory, loadMessages(dictionaries.length ? dictionaries : ["ja.tsv", "ja-extra.tsv"]));
  else throw new Error("Usage: node patch-dashboard.mjs catalog|apply <static directory> [dictionary.tsv ...]");
}

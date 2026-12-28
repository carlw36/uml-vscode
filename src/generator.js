'use strict';

// C++ -> PlantUML class diagram generator for the subset of C++ that class
// diagrams need. Mirrors the behaviour (and patches) of the nix-based tool:
// typedef-resolved aggregation, cross-namespace inheritance with unique
// base-name fallback, member visibility, abstract classes, multiplicity,
// namespaces and a legend.

function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') { i++; }
      out += '\n';
    } else if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') { out += '\n'; }
        i++;
      }
      i += 2;
      out += ' ';
    } else if (c === '"' || c === "'") {
      out += c;
      i++;
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        out += src[i];
        if (src[i] === c) { i++; break; }
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

function findMatchingBrace(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === '{') { depth++; } else if (src[i] === '}') {
      depth--;
      if (depth === 0) { return i; }
    }
  }
  return src.length - 1;
}

// Spans [start, end) of `namespace X { ... }` (and inline namespaces) with a
// namespace label. Nested namespaces get combined labels via nestingDepth.
function findNamespaces(src) {
  const spans = [];
  const re = /\b(namespace)\s+(?:inline\s+)?([A-Za-z_]\w*(?:::[A-Za-z_]\w*)*)\s*(\{|=)/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m[3] === '=') { continue; } // alias declaration
    const brace = src.indexOf('{', m.index);
    if (brace === -1) { continue; }
    spans.push({ label: m[2].split('::').join('::'), start: brace, end: findMatchingBrace(src, brace) });
    re.lastIndex = brace + 1;
  }
  return spans;
}

function namespacesAt(pos, spans) {
  let label = '';
  for (const s of spans) {
    if (pos > s.start && pos < s.end) {
      label = label ? `${label}::${s.label}` : s.label;
    }
  }
  return label;
}

function splitTopLevel(text, sep) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if ('(<[{'.includes(ch)) { depth++; }
    if (')>]}'.includes(ch)) { depth--; }
    if (ch === sep && depth === 0) { parts.push(cur); cur = ''; } else { cur += ch; }
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

const METHOD_KW = new Set(['if', 'for', 'while', 'switch', 'return', 'catch', 'and', 'or', 'not']);
const SPECIFIER_RE = /\b(static|inline|virtual|explicit|constexpr|extern|friend|mutable|volatile|mutable|decltype)\b/g;

function parseBodyMembers(body, kind, className) {
  let access = kind === 'struct' ? '+' : '-';
  const members = [];
  let stmt = '';
  let depth = 0;
  const push = (s) => {
    s = s.trim();
    if (!s) { return; }
    const raw = s;
    const stmtAccess = access;
    // access specifier line
    const acc = /^(public|protected|private)\s*:(.*)$/.exec(s);
    if (acc) {
      access = acc[1] === 'public' ? '+' : acc[1] === 'protected' ? '#' : '-';
      s = acc[2].trim();
      if (!s) { return; }
    }
    if (/^#/.test(raw) || /\busing\b/.test(raw) || /^static_assert\b/.test(raw)) { return; }

    const paren = raw.indexOf('(');
    const brace = raw.indexOf('{');
    const isMethodish = paren !== -1 && (brace === -1 || brace > paren);
    if (isMethodish) {
      // find the call parens of the declared function: first '(' whose
      // matching ')' exists and whose preceding token is an identifier
      const openIdx = raw.indexOf('(');
      const closeIdx = findMatchingParen(raw, openIdx);
      if (closeIdx === -1) { return; }
      const head = raw.slice(0, openIdx).trim();
      const nameMatch = /([A-Za-z_~][\w]*)\s*$/.exec(head);
      if (!nameMatch) { return; }
      const name = nameMatch[1];
      if (METHOD_KW.has(name)) { return; }
      const rest = raw.slice(closeIdx + 1);
      const after = rest.split('{')[0];
      const isCtor = name === className;
      const isDtor = name === `~${className}`;
      const isPure = /=\s*0\b/.test(after) || /\bpure\b/.test(after);
      const isStatic = /\bstatic\b/.test(head) || /\bstatic\b/.test(after);
      const isConst = /\)\s*const\b/.test(raw.slice(0, closeIdx + 6)) || /\bconst\b(?!\s*[A-Za-z_])/.test(after.replace(/override|noexcept|\[|\]/g, '')) && /\boverride|\)\s*const|;|\{/.test(after);
      const constMatch = /\)\s*const\b/.test(`)${after}`) && !isCtor && !isDtor;
      const args = raw.slice(openIdx + 1, closeIdx).replace(/\s+/g, ' ').trim();
      let ret = head.slice(0, head.length - name.length).replace(SPECIFIER_RE, ' ').replace(/\s+/g, ' ').trim();
      if (isCtor || isDtor || name.startsWith('~')) { ret = ''; }
      let line = `${stmtAccess}${isStatic ? '{static} ' : ''}${name}(${args})`;
      if (ret) { line += ` : ${ret.replace(/&\s*/, '&').replace(/\s*\*\s*/, '*')}`; }
      if (isConst || constMatch) { line += ' {query}'; }
      if (isPure) { line += ' {abstract}'; }
      members.push({ line, pureVirtual: isPure, kind: 'method' });
      return;
    }
    // variable?
    const decl = raw.replace(/;[\s\S]*$/, '').trim();
    if (!decl || /^(public|protected|private)$/.test(decl)) { return; }
    // strip initializer at top-level '='
    const eq = topLevelIndexOf(decl, '=');
    const before = (eq === -1 ? decl : decl.slice(0, eq)).trim();
    if (!before) { return; }
    if (/\boperator\b|\bnew\b|\bdelete\b/.test(before)) { return; }
    // names, possibly multiple: "T a, b, c" or "T a[3]"
    const nameSplit = splitTopLevel(before, ',');
    let type = '';
    let names = [];
    const first = nameSplit[0];
    const nm = /([A-Za-z_]\w*)\s*(\[[^\]]*\])?$/.exec(first);
    if (!nm) { return; }
    names = [nm[1]];
    type = first.slice(0, first.length - nm[0].length).trim();
    if (!type) { return; } // constructor-like without parens, or macro noise
    if (SPECIFIER_RE.test(type)) { SPECIFIER_RE.lastIndex = 0; return; }
    SPECIFIER_RE.lastIndex = 0;
    for (let i = 1; i < nameSplit.length; i++) {
      const n2 = /([A-Za-z_]\w*)\s*(\[[^\]]*\])?$/.exec(nameSplit[i]);
      if (n2) { names.push(n2[1]); }
    }
    type = type.replace(/&\s*/g, '&').replace(/\s+\*/g, '*').replace(/\s+/g, ' ');
    for (const n of names) {
      members.push({ line: `${stmtAccess}${n} : ${type}`, kind: 'attribute' });
    }
  };
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if ('({[<'.includes(ch)) { depth++; }
    if (')}]>'.includes(ch)) { depth--; }
    if (ch === ';' && depth <= 0) {
      push(stmt);
      stmt = '';
      depth = 0;
      continue;
    }
    if ((ch === ':' && depth === 0 && /\b(public|protected|private)\s*$/.test(stmt))) {
      // access specifier without trailing ; : treat ':' as terminator path
      stmt += ch;
      push(stmt);
      stmt = '';
      continue;
    }
    stmt += ch;
  }
  if (stmt.trim()) { push(stmt); }
  return members;
}

function findMatchingParen(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === '(') { depth++; }
    else if (src[i] === ')') { depth--; if (depth === 0) { return i; } }
  }
  return -1;
}

function topLevelIndexOf(text, ch) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if ('(<[{'.includes(c)) { depth++; }
    if (')>]}'.includes(c)) { depth--; }
    if (c === ch && depth === 0) { return i; }
  }
  return -1;
}

class Generator {
  constructor() {
    this.classes = []; // {name, ns, members, bases, abstract, template, file}
    this.typedefs = new Map(); // alias -> underlying
  }

  addFile(content, fileName) {
    const src = stripComments(content);
    const nsSpans = findNamespaces(src);
    // typedefs
    const tre = /\btypedef\s+([^;{}]+?)\s+([A-Za-z_]\w*)\s*;/g;
    let tm;
    while ((tm = tre.exec(src)) !== null) {
      const underlying = tm[1].trim().replace(/\s+/g, ' ');
      const alias = tm[2];
      if (underlying.includes('(')) { continue; } // function pointer typedef
      this.typedefs.set(alias, underlying);
    }
    // classes / structs / unions
    const cre = /\b(class|struct|union)\s+(?!;)([A-Za-z_]\w*)([^{};]*)\{/g;
    let cm;
    while ((cm = cre.exec(src)) !== null) {
      // skip "class X : public Y;" forward declarations: regex already
      // requires '{', so only real definitions match
      const kind = cm[1];
      const name = cm[2];
      const tail = cm[3];
      if (/\benum\b/.test(tail)) { continue; }
      const brace = src.indexOf('{', cm.index);
      const end = findMatchingBrace(src, brace);
      const body = src.slice(brace + 1, end);
      // nested classes: parse them too (rare; recurse)
      const ns = namespacesAt(brace, nsSpans);
      const inner = this.parseClassDef(kind, name, tail, body, ns, fileName);
      this.classes.push(inner);
      cre.lastIndex = end + 1;
    }
  }

  parseClassDef(kind, name, tail, body, ns, fileName) {
    let bases = [];
    const colonIdx = tail.indexOf(':');
    if (colonIdx !== -1) {
      const baseList = tail.slice(colonIdx + 1);
      bases = splitTopLevel(baseList, ',').map((b) =>
        b.replace(/\b(virtual|public|protected|private)\b/g, '').trim()
      ).filter(Boolean);
    }
    let members;
    try {
      members = parseBodyMembers(body, kind, name);
    } catch {
      members = [];
    }
    const abstract = members.some((m) => m.pureVirtual) ||
      /\b(?:virtual)\s+[A-Za-z_][\w:*&<> ]*\s+\w+\s*\([^)]*\)\s*=\s*0/.test(body);
    return { name, kind, ns, members, bases, abstract, file: fileName };
  }

  // PlantUML fully-qualified name
  qual(c) {
    return c.ns ? `${c.ns}.${c.name}` : c.name;
  }

  // Resolve a type token written at a given namespace scope to a known class.
  resolveClass(name, fromNs) {
    const base = name.replace(/<[\s\S]*$/, '').replace(/\s+/g, '').split('::').pop();
    if (!base) { return null; }
    // scope walk: from deepest namespace toward global
    const chain = fromNs ? fromNs.split('::') : [];
    for (let cut = chain.length; cut >= 0; cut--) {
      const ns = chain.slice(0, cut).join('::');
      const hits = this.classes.filter((c) => c.name === base && c.ns === ns);
      if (hits.length === 1) { return hits[0]; }
      if (hits.length > 1) { return hits[0]; }
    }
    // unique base-name fallback across all namespaces
    const all = this.classes.filter((c) => c.name === base);
    return all.length === 1 ? all[0] : null;
  }

  expandTypedefs(typeStr) {
    const out = [typeStr];
    for (const [alias, underlying] of this.typedefs) {
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (re.test(out[out.length - 1])) {
        out.push(out[out.length - 1].replace(new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), underlying));
      }
    }
    return out;
  }

  static isPointerLike(childName, typeStr) {
    if (new RegExp(`${childName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\*`).test(typeStr)) { return true; }
    for (const p of ['unique', 'shared', 'weak']) {
      if (new RegExp(`${p}_ptr\\s*<\\s*(?:[A-Za-z_][\\w]*::)*\\s*${childName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(typeStr)) { return true; }
    }
    return false;
  }

  buildEdges() {
    const inheritance = [];
    for (const c of this.classes) {
      for (const b of c.bases) {
        const parent = this.resolveClass(b, c.ns);
        if (parent && parent !== c) {
          inheritance.push({ from: parent, to: c });
        }
      }
    }
    const aggCounts = new Map(); // holderQual -> Map(childQual -> {count, ptrLike})
    for (const c of this.classes) {
      for (const m of c.members) {
        if (m.kind !== 'attribute') { continue; }
        const typeStr = m.line.split(' : ')[1];
        if (!typeStr) { continue; }
        const candidates = this.expandTypedefs(typeStr);
        const seen = new Set();
        for (const cand of candidates) {
          let child = null;
          // direct: any known class name appearing as a word inside cand
          for (const other of this.classes) {
            const re = new RegExp(`\\b${other.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
            if (re.test(cand)) {
              if (!child || seen.has(child)) { child = other; }
            }
          }
          if (child && !seen.has(child) && child !== c) {
            seen.add(child);
            const parentMatches = candidates.some((cc) =>
              new RegExp(`\\b${child.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(cc));
            const holder = this.qual(c);
            const childQual = this.qual(child);
            if (!aggCounts.has(holder)) { aggCounts.set(holder, new Map()); }
            const inner = aggCounts.get(holder);
            const prev = inner.get(childQual) || { count: 0, ptr: false };
            prev.count += 1;
            prev.ptr = prev.ptr || candidates.some((cc) => Generator.isPointerLike(child.name, cc)) ||
              [...this.typedefs.entries()].some(([a, u]) =>
                new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(typeStr) && Generator.isPointerLike(child.name, u));
            inner.set(childQual, prev);
          }
        }
      }
    }
    const aggregation = [];
    for (const [holder, inner] of aggCounts) {
      for (const [childQual, info] of inner) {
        aggregation.push({ holder, child: childQual, ...info });
      }
    }
    return { inheritance, aggregation };
  }

  render() {
    const lines = ['@startuml', '', "' Objects '", ''];
    // group by namespace
    const byNs = new Map();
    for (const c of this.classes) {
      if (!byNs.has(c.ns)) { byNs.set(c.ns, []); }
      byNs.get(c.ns).push(c);
    }
    const renderClass = (c, pad) => {
      const head = `${c.abstract ? 'abstract ' : ''}class "${c.name}"`;
      lines.push(`${pad}${head} {`);
      for (const m of c.members) {
        lines.push(`${pad}\t${m.line}`);
      }
      lines.push(`${pad}}`);
    };
    for (const [ns, cls] of byNs) {
      if (ns) {
        lines.push(`namespace ${ns.replace(/::/g, '.') || ns} {`);
        for (const c of cls) { renderClass(c, '\t'); lines.push(''); }
        lines.push('}');
      } else {
        for (const c of cls) { renderClass(c, ''); lines.push(''); }
      }
    }
    const { inheritance, aggregation } = this.buildEdges();
    lines.push('', "' Relationships '", '');
    for (const e of inheritance) {
      lines.push(`${this.qual(e.from)} <|-- ${this.qual(e.to)}`);
    }
    for (const a of aggregation) {
      const mult = a.count > 1 ? `"${a.count}" ` : '';
      const rel = a.ptr ? 'o--' : '--';
      lines.push(`${a.holder} ${mult}${rel} ${a.child}`);
    }
    lines.push(
      '', 'legend right',
      '|= Marker |= Meaning |',
      '| <color:green>●</color> | public |',
      '| <color:red>▢</color> | private |',
      '| <color:orange>◆</color> | protected |',
      '| **C** | concrete class |',
      '| **A** | abstract class (has pure virtual methods) |',
      '| /italic/ | pure virtual method |',
      '| {query} | const member function |',
      '| ◇── | aggregation (left class holds right class via members; number = how many) |',
      '| ──▷ | inheritance (hollow triangle points at the base class) |',
      '| box | C++ namespace; classes drawn outside it are in the global namespace |',
      'end legend',
      '', '@enduml');
    return lines.join('\n');
  }
}

const PRUNE_DIRS = new Set(['build', '_build', '.git', 'node_modules', '_exempelfiler', 'examples', 'third_party', 'vendor']);

function isSourceFile(name) {
  return /\.(h|hpp|hh|cpp|cc|cxx)$/i.test(name);
}

function collectFilesSync(fs, dir, depth = 0) {
  const out = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.isDirectory() && !PRUNE_DIRS.has(e.name)) {
      out.push(...collectFilesSync(fs, `${dir}/${e.name}`, depth + 1));
    } else if (e.isFile() && isSourceFile(e.name)) {
      out.push(`${dir}/${e.name}`);
    }
  }
  return out;
}

function generateForProject(fs, projectDir) {
  const g = new Generator();
  const headerDir = `${projectDir}/include`;
  const roots = [];
  try {
    if (fs.statSync(headerDir).isDirectory()) {
      roots.push({ dir: headerDir, exts: /\.(h|hpp|hh)$/i });
    }
  } catch { /* no include dir */ }
  // sources anywhere in the tree
  roots.push({ dir: projectDir, exts: /\.(cpp|cc|cxx)$/i });
  if (!roots.some((r) => r.dir === headerDir)) {
    roots.push({ dir: projectDir, exts: /\.(h|hpp|hh)$/i });
  }
  const seen = new Set();
  const files = [];
  for (const r of roots) {
    for (const f of collectFilesSync(fs, r.dir)) {
      if (r.exts.test(f) && !seen.has(f)) {
        seen.add(f);
        files.push(f);
      }
    }
  }
  for (const f of files) {
    g.addFile(fs.readFileSync(f, 'utf8'), f);
  }
  // dedupe classes defined twice (header + reparse): keep first
  const uniq = [];
  const keys = new Set();
  for (const c of g.classes) {
    const k = `${c.ns}::${c.name}`;
    if (!keys.has(k)) { keys.add(k); uniq.push(c); }
  }
  g.classes = uniq;
  return { puml: g.render(), files };
}

module.exports = { Generator, generateForProject };

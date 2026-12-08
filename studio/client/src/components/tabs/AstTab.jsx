import { useEffect, useMemo, useState } from 'react';
import { safeParseAst, countNodes, treeDepth, idsToDepth } from '../../lib/ast.js';
import Icon from '../Icon.jsx';
import { EmptyState, Segmented, TabToolbar } from '../ui.jsx';

const LIT_CLASS = {
  num: 'text-syn-number',
  real: 'text-syn-number',
  char: 'text-syn-string',
  text: 'text-syn-string',
  bool: 'text-syn-bool',
  null: 'text-fg-500',
};

function nodeStyle(n) {
  switch (n.kind) {
    case 'program':
      return { badge: 'program', badgeCls: 'border-accent/40 text-accent', labelCls: 'text-fg-100 font-semibold' };
    case 'function':
      return { badge: 'fn', badgeCls: 'border-syn-fn/40 text-syn-fn', labelCls: 'text-syn-fn font-semibold' };
    case 'decl':
      return { badge: 'decl', badgeCls: 'border-syn-type/40 text-syn-type', labelCls: 'text-fg-100' };
    case 'param':
      return { badge: 'param', badgeCls: 'border-syn-type/30 text-syn-type', labelCls: 'text-fg-200' };
    case 'block':
      return { badge: '{ }', badgeCls: 'border-ink-500 text-fg-400', labelCls: 'text-fg-400' };
    case 'stmt':
      return { badge: n.label.toLowerCase(), badgeCls: 'border-syn-keyword/40 text-syn-keyword', labelCls: 'text-syn-keyword font-semibold' };
    case 'case':
      return { badge: 'arm', badgeCls: 'border-syn-keyword/30 text-syn-keyword', labelCls: 'text-syn-keyword' };
    case 'op':
      return { badge: n.opKind, badgeCls: 'border-syn-op/40 text-syn-op', labelCls: 'text-fg-100 font-bold text-[14px]' };
    case 'assign':
      return { badge: 'assign', badgeCls: 'border-syn-op/40 text-syn-op', labelCls: 'text-fg-100 font-bold' };
    case 'var':
      return { badge: 'name', badgeCls: 'border-ink-500 text-fg-400', labelCls: 'text-syn-ident' };
    case 'lit':
      return { badge: n.litType, badgeCls: 'border-ink-500 text-fg-400', labelCls: LIT_CLASS[n.litType] || 'text-fg-200' };
    case 'index':
      return { badge: 'index', badgeCls: 'border-ink-500 text-fg-400', labelCls: 'text-syn-ident' };
    case 'field':
      return { badge: 'field', badgeCls: 'border-syn-field/40 text-syn-field', labelCls: 'text-syn-field' };
    case 'call':
      return { badge: 'call', badgeCls: 'border-syn-fn/40 text-syn-fn', labelCls: 'text-syn-fn' };
    case 'eventlit':
      return { badge: 'event', badgeCls: 'border-syn-field/40 text-syn-field', labelCls: 'text-fg-300' };
    case 'fieldinit':
      return { badge: 'field', badgeCls: 'border-syn-field/30 text-syn-field', labelCls: 'text-syn-field' };
    default:
      return { badge: n.kind, badgeCls: 'border-ink-500 text-fg-400', labelCls: 'text-fg-200' };
  }
}

function TreeNode({ node, depth, expanded, toggle, onJump }) {
  const has = node.children.length > 0;
  const open = expanded.has(node.id);

  if (node.kind === 'role') {
    return (
      <li>
        <div className="flex items-center gap-1 py-0.5" style={{ paddingLeft: depth * 16 + 4 }}>
          <button
            type="button"
            onClick={() => toggle(node.id)}
            className="grid h-5 w-5 place-items-center rounded text-fg-500 hover:bg-ink-700 hover:text-fg-200"
            aria-label={open ? 'Collapse' : 'Expand'}
          >
            <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} />
          </button>
          <span className="text-[10.5px] font-semibold tracking-[0.08em] text-fg-500 uppercase">{node.label}</span>
        </div>
        {open ? (
          <ul className="relative">
            <span aria-hidden className="absolute top-0 bottom-1 border-l border-ink-700" style={{ left: depth * 16 + 13 }} />
            {node.children.map((c) => (
              <TreeNode key={c.id} node={c} depth={depth + 1} expanded={expanded} toggle={toggle} onJump={onJump} />
            ))}
          </ul>
        ) : null}
      </li>
    );
  }

  const s = nodeStyle(node);
  const showSrc = node.src && node.kind !== 'lit' && node.kind !== 'var' && (!open || node.kind === 'stmt' || node.kind === 'op');
  return (
    <li>
      <div
        className="group flex min-w-0 items-center gap-1.5 rounded-md py-[3px] pr-2 hover:bg-ink-800"
        style={{ paddingLeft: depth * 16 + 4 }}
      >
        {has ? (
          <button
            type="button"
            onClick={() => toggle(node.id)}
            className="grid h-5 w-5 shrink-0 place-items-center rounded text-fg-400 hover:bg-ink-700 hover:text-fg-100"
            aria-label={open ? 'Collapse' : 'Expand'}
            aria-expanded={open}
          >
            <Icon name={open ? 'chevronDown' : 'chevronRight'} size={13} />
          </button>
        ) : (
          <span className="grid h-5 w-5 shrink-0 place-items-center">
            <span className="h-1 w-1 rounded-full bg-ink-500" />
          </span>
        )}
        <span className={`chip shrink-0 ${s.badgeCls}`}>{s.badge}</span>
        <span className={`shrink-0 font-mono text-[12.5px] ${s.labelCls}`}>{node.label}</span>
        {showSrc ? (
          <span className="min-w-0 truncate font-mono text-[12px] text-fg-500" title={node.src}>
            {node.kind === 'stmt' ? node.src : `⟶ ${node.src}`}
          </span>
        ) : null}
        {node.loc ? (
          <button
            type="button"
            onClick={() => onJump(node.loc.line, node.loc.col)}
            className="ml-auto shrink-0 rounded px-1 font-mono text-[10.5px] text-fg-500 opacity-70 hover:bg-ink-700 hover:text-accent group-hover:opacity-100"
            title="Show in editor"
          >
            {node.loc.line}:{node.loc.col}
          </button>
        ) : null}
      </div>
      {has && open ? (
        <ul className="relative">
          <span aria-hidden className="absolute top-0 bottom-1 border-l border-ink-700" style={{ left: depth * 16 + 13 }} />
          {node.children.map((c) => (
            <TreeNode key={c.id} node={c} depth={depth + 1} expanded={expanded} toggle={toggle} onJump={onJump} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function allIds(node, acc = new Set()) {
  acc.add(node.id);
  node.children.forEach((c) => allIds(c, acc));
  return acc;
}

export default function AstTab({ stage, onJump }) {
  const [view, setView] = useState('tree');
  const parsed = useMemo(() => (stage && stage.exitCode === 0 ? safeParseAst(stage.stdout) : null), [stage]);
  const tree = parsed?.tree || null;
  const stats = useMemo(() => (tree ? { nodes: countNodes(tree), depth: treeDepth(tree) } : null), [tree]);
  const [expanded, setExpanded] = useState(() => new Set());

  useEffect(() => {
    if (!tree) return;
    setExpanded(stats.nodes <= 220 ? allIds(tree) : idsToDepth(tree, 4));
  }, [tree, stats]);

  if (!stage) return <EmptyState icon="tree" title="No syntax tree yet">Compile to see the tree from <code>trace --ast</code>.</EmptyState>;
  if (stage.exitCode !== 0) {
    return (
      <EmptyState icon="alert" tone="bad" title="The parser rejected this program">
        {stage.errors?.[0] ? `${stage.errors[0].phase} error at ${stage.errors[0].line}:${stage.errors[0].col}: ${stage.errors[0].message}` : stage.stderr}
      </EmptyState>
    );
  }

  const toggle = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TabToolbar>
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'tree', label: 'Tree' },
            { value: 'raw', label: 'Raw output' },
          ]}
        />
        {view === 'tree' && tree ? (
          <>
            <button type="button" className="btn-ghost" onClick={() => setExpanded(allIds(tree))}>
              <Icon name="expand" size={13} /> Expand all
            </button>
            <button type="button" className="btn-ghost" onClick={() => setExpanded(idsToDepth(tree, 2))}>
              <Icon name="collapse" size={13} /> Collapse
            </button>
          </>
        ) : null}
        {stats ? (
          <span className="ml-auto text-[12px] text-fg-500">
            {stats.nodes} nodes · depth {stats.depth}
          </span>
        ) : null}
      </TabToolbar>
      <div className="min-h-0 flex-1 overflow-auto">
        {view === 'raw' ? (
          <pre className="code p-4 whitespace-pre text-fg-300">{stage.stdout}</pre>
        ) : parsed?.error ? (
          <EmptyState icon="alert" tone="warn" title="Could not build the tree view">
            The printed tree has a shape the viewer does not understand ({parsed.error}). Switch to <b>Raw output</b> to see it.
          </EmptyState>
        ) : (
          <div className="p-2">
            <p className="px-2 pb-2 text-[11.5px] text-fg-500">
              Operator codes and type numbers from <code>--ast</code> are shown as symbols and type names. Click a position to jump to it.
            </p>
            <ul>
              <TreeNode node={tree} depth={0} expanded={expanded} toggle={toggle} onJump={onJump} />
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

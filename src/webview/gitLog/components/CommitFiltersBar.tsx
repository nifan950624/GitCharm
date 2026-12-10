import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { CommitFilters } from '../store/logStore';
import type { CompareCounts, CompareMode, CompareRange } from '../../../host/types/messages';
import type { BranchInfo, RepoMeta, TagInfo } from '../../shared/types';
import { Codicon } from '../../shared/Codicon';
import * as l10n from '@vscode/l10n';
import { shortcut } from '../../shared/shortcut';
import { dateLocale } from '../../shared/l10n';
import { isImeComposing } from '../../shared/ime';
import { ensureScrollbarHideStyle } from '../../shared/ScrollArea';
import { COMPARE_SIDE_COLORS, CompareVennIcon } from './CompareVennIcon';

interface Props {
  filters: CommitFilters;
  branches: BranchInfo[];
  tags: TagInfo[];
  repos: RepoMeta[];
  onFilterChange: (key: keyof CommitFilters, value: string) => void;
  onCompareChange: (compare: CompareRange | null) => void;
  compareCounts: CompareCounts | null;
}

function useIsLightTheme() {
  const [light, setLight] = useState(() => document.body.classList.contains('vscode-light'));
  useEffect(() => {
    const obs = new MutationObserver(() => setLight(document.body.classList.contains('vscode-light')));
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return light;
}

export function CommitFiltersBar({ filters, branches, tags, repos, onFilterChange, onCompareChange, compareCounts }: Props) {
  const isLight = useIsLightTheme();
  useEffect(() => {
    const id = 'gitcharm-filter-field-focus';
    const s = document.getElementById(id) ?? document.createElement('style');
    s.id = id;
    s.textContent = `[data-filter-field]:focus-within { border-color: var(--vscode-focusBorder) !important; outline: none; }
[data-filter-chip]:hover { background: var(--vscode-toolbar-hoverBackground) !important; }`;
    if (!s.parentNode) document.head.appendChild(s);
  }, []);
  const reposInView = filters.repoId ? repos.filter(r => r.id === filters.repoId) : repos;
  const visibleBranches = filters.repoId ? branches.filter(b => b.repoId === filters.repoId) : branches;
  const visibleTags = filters.repoId ? tags.filter(t => t.repoId === filters.repoId) : tags;
  const groupedBranches = groupByName(visibleBranches);
  const groupedTags = groupByName(visibleTags);


  return (
    <div style={styles.bar}>
        <DebouncedInput
          value={filters.text}
          placeholder={l10n.t('Text or hash')}
          icon="search"
          onChange={v => onFilterChange('text', v)}
          debounceMs={600}
          width={200}
        />

        {/* Branch / Tag — or, in compare mode, the two compared refs */}
        {filters.compare ? (
          <CompareControls
            compare={filters.compare}
            branches={groupedBranches}
            tags={groupedTags}
            reposInView={reposInView}
            isLight={isLight}
            counts={compareCounts}
            onChange={onCompareChange}
          />
        ) : (
          <BranchTagPicker
            compact
            value={filters.branch}
            branches={groupedBranches}
            tags={groupedTags}
            onChange={v => onFilterChange('branch', v)}
            isLight={isLight}
          />
        )}

        <TextFilterButton
          label={l10n.t('User')}
          value={filters.author}
          placeholder={l10n.t('Author…')}
          icon="person"
          onChange={v => onFilterChange('author', v)}
        />
        <DateRangePicker
          from={filters.dateFrom}
          to={filters.dateTo}
          onFromChange={v => onFilterChange('dateFrom', v)}
          onToChange={v => onFilterChange('dateTo', v)}
        />
        <TextFilterButton
          label={l10n.t('Path')}
          value={filters.path}
          displayValue={pathChipLabel(filters.path)}
          placeholder={l10n.t('Path…')}
          icon="file"
          multiline
          onChange={v => onFilterChange('path', v)}
        />
      </div>
  );
}

function AnchoredPopover({ anchorRef, align = 'right', gap = 4, matchAnchorWidth = false, style, onClose, children }: {
  anchorRef: React.RefObject<HTMLElement | null>;
  align?: 'left' | 'right';
  gap?: number;
  matchAnchorWidth?: boolean;
  style?: React.CSSProperties;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width?: number } | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const el = popRef.current;
    if (!anchor || !el) return;
    const a = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 4;
    const w = matchAnchorWidth ? a.width : el.offsetWidth;
    const h = el.offsetHeight;
    const rawLeft = align === 'right' ? a.right - w : a.left;
    const left = Math.max(margin, Math.min(rawLeft, vw - w - margin));
    const belowTop = a.bottom + gap;
    const top = belowTop + h + margin <= vh ? belowTop : Math.max(margin, a.top - h - gap);
    setPos({ left, top, width: matchAnchorWidth ? a.width : undefined });
  }, [anchorRef, align, gap, matchAnchorWidth]);

  useEffect(() => {
    function onOut(e: MouseEvent) {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target)) return;
      if (popRef.current?.contains(target)) return;
      onClose();
    }
    const onBlur = () => onClose();
    const onResize = () => onClose();
    document.addEventListener('mousedown', onOut);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onOut);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
    };
  }, [anchorRef, onClose]);

  return createPortal(
    <div
      ref={popRef}
      style={{
        ...style,
        position: 'fixed',
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        right: 'auto',
        bottom: 'auto',
        marginTop: 0,
        ...(pos?.width != null ? { width: pos.width } : null),
        zIndex: 3000,
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

/* ─── Compare labels ──────────────────────────────────────────────────────── */

/**
 * Display names for a compare range. `defaultName` is the default branch shared by every
 * repo in view, or null when the repos disagree or none report one — the host still
 * resolves each repo's own default, this only affects what the labels say.
 */
export function compareLabels(compare: CompareRange, repos: RepoMeta[]): { target: string; base: string; defaultName: string | null } {
  const names = new Set(repos.map(r => r.defaultBranch ?? ''));
  const defaultName = names.size === 1 && !names.has('') ? [...names][0] : null;
  return {
    target: compare.target || 'HEAD',
    base: compare.base || defaultName || l10n.t('the default branch'),
    defaultName,
  };
}

/* ─── DebouncedInput ──────────────────────────────────────────────────────── */

/** Last path segment for the filter chip. The dropdown keeps the full path. */
function pathChipLabel(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : path;
}

function DebouncedInput({ value, placeholder, icon, onChange, width, minWidth = 160, maxWidth: _maxWidth, debounceMs, autoFocus, onEscape, multiline }: {
  value: string;
  placeholder: string;
  icon: string;
  onChange: (v: string) => void;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  debounceMs: number;
  autoFocus?: boolean;
  onEscape?: () => void;
  multiline?: boolean;
}) {
  // Local display value so typing feels instant; fires onChange after debounce
  const [local, setLocal] = useState(value);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  // Keep local in sync when external value changes (e.g. clear)
  useEffect(() => { setLocal(value); }, [value]);

  // Grow the path field with its wrapped text so the dropdown shows the whole path.
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 80)}px`;
  }, [local, multiline]);

  function handleChange(v: string) {
    setLocal(v);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => onChange(v), debounceMs);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (isImeComposing(e)) return;
    if (e.key === 'Escape') {
      if (onEscape) { onEscape(); return; }
      handleChange('');
      e.currentTarget.blur();
    }
    if (e.key === 'Enter') {
      if (multiline) e.preventDefault();
      if (!local.trim()) handleChange('');
    }
  }

  return (
    <div data-filter-field="" style={{
      ...styles.fieldWrap,
      ...(multiline ? { height: 'auto', alignItems: 'flex-start', padding: '4px 8px' } : null),
      ...(width
        ? { width, maxWidth: width, flexShrink: 0 }
        : { flex: 1, minWidth }),
    }}>
      <Codicon name={icon} style={{ ...styles.fieldIcon, ...(multiline ? { marginTop: '2px' } : null) }} />
      {multiline ? (
        <textarea
          ref={areaRef}
          style={styles.fieldArea}
          placeholder={placeholder}
          value={local}
          autoFocus={autoFocus}
          rows={1}
          spellCheck={false}
          onChange={e => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
        />
      ) : (
      <input
        style={styles.fieldInput}
        type="text"
        placeholder={placeholder}
        value={local}
        autoFocus={autoFocus}
        onChange={e => handleChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />
      )}
      {local && (
        <button style={styles.fieldClear} onClick={() => handleChange('')} tabIndex={-1}>
          <Codicon name="close" style={{ fontSize: '10px' }} />
        </button>
      )}
    </div>
  );
}

/** "Branch" until a value is set, then "Branch: main ×". Menus add a chevron while empty. */
function FilterChip({ label, value, displayValue, open, chevron, title, onClick, onClear, icon, accent }: {
  label: string;
  value: string;
  /** Chip text when it should stay shorter than `value`. The tooltip keeps `value`. */
  displayValue?: string;
  open: boolean;
  chevron?: boolean;
  title?: string;
  onClick: () => void;
  onClear?: () => void;
  /** Leading icon. Compare chips use it, tinted with `accent`. */
  icon?: string;
  /** Tints the icon and the text, so the two compare sides stay distinct. */
  accent?: string;
}) {
  const shown = displayValue ?? value;
  const text = label ? (shown ? `${label}: ${shown}` : label) : shown;
  return (
    <button
      type="button"
      data-filter-chip=""
      title={title || text}
      style={styles.filterChip(open)}
      onClick={onClick}
    >
      {icon && (
        <Codicon name={icon} style={{ fontSize: '12px', flexShrink: 0, opacity: accent ? 1 : 0.7, color: accent }} />
      )}
      <span style={{ ...styles.filterChipText, ...(accent ? { color: accent } : null) }}>{text}</span>
      {value && onClear ? (
        <span style={styles.fieldClear} onClick={e => { e.stopPropagation(); onClear(); }}>
          <Codicon name="close" style={{ fontSize: '10px' }} />
        </span>
      ) : chevron ? (
        <Codicon name="chevron-down" style={{ fontSize: '10px', opacity: 0.55, flexShrink: 0 }} />
      ) : null}
    </button>
  );
}

/** A text chip. The field itself opens underneath, so the bar stays one line. */
function TextFilterButton({ label, value, displayValue, placeholder, icon, onChange, multiline }: {
  label: string;
  value: string;
  displayValue?: string;
  placeholder: string;
  icon: string;
  onChange: (v: string) => void;
  /** Wrap the dropdown field so a long value, such as a path, stays fully visible. */
  multiline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);

  return (
    <div ref={wrapRef} style={styles.chipSlot}>
      <FilterChip
        label={label}
        value={value}
        displayValue={displayValue}
        open={open}
        title={value || placeholder}
        onClick={() => setOpen(o => !o)}
        onClear={() => onChange('')}
      />
      {open && (
        <AnchoredPopover
          anchorRef={wrapRef}
          align="right"
          gap={4}
          style={{ ...styles.textPopover, ...(multiline ? { width: '360px' } : null) }}
          onClose={close}
        >
          <DebouncedInput
            value={value}
            placeholder={placeholder}
            icon={icon}
            onChange={onChange}
            debounceMs={600}
            width={multiline ? 360 : 240}
            multiline={multiline}
            autoFocus
            onEscape={close}
          />
        </AnchoredPopover>
      )}
    </div>
  );
}

interface NamedRef {
  name: string;
  isRemote?: boolean;
}

function groupByName(items: Array<{ name: string; isRemote?: boolean }>): NamedRef[] {
  const map = new Map<string, NamedRef>();
  for (const item of items) {
    if (!map.has(item.name)) {
      map.set(item.name, { name: item.name, isRemote: item.isRemote });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/* ─── CompareControls ─────────────────────────────────────────────────────── */

const COMPARE_MODES: readonly CompareMode[] = ['ahead', 'behind', 'both'];

function CompareControls({ compare, branches, tags, reposInView, isLight, counts, onChange }: {
  compare: CompareRange;
  branches: NamedRef[];
  tags: NamedRef[];
  reposInView: RepoMeta[];
  isLight: boolean;
  counts: CompareCounts | null;
  onChange: (compare: CompareRange) => void;
}) {
  const { target, base, defaultName } = compareLabels(compare, reposInView);
  const baseDefaultLabel = defaultName ? l10n.t('Default branch ({0})', defaultName) : l10n.t('Default branch');
  const mode = compare.mode ?? 'ahead';
  const showsCommitsOf = l10n.t('Show commits on this branch');
  const notOn = l10n.t('…that aren\'t on this branch');
  const titles: Record<CompareMode, [string, string]> = {
    ahead: [showsCommitsOf, notOn],
    behind: [notOn, showsCommitsOf],
    both: [l10n.t('Compare this branch…'), l10n.t('…with this branch')],
  };
  const [targetTitle, baseTitle] = titles[mode];
  const nextMode = COMPARE_MODES[(COMPARE_MODES.indexOf(mode) + 1) % COMPARE_MODES.length];
  return (
    <div style={styles.compareGroup}>
      <BranchTagPicker
        compact
        value={compare.target}
        branches={branches}
        tags={tags}
        onChange={target => onChange({ ...compare, target })}
        isLight={isLight}
        allLabel={l10n.t('HEAD (current branch)')}
        placeholder="HEAD"
        titleText={targetTitle}
        accentColor={COMPARE_SIDE_COLORS.target}
      />
      <CompareModeButton
        mode={mode}
        target={target}
        base={base}
        counts={counts}
        onClick={() => onChange({ ...compare, mode: nextMode })}
      />
      <BranchTagPicker
        compact
        value={compare.base}
        branches={branches}
        tags={tags}
        onChange={base => onChange({ ...compare, base })}
        isLight={isLight}
        allLabel={baseDefaultLabel}
        placeholder={defaultName || l10n.t('Default')}
        titleText={baseTitle}
        accentColor={COMPARE_SIDE_COLORS.base}
      />
    </div>
  );
}

/**
 * Cycles the compare mode. The Venn icon fills the side(s) the mode shows; each side's
 * count sits next to its own picker in that side's color, dimmed when the mode hides it.
 */
function CompareModeButton({ mode, target, base, counts, onClick }: {
  mode: CompareMode;
  target: string;
  base: string;
  counts: CompareCounts | null;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  const description: Record<CompareMode, string> = {
    ahead: l10n.t("Commits on {0} that aren't on {1}", target, base),
    behind: l10n.t("Commits on {0} that aren't on {1}", base, target),
    both: l10n.t('Commits on only one of {0} and {1}', target, base),
  };
  const countLines = counts
    ? [l10n.t('{0} only on {1}', counts.target, target), l10n.t('{0} only on {1}', counts.base, base)]
    : [];
  const title = [description[mode], ...countLines, l10n.t('Click to switch the comparison mode')].join('\n');
  const count = (n: number, side: 'target' | 'base', active: boolean) => (
    <span style={{ ...styles.compareCount, color: COMPARE_SIDE_COLORS[side], opacity: active ? 1 : 0.45 }}>{n}</span>
  );
  return (
    <button
      type="button"
      style={{ ...styles.compareModeBtn, ...(hover ? styles.compareModeBtnHover : null) }}
      title={title}
      aria-label={description[mode]}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {counts && count(counts.target, 'target', mode !== 'behind')}
      <CompareVennIcon target={mode !== 'behind'} base={mode !== 'ahead'} />
      {counts && count(counts.base, 'base', mode !== 'ahead')}
    </button>
  );
}

/* ─── BranchTagPicker ─────────────────────────────────────────────────────── */

function BranchTagPicker({ value, branches, tags, onChange, width, isLight, allLabel = l10n.t('All branches & tags'), placeholder = l10n.t('Branch / Tag…'), titleText = l10n.t('Filter by branch or tag'), accentColor, compact = false }: {
  value: string;
  branches: NamedRef[];
  tags: NamedRef[];
  onChange: (v: string) => void;
  width?: number;
  isLight: boolean;
  allLabel?: string;
  placeholder?: string;
  titleText?: string;
  /** Colors the icon and label: a compare side's color. */
  accentColor?: string;
  /** A borderless chip, like the other filters. Compare uses this too, tinted by `accentColor`. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  const q = query.toLowerCase();
  const displayedBranches = q ? branches.filter(o => o.name.toLowerCase().includes(q)) : branches;
  const displayedTags = q ? tags.filter(o => o.name.toLowerCase().includes(q)) : tags;
  const displayedLocalBranches = displayedBranches.filter(b => !b.isRemote);
  const displayedRemoteBranches = displayedBranches.filter(b => b.isRemote);
  const isEmpty = displayedBranches.length === 0 && displayedTags.length === 0;

  const isTag = value ? tags.some(t => t.name === value) : false;
  const buttonIcon = isTag ? 'tag' : 'git-branch';

  useEffect(() => { if (!open) setQuery(''); }, [open]);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div ref={wrapRef} style={width ? { position: 'relative', width, maxWidth: width } : compact ? styles.chipSlot : styles.comparePicker}>
      {compact ? (
        <FilterChip
          label={accentColor ? '' : l10n.t('Branch')}
          value={value}
          displayValue={accentColor && !value ? placeholder : undefined}
          open={open}
          chevron
          title={value || titleText}
          icon={accentColor ? buttonIcon : undefined}
          accent={accentColor}
          onClick={() => setOpen(o => !o)}
          onClear={() => onChange('')}
        />
      ) : (
      <button
        type="button"
        style={{ ...styles.pickerBtn(!!value, open), maxWidth: '100%', minWidth: 0 }}
        onClick={() => setOpen(o => !o)}
        title={value || titleText}
      >
        <Codicon name={buttonIcon} style={accentColor ? { ...styles.fieldIcon, color: accentColor, opacity: 1 } : styles.fieldIcon} />
        <span style={
          value
            ? (accentColor ? { ...styles.pickerLabelActive, color: accentColor } : styles.pickerLabelActive)
            // A colored placeholder is the compare's default ref, not a hint: dimmed less
            : { ...styles.pickerLabelPlaceholder, ...(accentColor ? { color: accentColor, opacity: 0.8 } : { opacity: isLight ? 0.8 : 0.4 }) }
        }>
          {value || placeholder}
        </span>
        <Codicon name={open ? 'chevron-up' : 'chevron-down'} style={{ fontSize: '10px', opacity: 0.5, flexShrink: 0 }} />
      </button>
      )}

      {open && (
        <AnchoredPopover
          anchorRef={wrapRef}
          align={compact ? 'right' : 'left'}
          gap={2}
          matchAnchorWidth={!compact}
          style={compact ? { ...styles.dropdown, width: '260px', minWidth: '260px' } : styles.dropdown}
          onClose={close}
        >
          <div style={styles.dropdownSearch}>
            <Codicon name="search" style={{ fontSize: '11px', opacity: 0.5, flexShrink: 0 }} />
            <input
              autoFocus
              style={styles.dropdownInput}
              placeholder={l10n.t('Filter…')}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (isImeComposing(e)) return; if (e.key === 'Escape') setOpen(false); }}
            />
          </div>
          <div style={styles.dropdownList}>
            <div
              style={styles.dropdownItem(!value)}
              onClick={() => { onChange(''); setOpen(false); }}
            >
              <span style={{ opacity: 0.5, fontSize: '12px' }}>{allLabel}</span>
            </div>
            {displayedLocalBranches.length > 0 && (
              <div style={styles.dropdownGroupLabel}>{l10n.t('Local Branches')}</div>
            )}
            {displayedLocalBranches.map(({ name, isRemote }) => (
              <div
                key={`b:${name}`}
                style={styles.dropdownItem(value === name)}
                onClick={() => { onChange(name); setOpen(false); }}
              >
                <Codicon name={isRemote ? 'cloud' : 'git-branch'} style={{ fontSize: '12px', opacity: 0.55, flexShrink: 0 }} />
                <span style={styles.dropdownItemLabel}>{name}</span>
                {value === name && <Codicon name="check" style={{ fontSize: '11px', opacity: 0.8, flexShrink: 0 }} />}
              </div>
            ))}
            {displayedRemoteBranches.length > 0 && (
              <div style={styles.dropdownGroupLabel}>{l10n.t('Remote Branches')}</div>
            )}
            {displayedRemoteBranches.map(({ name, isRemote }) => (
              <div
                key={`b:${name}`}
                style={styles.dropdownItem(value === name)}
                onClick={() => { onChange(name); setOpen(false); }}
              >
                <Codicon name={isRemote ? 'cloud' : 'git-branch'} style={{ fontSize: '12px', opacity: 0.55, flexShrink: 0 }} />
                <span style={styles.dropdownItemLabel}>{name}</span>
                {value === name && <Codicon name="check" style={{ fontSize: '11px', opacity: 0.8, flexShrink: 0 }} />}
              </div>
            ))}
            {displayedTags.length > 0 && (
              <div style={styles.dropdownGroupLabel}>{l10n.t('Tags')}</div>
            )}
            {displayedTags.map(({ name }) => (
              <div
                key={`t:${name}`}
                style={styles.dropdownItem(value === name)}
                onClick={() => { onChange(name); setOpen(false); }}
              >
                <Codicon name="tag" style={{ fontSize: '12px', opacity: 0.55, flexShrink: 0 }} />
                <span style={styles.dropdownItemLabel}>{name}</span>
                {value === name && <Codicon name="check" style={{ fontSize: '11px', opacity: 0.8, flexShrink: 0 }} />}
              </div>
            ))}
            {isEmpty && (
              <div style={styles.dropdownEmpty}>{l10n.t('No matches')}</div>
            )}
          </div>
        </AnchoredPopover>
      )}
    </div>
  );
}

/* ─── RepoTabs ────────────────────────────────────────────────────────────── */

export function RepoTabs({ value, repos, onChange }: {
  value: string | null;
  repos: RepoMeta[];
  onChange: (repoId: string) => void;
}) {
  const selectedId = value && repos.some(repo => repo.id === value)
    ? value
    : (repos[0]?.id ?? null);

  // Ctrl/Cmd+Alt+1…9 and [ / ] switch tab — kept here so they work even with the filters bar hidden.
  useEffect(() => {
    if (repos.length <= 1) return;

    function onKeyDown(event: KeyboardEvent) {
      if (!(event.altKey && (event.ctrlKey || event.metaKey))) return;

      let nextRepoId: string | undefined;
      if (/^[1-9]$/.test(event.key)) {
        nextRepoId = repos[Number(event.key) - 1]?.id;
      } else if (event.key === '[' || event.key === ']') {
        const currentIndex = Math.max(0, repos.findIndex(repo => repo.id === selectedId));
        const delta = event.key === '[' ? -1 : 1;
        nextRepoId = repos[(currentIndex + delta + repos.length) % repos.length]?.id;
      }

      if (nextRepoId === undefined || nextRepoId === selectedId) return;
      event.preventDefault();
      onChange(nextRepoId);
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, onChange, repos]);

  // With many repos (submodules) the tabs overflow. A mouse wheel only scrolls vertically,
  // which this strip can't, so turn it into horizontal scrolling — as VS Code's editor tabs
  // do. Native listener: React's wheel handlers are passive and can't preventDefault.
  const tabsRef = useRef<HTMLDivElement>(null);
  const hasTabs = repos.length > 1;
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    function onWheel(event: WheelEvent) {
      if (!el || event.deltaY === 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (el.scrollWidth <= el.clientWidth) return;
      event.preventDefault();
      el.scrollLeft += event.deltaY;
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [hasTabs]);

  // The store hands over a new `repos` array on every LOG_INIT_DATA — each page of commits,
  // each ref change — even when the repos are the same. Key on their ids instead, or the
  // effects below re-run mid-scroll and snap the strip back to the selected tab.
  const repoIdsKey = repos.map(repo => repo.id).join('\n');

  // Keep the selected tab in view, e.g. after picking it with a shortcut or from the sidebar.
  useEffect(() => {
    tabsRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedId, repoIdsKey]);

  const thumb = useHorizontalThumb(tabsRef, hasTabs, repoIdsKey);

  if (!hasTabs) return null;

  return (
    <div style={styles.repoTabsWrap}>
      <div ref={tabsRef} className="gitcharm-scroll-viewport" style={styles.repoTabs} role="tablist" aria-label={l10n.t('Repositories')}>
        {repos.map((repo, index) => (
          <button
            key={repo.id}
            type="button"
            role="tab"
            aria-selected={selectedId === repo.id}
            style={styles.repoTab(selectedId === repo.id)}
            onClick={() => onChange(repo.id)}
            title={`${repo.name}${index < 9 ? ` (${shortcut(['mod', 'alt'], String(index + 1))})` : ''}`}
          >
            <span style={{ ...styles.repoDot, background: repo.color }} />
            <span style={styles.repoTabLabel}>{repo.name}</span>
          </button>
        ))}
      </div>
      {thumb.width > 0 && (
        <div style={styles.repoTabsTrack} onMouseDown={thumb.onTrackMouseDown}>
          <div
            style={styles.repoTabsThumb(thumb.left, thumb.width, thumb.dragging, thumb.hovered)}
            onMouseDown={thumb.onThumbMouseDown}
            onMouseEnter={() => thumb.setHovered(true)}
            onMouseLeave={() => thumb.setHovered(false)}
          />
        </div>
      )}
    </div>
  );
}

/**
 * A horizontal scrollbar for the repo tab strip that is always visible while the tabs
 * overflow, and draggable. The native one is hidden: in a webview it only shows up as a
 * faint line on hover, too thin to grab, so with many repos the tabs past the edge were
 * reachable only with a trackpad or the wheel.
 */
function useHorizontalThumb(ref: React.RefObject<HTMLDivElement | null>, enabled: boolean, contentKey: unknown) {
  const [geometry, setGeometry] = useState({ left: 0, width: 0 });
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el || el.scrollWidth <= el.clientWidth) { setGeometry({ left: 0, width: 0 }); return; }
    const width = Math.max(Math.round(el.clientWidth / el.scrollWidth * el.clientWidth), 24);
    const left = Math.round(el.scrollLeft / (el.scrollWidth - el.clientWidth) * (el.clientWidth - width));
    setGeometry(prev => (prev.left === left && prev.width === width ? prev : { left, width }));
  }, [ref]);

  useEffect(() => {
    ensureScrollbarHideStyle();
    const el = ref.current;
    if (!enabled || !el) return;
    update();
    el.addEventListener('scroll', update, { passive: true });
    // Resizing the panel or the tabs' own width (a repo added, a tab turning bold) both change the overflow.
    const observer = new ResizeObserver(update);
    observer.observe(el);
    Array.from(el.children).forEach(child => observer.observe(child));
    return () => { el.removeEventListener('scroll', update); observer.disconnect(); };
  }, [ref, enabled, update, contentKey]);

  const onThumbMouseDown = useCallback((event: React.MouseEvent) => {
    const el = ref.current;
    if (!el || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startScroll = el.scrollLeft;
    const thumbWidth = Math.max(Math.round(el.clientWidth / el.scrollWidth * el.clientWidth), 24);
    // Pixels of scroll per pixel of thumb travel.
    const ratio = (el.scrollWidth - el.clientWidth) / Math.max(1, el.clientWidth - thumbWidth);
    setDragging(true);
    function onMove(e: MouseEvent) { if (el) el.scrollLeft = startScroll + (e.clientX - startX) * ratio; }
    function onUp() {
      setDragging(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [ref]);

  // A click on the track beside the thumb pages toward it, like a native scrollbar.
  const onTrackMouseDown = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || event.button !== 0) return;
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const direction = x < geometry.left ? -1 : 1;
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  }, [ref, geometry.left]);

  return { ...geometry, dragging, hovered, setHovered, onThumbMouseDown, onTrackMouseDown };
}

/* ─── DateRangePicker ─────────────────────────────────────────────────────── */

function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat(dateLocale, { month: 'short', year: 'numeric' }).format(new Date(year, month, 1));
}

/** First weekday of the calendar grid as a Date#getDay() index (Monday for it-IT/en-GB, Sunday for en-US). */
function weekStartDay(): number {
  try {
    const loc = new Intl.Locale(dateLocale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const firstDay = loc.getWeekInfo?.().firstDay ?? loc.weekInfo?.firstDay; // 1 = Monday … 7 = Sunday
    return firstDay ? firstDay % 7 : 0;
  } catch {
    return 0;
  }
}

/** Short weekday names in grid order, starting from weekStartDay(). */
function weekdayLabels(start: number): string[] {
  const fmt = new Intl.DateTimeFormat(dateLocale, { weekday: 'short' });
  // 2023-01-01 was a Sunday.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + start + i)));
}

function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function parseYMD(s: string): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}

function CalendarMonth({ year, month, from, to, hovered, onDay, onHover }: {
  year: number; month: number;
  from: Date | null; to: Date | null; hovered: Date | null;
  onDay: (d: Date) => void;
  onHover: (d: Date | null) => void;
}) {
  const weekStart = weekStartDay();
  const leadingBlanks = (new Date(year, month, 1).getDay() - weekStart + 7) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  const rangeEnd = hovered ?? to;

  return (
    <div style={calStyles.month}>
      <div style={calStyles.monthTitle}>{monthLabel(year, month)}</div>
      <div style={calStyles.grid}>
        {weekdayLabels(weekStart).map((d, i) => <div key={i} style={calStyles.dayHeader}>{d}</div>)}
        {cells.map((date, i) => {
          if (!date) return <div key={`e${i}`} />;
          const ymd = toYMD(date);
          const isFrom = from ? toYMD(from) === ymd : false;
          const isTo = to ? toYMD(to) === ymd : false;
          const isHovered = hovered ? toYMD(hovered) === ymd : false;
          const lo = from && rangeEnd ? (from <= rangeEnd ? from : rangeEnd) : null;
          const hi = from && rangeEnd ? (from <= rangeEnd ? rangeEnd : from) : null;
          const inRange = lo && hi ? date > lo && date < hi : false;
          const isEdge = isFrom || isTo || isHovered;
          return (
            <div
              key={ymd}
              style={calStyles.day(isEdge, inRange, isFrom || (isHovered && !from))}
              onClick={() => onDay(date)}
              onMouseEnter={() => onHover(date)}
              onMouseLeave={() => onHover(null)}
            >
              {date.getDate()}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DateRangePicker({ from, to, onFromChange, onToChange }: {
  from: string; to: string;
  onFromChange: (v: string) => void;
  onToChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<Date | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const today = new Date();
  const fromDate = parseYMD(from);
  const toDate = parseYMD(to);

  // Show left calendar around "from" date, right around "to" or next month
  const initLeft = fromDate ?? new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const initRight = toDate ?? new Date(today.getFullYear(), today.getMonth(), 1);
  const [leftYM, setLeftYM] = useState({ y: initLeft.getFullYear(), m: initLeft.getMonth() });
  const [rightYM, setRightYM] = useState({ y: initRight.getFullYear(), m: initRight.getMonth() });

  const close = useCallback(() => setOpen(false), []);

  function handleDay(date: Date) {
    const ymd = toYMD(date);
    if (!from || (from && to)) {
      // Start new selection
      onFromChange(ymd);
      onToChange('');
    } else {
      // Complete selection — ensure from <= to
      const f = parseYMD(from)!;
      if (date < f) { onFromChange(ymd); onToChange(from); }
      else { onToChange(ymd); }
      setOpen(false);
    }
  }

  function navLeft(dir: -1 | 1) {
    setLeftYM(p => {
      let m = p.m + dir, y = p.y;
      if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
      return { y, m };
    });
  }
  function navRight(dir: -1 | 1) {
    setRightYM(p => {
      let m = p.m + dir, y = p.y;
      if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
      return { y, m };
    });
  }

  const rangeLabel = from && to ? `${from} → ${to}` : from ? `${from} → …` : '';
  // Same year reads "2026-01-01 → 03-02", so a full row of filters can still show the range.
  const chipValue = from && to && from.slice(0, 4) === to.slice(0, 4) ? `${from} → ${to.slice(5)}` : rangeLabel;

  return (
    <div ref={wrapRef} style={styles.chipSlot}>
      <FilterChip
        label={l10n.t('Date')}
        value={chipValue}
        open={open}
        chevron
        title={rangeLabel || l10n.t('From → To')}
        onClick={() => setOpen(o => !o)}
        onClear={() => { onFromChange(''); onToChange(''); }}
      />

      {open && (
        <AnchoredPopover anchorRef={wrapRef} align="right" gap={4} style={calStyles.popup} onClose={close}>
          {/* Left calendar */}
          <div style={calStyles.calCol}>
            <div style={calStyles.navRow}>
              <button style={calStyles.navBtn} onClick={() => navLeft(-1)}><Codicon name="chevron-left" style={{ fontSize: '12px' }} /></button>
              <span style={calStyles.navLabel}>{monthLabel(leftYM.y, leftYM.m)}</span>
              <button style={calStyles.navBtn} onClick={() => navLeft(1)}><Codicon name="chevron-right" style={{ fontSize: '12px' }} /></button>
            </div>
            <CalendarMonth year={leftYM.y} month={leftYM.m} from={fromDate} to={toDate} hovered={hovered} onDay={handleDay} onHover={setHovered} />
          </div>

          <div style={calStyles.divider} />

          {/* Right calendar */}
          <div style={calStyles.calCol}>
            <div style={calStyles.navRow}>
              <button style={calStyles.navBtn} onClick={() => navRight(-1)}><Codicon name="chevron-left" style={{ fontSize: '12px' }} /></button>
              <span style={calStyles.navLabel}>{monthLabel(rightYM.y, rightYM.m)}</span>
              <button style={calStyles.navBtn} onClick={() => navRight(1)}><Codicon name="chevron-right" style={{ fontSize: '12px' }} /></button>
            </div>
            <CalendarMonth year={rightYM.y} month={rightYM.m} from={fromDate} to={toDate} hovered={hovered} onDay={handleDay} onHover={setHovered} />
          </div>
        </AnchoredPopover>
      )}
    </div>
  );
}

const calStyles = {
  popup: {
    position: 'absolute' as const,
    top: 'calc(100% + 4px)',
    right: 0,
    zIndex: 300,
    background: 'var(--vscode-dropdown-background, var(--vscode-editor-background))',
    border: '1px solid var(--vscode-dropdown-border, var(--vscode-input-border, rgba(128,128,128,0.35)))',
    borderRadius: '6px',
    boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
    display: 'flex',
    flexDirection: 'row' as const,
    gap: '0',
    padding: '10px',
  },
  calCol: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '6px',
    minWidth: '168px',
  },
  divider: {
    width: '1px',
    background: 'var(--vscode-panel-border)',
    margin: '0 10px',
    alignSelf: 'stretch',
  },
  navRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: '2px',
  },
  navBtn: {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    color: 'var(--vscode-foreground)',
    opacity: 0.6,
    padding: '2px 4px',
    display: 'flex',
    alignItems: 'center',
    borderRadius: '3px',
  } as React.CSSProperties,
  navLabel: {
    fontSize: '12px',
    fontWeight: 600,
    color: 'var(--vscode-foreground)',
  } as React.CSSProperties,
  month: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '4px',
  },
  monthTitle: { display: 'none' },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(7, 1fr)',
    gap: '1px',
  },
  dayHeader: {
    fontSize: '10px',
    textAlign: 'center' as const,
    opacity: 0.4,
    color: 'var(--vscode-foreground)',
    padding: '2px 0',
    fontWeight: 600,
  },
  day: (isEdge: boolean, inRange: boolean, _isStart: boolean): React.CSSProperties => ({
    fontSize: '11px',
    textAlign: 'center',
    padding: '3px 1px',
    borderRadius: '3px',
    cursor: 'pointer',
    userSelect: 'none',
    background: isEdge
      ? 'var(--vscode-list-activeSelectionBackground)'
      : inRange
      ? 'var(--vscode-list-inactiveSelectionBackground)'
      : 'transparent',
    color: isEdge
      ? 'var(--vscode-list-activeSelectionForeground)'
      : 'var(--vscode-foreground)',
    fontWeight: isEdge ? 700 : 'normal',
    opacity: 1,
  }),
};

/* ─── Styles ──────────────────────────────────────────────────────────────── */

const styles = {
  repoTabsWrap: {
    borderBottom: '1px solid var(--vscode-panel-border)',
    background: 'var(--vscode-sideBar-background)',
    flexShrink: 0,
  },
  repoTabs: {
    display: 'flex',
    gap: '2px',
    overflowX: 'auto' as const,
    overflowY: 'hidden' as const,
    // The native scrollbar is hidden in favor of the always-visible track below
    scrollbarWidth: 'none' as const,
  },
  repoTabsTrack: {
    position: 'relative' as const,
    height: '6px',
  },
  repoTabsThumb: (left: number, width: number, dragging: boolean, hovered: boolean): React.CSSProperties => ({
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: `${left}px`,
    width: `${width}px`,
    background: dragging
      ? 'var(--vscode-scrollbarSlider-activeBackground)'
      : hovered
        ? 'var(--vscode-scrollbarSlider-hoverBackground)'
        : 'var(--vscode-scrollbarSlider-background)',
  }),
  repoTab: (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    maxWidth: '180px',
    padding: active ? '5px 12px' : '5px 10px',
    background: 'transparent',
    border: 'none',
    borderBottom: active
      ? '2px solid var(--vscode-focusBorder)'
      : '2px solid transparent',
    cursor: 'pointer',
    fontFamily: 'var(--vscode-font-family)',
    fontSize: '12px',
    fontWeight: active ? 600 : 400,
    whiteSpace: 'nowrap',
    opacity: active ? 1 : 0.6,
    color: 'var(--vscode-foreground)',
    flexShrink: 0,
    transition: 'opacity 0.1s, border-color 0.1s',
  }),
  repoTabLabel: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  bar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'nowrap' as const,
    gap: '6px',
    boxSizing: 'border-box' as const,
    height: '33px',
    padding: '0 8px',
    borderBottom: '1px solid var(--vscode-panel-border)',
    background: 'var(--vscode-sideBar-background)',
    flexShrink: 0,
    minWidth: 0,
  },
  chipSlot: {
    position: 'relative' as const,
    display: 'flex',
    flex: '0 1 auto',
    maxWidth: '220px',
    minWidth: 0,
  },
  comparePicker: {
    position: 'relative' as const,
    display: 'flex',
    flex: '0 1 auto',
    maxWidth: '220px',
    minWidth: 0,
  },
  filterChip: (open: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '3px',
    height: '24px',
    maxWidth: '100%',
    minWidth: 0,
    overflow: 'hidden',
    padding: '0 6px',
    background: open ? 'var(--vscode-toolbar-hoverBackground)' : 'transparent',
    border: 'none',
    borderRadius: '4px',
    color: 'var(--vscode-foreground)',
    fontSize: '12px',
    fontFamily: 'var(--vscode-font-family)',
    cursor: 'pointer',
  }),
  filterChipText: {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    minWidth: 0,
  },
  textPopover: {
    position: 'absolute' as const,
    top: 'calc(100% + 4px)',
    right: 0,
    zIndex: 220,
    width: '240px',
  },
  fieldWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    background: 'var(--vscode-input-background)',
    border: '1px solid var(--vscode-input-border, rgba(128,128,128,0.35))',
    borderRadius: '2px',
    padding: '0 8px',
    height: '24px',
    boxSizing: 'border-box' as const,
  },
  fieldIcon: {
    fontSize: '13px',
    opacity: 0.45,
    flexShrink: 0,
    lineHeight: 1,
  } as React.CSSProperties,
  fieldInput: {
    background: 'transparent',
    border: 'none',
    outline: 'none',
    color: 'var(--vscode-input-foreground)',
    fontSize: '12px',
    flex: 1,
    minWidth: 0,
    padding: 0,
  } as React.CSSProperties,
  fieldArea: {
    background: 'transparent',
    border: 'none',
    outline: 'none',
    color: 'var(--vscode-input-foreground)',
    fontSize: '12px',
    fontFamily: 'var(--vscode-font-family)',
    lineHeight: '16px',
    flex: 1,
    minWidth: 0,
    padding: 0,
    resize: 'none',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-all',
    maxHeight: '80px',
    overflow: 'auto',
  } as React.CSSProperties,
  fieldClear: {
    background: 'transparent',
    border: 'none',
    padding: '1px',
    cursor: 'pointer',
    color: 'var(--vscode-foreground)',
    opacity: 0.4,
    display: 'flex',
    alignItems: 'center',
    lineHeight: 1,
    flexShrink: 0,
  } as React.CSSProperties,
  pickerBtn: (active: boolean, open = false): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    height: '26px',
    padding: '0 8px',
    background: active ? 'var(--vscode-list-activeSelectionBackground)' : 'var(--vscode-input-background)',
    color: active ? 'var(--vscode-list-activeSelectionForeground)' : 'var(--vscode-input-foreground)',
    border: `1px solid ${open ? 'var(--vscode-focusBorder)' : 'var(--vscode-input-border, rgba(128,128,128,0.35))'}`,
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '12px',
    fontWeight: 'normal',
    boxSizing: 'border-box',
    maxWidth: '100%',
    overflow: 'hidden',
  }),
  pickerLabelActive: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    fontSize: '12px',
    color: 'var(--vscode-input-foreground)',
  },
  pickerLabelPlaceholder: {
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
    fontSize: '12px',
    fontWeight: 100,
    color: 'var(--vscode-input-foreground)',
    opacity: 0.4,
    textAlign: 'left' as const,
  },
  dropdown: {
    position: 'absolute' as const,
    top: '100%',
    left: 0,
    marginTop: '2px',
    zIndex: 200,
    background: 'var(--vscode-dropdown-background, var(--vscode-input-background))',
    border: '1px solid var(--vscode-dropdown-border, var(--vscode-input-border, rgba(128,128,128,0.35)))',
    borderRadius: '4px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
    width: '100%',
    boxSizing: 'border-box' as const,
    overflow: 'hidden',
  },
  dropdownSearch: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    padding: '5px 8px',
    borderBottom: '1px solid var(--vscode-panel-border)',
  },
  dropdownInput: {
    background: 'transparent',
    border: 'none',
    outline: 'none',
    color: 'var(--vscode-input-foreground)',
    fontSize: '12px',
    flex: 1,
    padding: 0,
  } as React.CSSProperties,
  dropdownList: {
    overflowY: 'auto' as const,
    maxHeight: '200px',
    padding: '3px 0',
  },
  dropdownItem: (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 10px',
    cursor: 'pointer',
    fontSize: '12px',
    background: active ? 'var(--vscode-list-activeSelectionBackground)' : 'transparent',
    color: active ? 'var(--vscode-list-activeSelectionForeground)' : 'var(--vscode-foreground)',
  }),
  dropdownItemLabel: {
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  dropdownEmpty: {
    padding: '6px 10px',
    fontSize: '11px',
    opacity: 0.5,
    color: 'var(--vscode-foreground)',
  },
  dropdownGroupLabel: {
    padding: '4px 10px 2px',
    fontSize: '10px',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.06em',
    opacity: 0.45,
    color: 'var(--vscode-foreground)',
  },
  repoDot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    flexShrink: 0,
    display: 'inline-block',
  } as React.CSSProperties,
  compareGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    flex: '0 1 auto',
    minWidth: 0,
  } as React.CSSProperties,
  compareModeBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    flexShrink: 0,
    height: '24px',
    padding: '0 4px',
    border: 'none',
    borderRadius: '4px',
    background: 'transparent',
    color: 'var(--vscode-foreground)',
    cursor: 'pointer',
  } as React.CSSProperties,
  compareModeBtnHover: {
    background: 'var(--vscode-toolbar-hoverBackground)',
  } as React.CSSProperties,
  compareCount: {
    fontSize: '11px',
    fontVariantNumeric: 'tabular-nums',
  } as React.CSSProperties,
};

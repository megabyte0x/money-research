import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './canvas.css';

const FORMATS = { timeline: 'Timeline', flow: 'Process flow', compare: 'Comparison', illustration: 'Illustration' };
const ENDPOINT = '/api/canvas/?action=';

function safeHref(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, window.location.href);
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}

async function request(action, signal, body) {
  const response = await fetch(ENDPOINT + action, {
    credentials: 'same-origin',
    signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data.error === 'string') {
    const err = new Error(data?.error || `Nanocode request failed (${response.status}).`);
    err.status = response.status;
    throw err;
  }
  return data;
}

function Citation({ item, sources, sourceId }) {
  const source = sources[item.citation - 1];
  if (!source) return null;
  const target = `${sourceId}-${item.citation}`;
  return <> <sup><a href={`#${target}`} aria-label={`Source ${item.citation}`} onClick={event => {
    // Moving to a canvas citation should not change the site's route hash.
    event.preventDefault();
    const source = document.getElementById(target);
    if (source) {
      source.closest('details').open = true;
      source.focus();
    }
  }}>[{item.citation}]</a></sup></>;
}

function Illustration({ shapes, count, active }) {
  const arrowId = useId();
  const drawings = shapes.slice(0, 80).flatMap((shape, index) => {
    const { kind, x, y, x2, y2, r, width, height, tone, label } = shape || {};
    const inRange = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
    if (!inRange(x, 640) || !inRange(y, 360)) return [];
    const color = tone === 'accent' || tone === 'muted' ? tone : 'ink';
    const props = { className: `rc-shape-${color}`, strokeWidth: 2 };
    const caption = typeof label === 'string' && label.trim() ? label.trim().slice(0, kind === 'text' ? 64 : 28) : '';
    if (kind === 'circle' && inRange(r, 320) && r > 0) {
      return <g key={index}>
        <circle {...props} cx={x} cy={y} r={r} />
        {caption && <text className="rc-shape-label" x={x} y={y} textAnchor="middle" dominantBaseline="central">{caption}</text>}
      </g>;
    }
    if (kind === 'rect' && inRange(width, 640) && inRange(height, 360) && width > 0 && height > 0) {
      return <g key={index}>
        <rect {...props} x={x} y={y} width={width} height={height} rx={3} />
        {caption && <text className="rc-shape-label" x={x + width / 2} y={y + height / 2} textAnchor="middle" dominantBaseline="central">{caption}</text>}
      </g>;
    }
    if ((kind === 'line' || kind === 'arrow') && inRange(x2, 640) && inRange(y2, 360)) {
      return <g key={index}>
        <line {...props} x1={x} y1={y} x2={x2} y2={y2} markerEnd={kind === 'arrow' ? `url(#${arrowId})` : undefined} />
        {caption && <text className="rc-shape-label rc-shape-edge-label" x={(x + x2) / 2} y={(y + y2) / 2 - 11} textAnchor="middle">{caption}</text>}
      </g>;
    }
    if (kind === 'text' && caption) {
      return <text key={index} className={`rc-shape-label rc-shape-text-${color}`} x={x} y={y} textAnchor="middle" dominantBaseline="central">{caption}</text>;
    }
    return [];
  });

  if (!drawings.length && !count) return <p>No supported illustration shapes were returned.</p>;
  const slot = active % 12;
  const nodes = Array.from({ length: Math.min(count - active + slot, 12) }, (_, index) => ({
    x: 80 + (index % 4) * 160,
    y: 80 + Math.floor(index / 4) * 100,
  }));
  return <svg className="rc-illustration" viewBox="0 0 640 360" role="img"
    aria-label={drawings.length ? 'Diagram illustration; see the accompanying explanation' : 'Numbered map of illustration notes'}>
    <defs>
      <marker id={arrowId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" className="rc-arrow-head" />
      </marker>
    </defs>
    {drawings.length ? drawings : <>
      <polyline className="rc-map-line" points={nodes.map(node => `${node.x},${node.y}`).join(' ')} />
      {nodes.map(({ x, y }, index) => <g key={index} className={index === slot ? 'rc-map-node rc-map-current' : 'rc-map-node'}>
        <circle cx={x} cy={y} r="28" />
        <text x={x} y={y} textAnchor="middle" dominantBaseline="central">{active - slot + index + 1}</text>
      </g>)}
    </>}
  </svg>;
}

function Visual({ turn, sourceId }) {
  const { items, kind, sources, shapes } = turn;
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [playing, setPlaying] = useState(false);
  const viewport = useRef(null);
  const item = items[active];
  const last = items.length - 1;
  const illustration = kind === 'illustration';
  const flow = kind === 'flow';
  const compare = kind === 'compare';

  useEffect(() => {
    if (!playing) return;
    if (active === last) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (document.hidden || !viewport.current?.getClientRects().length) setPlaying(false);
      else setActive(active + 1);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [playing, active, last]);

  useEffect(() => {
    const area = viewport.current;
    const current = area?.querySelector('[aria-current]');
    if (!current) return;
    const { left, right } = current.getBoundingClientRect();
    const bounds = area.getBoundingClientRect();
    if (left < bounds.left) area.scrollLeft += left - bounds.left - 10;
    else if (right > bounds.right) area.scrollLeft += right - bounds.right + 10;
  }, [active, zoom]);

  if (!items.length && (!illustration || !shapes.length)) return null;

  function select(index) {
    setPlaying(false);
    setActive(index);
  }

  return <div className={`rc-visual rc-visual-${kind}`}>
    <div className="rc-visual-bar">
      <span className="rc-label">{FORMATS[kind]} · Scroll to explore</span>
      <div className="rc-controls" role="group" aria-label="Canvas zoom">
        <button type="button" aria-label="Zoom out" disabled={zoom === 75} onClick={() => setZoom(zoom - 25)}>−</button>
        <button type="button" aria-label={`Reset zoom, currently ${zoom}%`} onClick={() => setZoom(100)}>{zoom}%</button>
        <button type="button" aria-label="Zoom in" disabled={zoom === 200} onClick={() => setZoom(zoom + 25)}>+</button>
      </div>
    </div>
    <div className="rc-viewport" role="region" aria-label={`${FORMATS[kind]} canvas (scroll to explore)`} tabIndex={0} ref={viewport}>
      <div className="rc-stage" style={{ '--rc-zoom': `${zoom}%` }}>
        {illustration && <Illustration shapes={shapes} count={items.length} active={active} />}
        {!!items.length && <ol className="rc-nodes" aria-label={illustration ? 'Illustration notes' : FORMATS[kind]}>
          {items.map((node, index) => <li key={index}>
            {compare ? <div className="rc-card">
              <span className="rc-label">{node.date || `Case ${index + 1}`}</span>
              <h4>{node.label}</h4>
              <p>{node.detail}<Citation item={node} sources={sources} sourceId={sourceId} /></p>
            </div> : <button type="button" className="rc-node" aria-current={index === active ? 'true' : undefined} onClick={() => select(index)}>
              <span className="rc-label">{flow ? `Step ${index + 1}` : illustration ? `Note ${index + 1}` : node.date || `Event ${index + 1}`}</span>
              <strong>{node.label}</strong>
            </button>}
          </li>)}
        </ol>}
      </div>
    </div>
    {flow && <div className="rc-flow-controls" role="group" aria-label="Flow playback">
      <button type="button" disabled={active === 0} onClick={() => select(active - 1)}>Previous step</button>
      <button type="button" disabled={last < 1} onClick={() => {
        if (!playing && active === last) setActive(0);
        setPlaying(!playing);
      }}>{playing ? 'Pause' : active === last ? 'Replay' : 'Play'}</button>
      <button type="button" disabled={active === last} onClick={() => select(active + 1)}>Next step</button>
      <span className="rc-label">{active + 1} / {items.length}</span>
    </div>}
    {item && !compare && <div className="rc-detail" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
      <h4>{item.label}</h4>
      <p>{item.detail}<Citation item={item} sources={sources} sourceId={sourceId} /></p>
    </div>}
  </div>;
}

function Prompt({ prompt, previous, onApply, onClose, onPick }) {
  const controller = useRef(null);
  const input = useRef(null);
  const [question, setQuestion] = useState('');
  const [auth, setAuth] = useState(null);
  const [pending, setPending] = useState('status');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const connected = auth?.state === 'authenticated';

  useLayoutEffect(() => {
    if (!prompt.range || !CSS.highlights || !window.Highlight) return;
    CSS.highlights.set('canvas-selection', new Highlight(prompt.range));
    return () => CSS.highlights.delete('canvas-selection');
  }, [prompt.range]);

  useEffect(() => {
    const session = new AbortController();
    controller.current = session;
    request('status', session.signal).then(data => {
      if (!session.signal.aborted) setAuth(data);
    }).catch(err => {
      if (!session.signal.aborted) setError(err.message);
    }).finally(() => { if (!session.signal.aborted) setPending(''); });
    return () => session.abort();
  }, []);

  useEffect(() => {
    if (auth?.state !== 'pending') return;
    const delay = Math.max(1000, Math.min(auth.poll_after_ms || 5000, 30_000));
    const timer = window.setTimeout(() => {
      const signal = controller.current?.signal;
      if (!signal || signal.aborted) return;
      request('status', signal).then(data => {
        if (signal.aborted) return;
        setAuth(data);
        if (data.state === 'authenticated') {
          setError('');
          input.current?.focus();
        }
      }).catch(err => {
        if (!signal.aborted) setError(err.message);
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [auth]);

  async function connect() {
    if (pending) return;
    const signal = controller.current.signal;
    setPending('connect');
    setError('');
    setCopied(false);
    try {
      const data = await request('connect', signal, {});
      if (!signal.aborted) setAuth(data);
    } catch (err) {
      if (!signal.aborted) setError(err.message);
    } finally {
      if (!signal.aborted) setPending('');
    }
  }

  async function disconnect() {
    if (pending) return;
    const signal = controller.current.signal;
    setPending('disconnect');
    setError('');
    try {
      const data = await request('disconnect', signal, {});
      if (!signal.aborted) setAuth(data);
    } catch (err) {
      if (!signal.aborted) setError(err.message);
    } finally {
      if (!signal.aborted) setPending('');
    }
  }

  function copyCode() {
    if (!auth?.user_code || !navigator.clipboard) return;
    navigator.clipboard.writeText(auth.user_code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  }

  async function ask(event) {
    event.preventDefault();
    const value = question.trim();
    if (!value || !connected || pending) return;
    const signal = controller.current.signal;
    setPending('ask');
    setError('');
    try {
      const history = previous ? [previous] : [];
      const data = await request('ask', signal, { question: value, selection: prompt.text, page: prompt.page, context: prompt.context, links: prompt.links || [], history });
      if (!signal.aborted) onApply(prompt, { ...data, question: value, id: crypto.randomUUID() });
    } catch (err) {
      if (!signal.aborted) {
        if (err.status === 401) setAuth({ state: 'signed_out' });
        setError(err.message);
      }
    } finally {
      if (!signal.aborted) setPending('');
    }
  }

  const showConnect = !pending && (auth?.state === 'signed_out' || auth?.state === 'expired');
  const showDevice = !pending && auth?.state === 'pending' && auth.user_code;
  const showMeta = pending || showConnect || showDevice || connected || (!prompt.target && onPick) || error;

  return <form className="rc-prompt" data-quote-btn="1" role="dialog" aria-label="Ask canvas"
    data-above={prompt.above || undefined} style={{ '--rc-x': `${prompt.x}px`, top: prompt.y }}
    onSubmit={ask} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
    <div className="rc-prompt-row">
      <input autoFocus ref={input} aria-label="Ask anything" placeholder="Ask anything" maxLength={1400}
        value={question} readOnly={pending === 'ask'} onChange={event => setQuestion(event.target.value)} />
      <button type="submit" disabled={!connected || !!pending || !question.trim()}>Send</button>
      <button type="button" aria-label={pending === 'ask' ? 'Cancel request' : 'Close ask canvas'} onClick={onClose}>×</button>
    </div>
    {showMeta && <div className="rc-prompt-meta">
      {pending && <span role="status">{
        pending === 'ask' ? 'Updating this page…' :
        pending === 'connect' ? 'Getting ChatGPT login code…' :
        pending === 'disconnect' ? 'Disconnecting…' : 'Checking ChatGPT…'
      }</span>}
      {showConnect && <>
        <button type="button" onClick={connect}>Connect ChatGPT</button>
        {auth?.state === 'expired' && <span role="status">Code expired. Try again.</span>}
      </>}
      {showDevice && <div className="rc-device">
        <span>Enter code <code className="rc-code">{auth.user_code}</code></span>
        <button type="button" onClick={copyCode}>{copied ? 'Copied' : 'Copy'}</button>
        <a href={auth.verification_url} target="_blank" rel="noopener noreferrer">Open ChatGPT login ↗</a>
        <span className="rc-label" role="status">Waiting for approval…</span>
      </div>}
      {!pending && !prompt.target && onPick && <button type="button" onClick={onPick}>Pick from page</button>}
      {!pending && connected && <button type="button" className="rc-link-btn" onClick={disconnect}>Disconnect ChatGPT</button>}
      {error && <span role="alert">{error}</span>}
    </div>}
  </form>;
}

function PageChange({ change, onRestore }) {
  const { result, prompt } = change;
  const { kind, title, answer, sources, layout } = result;
  const id = useId();
  const heading = useRef(null);
  const page = layout === 'page';
  const Title = page ? 'h1' : 'h2';
  const target = prompt.target?.closest('ul, ol, table, svg') || prompt.target;
  const [slot] = useState(() => !page && target?.isConnected ? document.createElement('div') : null);

  useLayoutEffect(() => {
    if (!slot) return;
    // One portal mounts the generated component next to the selected DOM block.
    target.after(slot);
    if (layout === 'replace') target.setAttribute('data-canvas-replaced', '');
    return () => {
      target.removeAttribute('data-canvas-replaced');
      slot.remove();
    };
  }, [layout, slot, target]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('.rc-result').scrollIntoView({ block: 'start', behavior: 'instant' });
  }, []);

  const content = <section className="rc-result" aria-labelledby={`${id}-title`}>
    <header className="rc-result-heading">
      <div className="rc-result-bar">
        <p className="rc-label">Canvas / {FORMATS[kind] || 'Explanation'}</p>
        <button type="button" onClick={onRestore}>Restore original</button>
      </div>
      <Title id={`${id}-title`} ref={heading} tabIndex={-1}>{title}</Title>
      <p className="rc-answer">{answer}</p>
    </header>
    {kind !== 'text' && <Visual turn={result} sourceId={`${id}-source`} />}
    {!!sources.length && <details className="rc-source-notes">
      <summary>Sources from Money Research</summary>
      <ol className="rc-sources">
        {sources.map((source, index) => {
          const href = safeHref(source.href);
          return <li key={index} id={`${id}-source-${index + 1}`} tabIndex={-1}>
            {href ? <a href={href} target="_blank" rel="noreferrer">{source.title}</a> : source.title}
          </li>;
        })}
      </ol>
    </details>}
  </section>;
  return slot ? createPortal(content, slot) : content;
}

export default function ResearchCanvas(props) {
  return props.prompt ? <Prompt {...props} /> : <PageChange {...props} />;
}

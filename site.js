/* Small runtime for the two pages: fills {{ names }} in the markup and connects events. */
class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; this._paint = null; }
  setState(next) { Object.assign(this.state, next); if (this._paint) this._paint(); if (this.componentDidUpdate) this.componentDidUpdate(); }
}
function boot(Page, props) {
  const page = new Page(props); page.props = props || {};
  let values = page.renderVals();
  const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), values);
  const fill = (tpl) => tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, p) => { const v = get(p); return v == null ? '' : v; });
  const live = [], refs = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const nodes = []; let node; while ((node = walker.nextNode())) nodes.push(node);
  for (const n of nodes) {
    if (n.nodeType === 3) { if (n.nodeValue.includes('{{')) live.push({ n, tpl: n.nodeValue }); continue; }
    if (n.tagName === 'SCRIPT') continue;
    for (const a of Array.from(n.attributes)) {
      if (!a.value.includes('{{')) continue;
      const whole = a.value.match(/^\{\{\s*([\w.]+)\s*\}\}$/);
      if (a.name === 'ref') { refs.push([whole[1], n]); n.removeAttribute(a.name); }
      else if (a.name.startsWith('on')) { const key = whole[1]; n.removeAttribute(a.name); n.addEventListener(a.name.slice(2), (e) => { const f = get(key); if (f) f(e); }); }
      else live.push({ n, name: a.name, tpl: a.value });
    }
  }
  const paint = () => { for (const l of live) { if (l.name) l.n.setAttribute(l.name, fill(l.tpl)); else l.n.nodeValue = fill(l.tpl); } };
  paint();
  page._paint = () => { values = page.renderVals(); paint(); };

  // the 3D box is designed at 760 px wide; shrink it to fit smaller screens
  const fit = () => {
    for (const stage of document.querySelectorAll('.stage')) {
      const room = stage.parentElement.clientWidth, k = Math.min(1, room/(room < 600 ? 700 : 640));
      stage.style.transformOrigin = 'top center'; stage.style.transform = 'scale(' + k + ')';
      stage.style.marginLeft = ((room - 760)/2) + 'px'; stage.style.marginBottom = (-540*(1 - k)) + 'px';
    }
  };
  fit();
  for (const [key, el] of refs) { const f = get(key); if (f) f(el); }
  if (page.componentDidMount) page.componentDidMount();

  let width = window.innerWidth, wait;
  window.addEventListener('resize', () => {
    fit();
    // the home background is drawn once for phone or desktop, so reload if the screen crosses that line
    const crossed = (width < 760) !== (window.innerWidth < 760); width = window.innerWidth;
    if (crossed && document.body.classList.contains('home')) { clearTimeout(wait); wait = setTimeout(() => location.reload(), 400); }
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-copy]'); if (!b) return;
    const text = b.getAttribute('data-copy'), label = b.textContent, say = (m) => { b.textContent = m; setTimeout(() => { b.textContent = label; }, 2200); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => say('Copied'), () => say('Select the address above'));
    else say('Select the address above');
  });
  window.page = page;
}

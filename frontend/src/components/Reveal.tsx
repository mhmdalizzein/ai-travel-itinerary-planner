import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** What rises into place as it scrolls into view: page sections, cards in a list, stops. */
const ITEMS = [
  '.discover-grid > li',
  '.guide-grid > li',
  '.feature-list > li',
  '.faq details',
  '.preview-table tr',
  '.trip-list > li',
].join(',');
const TARGETS = [
  'main section',
  'main .home-block',
  'main .discover-grid > li',
  'main .guide-grid > li',
  'main .feature-list > li',
  'main .faq details',
  'main .preview-table tr',
  'main .trip-chat',
  'main .trip-list > li',
].join(',');

/**
 * Micro reveal on scroll: anything below the fold starts 12px lower and transparent, then
 * eases into place once, the first time it enters the view. Cards in one list follow each
 * other by a few tens of milliseconds. What is already on screen is never hidden, content that
 * arrives later (guides, a new trip) is picked up too, and reduced motion turns it all off.
 */
export function Reveal() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!('IntersectionObserver' in window)) return;
    const main = document.querySelector('main');
    if (!main) return;
    const seen = new WeakSet<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          observer.unobserve(el);
          el.dataset.reveal = 'in';
          // Drop the marker once settled so hover and other transitions are left alone.
          el.addEventListener('transitionend', () => delete el.dataset.reveal, { once: true });
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    const scan = () => {
      const fold = innerHeight;
      for (const el of main.querySelectorAll<HTMLElement>(TARGETS)) {
        if (seen.has(el)) continue;
        seen.add(el);
        if (el.parentElement?.closest('[data-reveal]')) continue;
        if (el.getBoundingClientRect().top < fold) continue;
        // A section holding cards reveals its heading, then each card in turn.
        if (el.querySelector(ITEMS)) {
          const head = el.firstElementChild as HTMLElement | null;
          if (head && !head.matches(ITEMS) && !head.querySelector(ITEMS)) {
            seen.add(head);
            head.dataset.reveal = 'wait';
            observer.observe(head);
          }
          continue;
        }
        const siblings = el.parentElement ? [...el.parentElement.children] : [];
        const order = Math.min(siblings.indexOf(el), 4);
        el.style.setProperty('--reveal-delay', `${Math.max(order, 0) * 55}ms`);
        el.dataset.reveal = 'wait';
        observer.observe(el);
      }
    };
    scan();
    let queued = 0;
    const mutations = new MutationObserver(() => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(scan);
    });
    mutations.observe(main, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(queued);
      mutations.disconnect();
      observer.disconnect();
      for (const el of main.querySelectorAll<HTMLElement>('[data-reveal]'))
        delete el.dataset.reveal;
    };
  }, [pathname]);
  return null;
}

/** The top bar gets its hairline once the page has scrolled under it. */
export function HeaderEdge() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.site-header');
    if (!header) return;
    const update = () => {
      if (scrollY > 4) header.dataset.scrolled = '';
      else delete header.dataset.scrolled;
    };
    update();
    addEventListener('scroll', update, { passive: true });
    return () => removeEventListener('scroll', update);
  }, []);
  return null;
}

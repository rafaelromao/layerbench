import { isInlineRef, parseShareTarget, type ShareTarget } from '../contract/share-contract.js';
import { track } from './client.js';

export function recordShare(name: 'share_created' | 'share_opened', target: ShareTarget) {
  const custom =
    isInlineRef(target.a.ref) || (target.route === 'compare' && isInlineRef(target.b.ref));
  track(name, { route: target.route, layoutType: custom ? 'custom' : 'public' });
}

export function createdLink(path: string) {
  const parsed = parseShareTarget(path);
  if (parsed.ok) recordShare('share_created', parsed.target);
}
